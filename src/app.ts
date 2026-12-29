import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import {
  checkAuthRateLimit,
  clearAuthFailures,
  clientIpFromHeaders,
  createSessionCookieValue,
  isHttpsRequest,
  noteAuthFailure,
  requireOperator,
  serializeSessionCookie,
  SESSION_TTL_SECONDS,
  verifyOperatorToken,
  buildLoginCspHeader
} from "./auth.js";
import { authenticateTeamUser } from "./services/users.js";
import { config, operatorConfigured } from "./config.js";
import { DatabaseUnavailable } from "./db/index.js";
import { logger } from "./logger.js";
import { buildRoutes } from "./routes/builds.js";
import { healthRoutes } from "./routes/health.js";
import { metricsRoutes } from "./routes/metrics.js";
import { observabilityRoutes } from "./routes/observability.js";
import { opsRoutes } from "./routes/ops.js";
import { p0Routes } from "./routes/p0.js";
import { p1Routes } from "./routes/p1.js";
import { p2Routes } from "./routes/p2.js";
import { stackGuardianRoutes } from "./routes/stack-guardian.js";
import { gitSyncRoutes } from "./routes/git-sync.js";
import { reportRoutes } from "./routes/reports.js";
import { omnichannelFinopsRoutes } from "./routes/omnichannel-finops.js";
import { faseBRoutes } from "./routes/fase-b.js";
import { taskRoutes } from "./routes/tasks.js";
import { getSystemDefinition, getViewDefinition } from "./services/observability.js";
import { runWithHttpTrace } from "./services/otel.js";
import { FAVICON_SVG } from "./theme.js";
import { renderDashboardHtml, type InitialRouteState } from "./ui.js";
import { renderLoginHtml } from "./views/login.js";

const FONT_ALLOWLIST: Record<string, Buffer> = {
  "inter-latin.woff2": readFileSync(new URL("../dist/assets/fonts/inter-latin.woff2", import.meta.url)),
  "inter-latin-ext.woff2": readFileSync(new URL("../dist/assets/fonts/inter-latin-ext.woff2", import.meta.url)),
  "jetbrains-mono-latin.woff2": readFileSync(new URL("../dist/assets/fonts/jetbrains-mono-latin.woff2", import.meta.url)),
  "jetbrains-mono-latin-ext.woff2": readFileSync(new URL("../dist/assets/fonts/jetbrains-mono-latin-ext.woff2", import.meta.url))
};

export const app = new Hono();

app.use("*", secureHeaders({ strictTransportSecurity: false }));
app.use("*", async (c, next) => {
  const start = Date.now();
  const path = c.req.path;
  const shouldTrace = path !== "/health" && path !== "/ready" && path !== "/metrics" && path !== "/favicon.svg" && !path.startsWith("/assets/");
  if (shouldTrace) {
    await runWithHttpTrace(c.req.method, path, async () => {
      await next();
      return c.res.status;
    });
  } else {
    await next();
  }
  if (path !== "/health" && path !== "/metrics") {
    logger.info({ method: c.req.method, status: c.res.status, durationMs: Date.now() - start }, "HTTP request");
  }
});

app.get("/favicon.svg", (c) => {
  c.header("Content-Type", "image/svg+xml; charset=utf-8");
  c.header("Cache-Control", "public, max-age=86400");
  return c.body(FAVICON_SVG);
});

app.get("/assets/fonts/:name", (c) => {
  const buf = FONT_ALLOWLIST[c.req.param("name")];
  if (!buf) return c.json({ error: "Not Found" }, 404);
  c.header("Content-Type", "font/woff2");
  c.header("Cache-Control", "public, max-age=31536000, immutable");
  return c.body(new Uint8Array(buf));
});

app.get("/login", (c) => {
  c.header("Cache-Control", "no-store");
  const nonce = randomBytes(18).toString("base64");
  c.header("Content-Security-Policy", buildLoginCspHeader(nonce));
  const expired = c.req.query("session_expired") === "1";
  return c.html(renderLoginHtml(nonce, config.demoMode, expired));
});

const requireJsonContentType = async (c: { req: { method: string; header: (k: string) => string | undefined }; json: (b: unknown, s: 415) => Response }, next: () => Promise<void>) => {
  if (c.req.method === "POST") {
    const contentType = c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") return c.json({ error: "Expected application/json" }, 415);
  }
  await next();
};

const apiBodyLimit = bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => c.json({ error: "Request body exceeds 64 KiB" }, 413)
});

app.use("/api/v1/auth/*", requireJsonContentType);
app.use("/api/v1/auth/*", apiBodyLimit);

app.post("/api/v1/auth/login", async (c) => {
  c.header("Cache-Control", "no-store");
  if (!operatorConfigured) return c.json({ error: "Operator access is not configured" }, 503);
  const limited = checkAuthRateLimit(c);
  if (limited) return limited;

  const body = await c.req.json().catch(() => {
    throw new SyntaxError("Invalid JSON");
  }) as { token?: unknown; email?: unknown; password?: unknown } | null;
  const candidate = typeof body?.token === "string" ? body.token.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  let sessionValue: string | null = null;
  if (candidate && verifyOperatorToken(candidate)) {
    sessionValue = createSessionCookieValue();
  } else if (email && password) {
    const ip = clientIpFromHeaders((name) => c.req.header(name));
    const ua = c.req.header("User-Agent") || "";
    const user = await authenticateTeamUser(email, password, ip, ua, SESSION_TTL_SECONDS);
    if (user) sessionValue = createSessionCookieValue(Math.floor(Date.now() / 1000), user.id);
  }

  if (!sessionValue) {
    noteAuthFailure(c);
    return c.json({ error: "Invalid credentials" }, 401);
  }

  clearAuthFailures(c);
  const cookie = serializeSessionCookie(sessionValue, SESSION_TTL_SECONDS, isHttpsRequest(c));
  c.header("Set-Cookie", cookie);
  return c.json({ ok: true, redirectTo: "/" });
});

app.post("/api/v1/auth/logout", (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", serializeSessionCookie("", 0, isHttpsRequest(c)));
  return c.json({ ok: true, redirectTo: "/login" });
});

app.use("/", requireOperator);
app.use("/visoes/*", requireOperator);
app.use("/sistemas", requireOperator);
app.use("/sistemas/*", requireOperator);
app.use("/metrics", requireOperator);
app.use("/api/v1/*", requireOperator);
app.use("/api/v1/*", requireJsonContentType);
app.use("/api/v1/*", apiBodyLimit);

function sendDashboard(c: { header: (k: string, v: string) => void; html: (body: string) => Response | Promise<Response> }, initial: InitialRouteState) {
  const nonce = randomBytes(18).toString("base64");
  c.header("Content-Security-Policy", [
    "default-src 'self'", `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}' https://cdnjs.cloudflare.com`,
    "font-src 'self' https://cdnjs.cloudflare.com", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'"
  ].join("; "));
  return c.html(renderDashboardHtml(nonce, config.demoMode, initial));
}

app.get("/", (c) => sendDashboard(c, { tab: "overview" }));

app.get("/visoes/:slug", (c) => {
  const view = getViewDefinition(c.req.param("slug"));
  if (!view) return c.json({ error: "View not found" }, 404);
  return sendDashboard(c, { tab: view.tab });
});

app.get("/sistemas", (c) => sendDashboard(c, { tab: "systems" }));

app.get("/sistemas/:slug", (c) => {
  const sys = getSystemDefinition(c.req.param("slug"));
  if (!sys) return c.json({ error: "System not found" }, 404);
  return sendDashboard(c, { tab: "system", systemSlug: sys.slug });
});

app.route("/", healthRoutes);
app.route("/", metricsRoutes);
app.route("/api/v1", taskRoutes);
app.route("/api/v1", buildRoutes);
app.route("/", observabilityRoutes);
app.route("/", opsRoutes);
app.route("/", p0Routes);
app.route("/", p1Routes);
app.route("/", p2Routes);
app.route("/", stackGuardianRoutes);
app.route("/", gitSyncRoutes);
app.route("/", reportRoutes);
app.route("/", omnichannelFinopsRoutes);
app.route("/", faseBRoutes);

app.notFound((c) => c.json({ error: "Not Found" }, 404));
app.onError((err, c) => {
  if (err instanceof SyntaxError) return c.json({ error: "Invalid JSON" }, 400);
  if (err instanceof DatabaseUnavailable) return c.json({ error: "Factory database unavailable" }, 503);
  logger.error({ err }, "Unhandled exception");
  return c.json({ error: "Internal Server Error" }, 500);
});
