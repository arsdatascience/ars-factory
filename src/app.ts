import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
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
  buildLoginCspHeader,
  extractVerifiedCfAccessEmail,
  type AuthUser
} from "./auth.js";
import { authenticateTeamUserWithMfa } from "./services/users.js";
import { config, operatorConfigured } from "./config.js";
import { DatabaseUnavailable, FOUNDER_TENANT_ID, pool } from "./db/index.js";
import { runWithTenantScope } from "./db/tenant-context.js";
import { prepareMfaEnrollmentBundle } from "./services/mfa-totp.js";
import { getTenantSystem } from "./services/system-catalog.js";
import { acceptInvitationAndOnboardUser, inspectInvitationToken } from "./services/tenants.js";
import { renderSignupHtml } from "./views/signup-onboarding.js";
import { saasRoutes } from "./routes/saas.js";
import { edgeAgentRoutes } from "./routes/edge-agents.js";
import { otlpRoutes } from "./routes/otlp.js";
import { graphRoutes } from "./routes/graph.js";
import { billingRoutes, stripeWebhookRoutes } from "./routes/billing.js";
import { renderOutboundEdgeAgentScript } from "./services/edge-agents.js";
import { getPublicStatusPageData, recordRumBeacon } from "./services/fase-b-platform.js";
import { recordGitHeartbeat } from "./services/git-team-sync.js";
import { handleBidirectionalAction } from "./services/omnichannel-finops.js";
import { renderPublicStatusPageHtml } from "./views/status-page.js";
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
import { releaseRoutes } from "./routes/releases.js";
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

// Managed B2B Onboarding (/signup) — Closed Invitation Gate + Cloudflare Zero Trust SSO + TOTP MFA
app.get("/signup", async (c) => {
  c.header("Cache-Control", "no-store");
  const nonce = randomBytes(18).toString("base64");
  c.header("Content-Security-Policy", buildLoginCspHeader(nonce));
  const inviteToken = (c.req.query("invite") || "").trim();
  const [cfVerifiedEmail, inspection] = await Promise.all([
    extractVerifiedCfAccessEmail(c.req.header("Cf-Access-Jwt-Assertion")),
    inviteToken ? inspectInvitationToken(inviteToken) : Promise.resolve(null)
  ]);
  const emailHint = inspection?.invitation?.email || cfVerifiedEmail || "operador@arsdatascience.com";
  const mfaBundle = prepareMfaEnrollmentBundle(emailHint);
  return c.html(
    renderSignupHtml({
      nonce,
      demoMode: config.demoMode,
      cfVerifiedEmail,
      initialInviteToken: inviteToken,
      inspection,
      mfaBundle
    })
  );
});

const requireJsonContentType = async (c: { req: { method: string; path: string; header: (k: string) => string | undefined }; json: (b: unknown, s: 415) => Response }, next: () => Promise<void>) => {
  if (c.req.method === "POST") {
    const contentType = c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase();
    const isSentryEnvelope = c.req.path.startsWith("/api/v1/observability/ingest/sentry/");
    const allowed = isSentryEnvelope
      ? contentType === "application/json" || contentType === "application/x-sentry-envelope" || contentType === "text/plain"
      : contentType === "application/json";
    if (!allowed) return c.json({ error: "Expected application/json" }, 415);
  }
  await next();
};

const apiBodyLimit = bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => c.json({ error: "Request body exceeds 64 KiB" }, 413)
});

app.use("/api/v1/auth/*", requireJsonContentType);
app.use("/api/v1/auth/*", apiBodyLimit);

app.get("/api/v1/auth/signup/inspect", async (c) => {
  c.header("Cache-Control", "no-store");
  const limited = await checkAuthRateLimit(c);
  if (limited) return limited;
  const token = (c.req.query("invite") || "").trim();
  const inspection = await inspectInvitationToken(token);
  if (!inspection.valid) {
    await noteAuthFailure(c);
    return c.json(inspection, 400);
  }
  return c.json(inspection);
});

app.post("/api/v1/auth/signup", async (c) => {
  c.header("Cache-Control", "no-store");
  if (!operatorConfigured) return c.json({ error: "Operator access is not configured" }, 503);
  const limited = await checkAuthRateLimit(c);
  if (limited) return limited;

  const body = (await c.req.json().catch(() => {
    throw new SyntaxError("Invalid JSON");
  })) as Record<string, unknown> | null;

  const inviteToken = typeof body?.inviteToken === "string" ? body.inviteToken.trim() : "";
  if (!inviteToken) {
    await noteAuthFailure(c);
    return c.json({ error: "Onboarding B2B exige um token de convite contratual válido (ars_inv_...)." }, 403);
  }

  const cfVerifiedEmail = await extractVerifiedCfAccessEmail(c.req.header("Cf-Access-Jwt-Assertion"));
  try {
    const onboarded = await acceptInvitationAndOnboardUser({
      rawToken: inviteToken,
      name: typeof body?.name === "string" ? body.name : "",
      jobTitle: typeof body?.jobTitle === "string" ? body.jobTitle : undefined,
      password: typeof body?.password === "string" ? body.password : undefined,
      cfVerifiedEmail,
      mfaSecretBase32: typeof body?.mfaSecretBase32 === "string" ? body.mfaSecretBase32 : undefined,
      mfaTotpCode: typeof body?.mfaTotpCode === "string" ? body.mfaTotpCode : undefined,
      ipAddress: clientIpFromHeaders((name) => c.req.header(name)),
      userAgent: c.req.header("User-Agent") || "",
      sessionTtlSeconds: SESSION_TTL_SECONDS
    });

    await clearAuthFailures(c);
    const sessionValue = createSessionCookieValue(Math.floor(Date.now() / 1000), onboarded.userId, onboarded.tenantId);
    c.header("Set-Cookie", serializeSessionCookie(sessionValue, SESSION_TTL_SECONDS, isHttpsRequest(c)));
    return c.json({
      ok: true,
      redirectTo: "/",
      tenantId: onboarded.tenantId,
      tenantSlug: onboarded.tenantSlug,
      tenantName: onboarded.tenantName,
      mfaEnabled: onboarded.mfaEnabled,
      recoveryCodes: onboarded.recoveryCodes
    }, 201);
  } catch (err) {
    await noteAuthFailure(c);
    return c.json({ error: err instanceof Error ? err.message : "Falha na ativação do convite B2B" }, 400);
  }
});

app.post("/api/v1/auth/login", async (c) => {
  c.header("Cache-Control", "no-store");
  if (!operatorConfigured) return c.json({ error: "Operator access is not configured" }, 503);
  const limited = await checkAuthRateLimit(c);
  if (limited) return limited;

  const body = await c.req.json().catch(() => {
    throw new SyntaxError("Invalid JSON");
  }) as { token?: unknown; email?: unknown; password?: unknown; totpCode?: unknown } | null;
  const candidate = typeof body?.token === "string" ? body.token.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const totpCode = typeof body?.totpCode === "string" ? body.totpCode.trim() : undefined;

  let sessionValue: string | null = null;
  if (candidate && verifyOperatorToken(candidate)) {
    sessionValue = createSessionCookieValue();
  } else if (email && password) {
    const ip = clientIpFromHeaders((name) => c.req.header(name));
    const ua = c.req.header("User-Agent") || "";
    const authRes = await authenticateTeamUserWithMfa(email, password, totpCode, ip, ua, SESSION_TTL_SECONDS);
    if (authRes.status === "mfa_required") {
      return c.json({ error: "Autenticação de 2 fatores obrigatória", mfaRequired: true }, 401);
    }
    if (authRes.status === "invalid_mfa") {
      await noteAuthFailure(c);
      return c.json({ error: "Código 2FA inválido", mfaRequired: true }, 401);
    }
    if (authRes.status === "ok") {
      sessionValue = createSessionCookieValue(Math.floor(Date.now() / 1000), authRes.user.id, authRes.user.activeTenantId);
    }
  }

  if (!sessionValue) {
    await noteAuthFailure(c);
    return c.json({ error: "Invalid credentials" }, 401);
  }

  await clearAuthFailures(c);
  const cookie = serializeSessionCookie(sessionValue, SESSION_TTL_SECONDS, isHttpsRequest(c));
  c.header("Set-Cookie", cookie);
  return c.json({ ok: true, redirectTo: "/" });
});

app.post("/api/v1/auth/logout", (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", serializeSessionCookie("", 0, isHttpsRequest(c)));
  return c.json({ ok: true, redirectTo: "/login" });
});

// Public read-only Status Page (HTML + JSON summary) — zero secrets exposed
app.get("/status", async (c) => {
  const nonce = randomBytes(18).toString("base64");
  const data = await runWithTenantScope({ userId: null, tenantId: FOUNDER_TENANT_ID, systemScopes: ["*"] }, () => getPublicStatusPageData());
  c.header("Content-Security-Policy", [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "base-uri 'none'",
    "frame-ancestors 'none'"
  ].join("; "));
  c.header("Cache-Control", "public, max-age=30");
  return c.html(renderPublicStatusPageHtml(data, nonce));
});

app.get("/api/v1/status/summary", async (c) => {
  c.header("Cache-Control", "public, max-age=30");
  return c.json(await runWithTenantScope({ userId: null, tenantId: FOUNDER_TENANT_ID, systemScopes: ["*"] }, () => getPublicStatusPageData()));
});

// Public zero-secret outbound edge agent script (`ars-edge-agent` installer fetches this over HTTPS)
app.get("/api/v1/edge/agent.mjs", (c) => {
  c.header("Content-Type", "application/javascript; charset=utf-8");
  c.header("Cache-Control", "public, max-age=300");
  return c.body(renderOutboundEdgeAgentScript());
});

// RUM Beacon ingestion: allows authorized *.arsdatascience.com(.br) browser origins OR operator token
app.post("/api/v1/rum/beacon", apiBodyLimit, async (c) => {
  const origin = c.req.header("Origin") || "";
  const authHdr = c.req.header("Authorization") || "";
  let allowedOrigin = false;
  if (origin) {
    try {
      const u = new URL(origin);
      allowedOrigin = u.protocol === "https:" && (u.hostname.endsWith(".arsdatascience.com") || u.hostname.endsWith(".arsdatascience.com.br"));
    } catch {
      allowedOrigin = false;
    }
  }
  const hasBearer = authHdr.startsWith("Bearer ") && verifyOperatorToken(authHdr.slice(7).trim());
  if (!allowedOrigin && !hasBearer) {
    return c.json({ error: "Origin not allowed for RUM beacon" }, 403);
  }
  if (allowedOrigin) c.header("Access-Control-Allow-Origin", origin);
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "ars-factory").trim();
  const routePath = String(body.routePath || "/").trim();
  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug)) {
    return c.json({ error: "Invalid systemSlug" }, 400);
  }
  await runWithTenantScope({ userId: null, tenantId: FOUNDER_TENANT_ID, systemScopes: ["*"] }, () => recordRumBeacon({
    systemSlug,
    routePath,
    lcpMs: body.lcpMs !== undefined ? Number(body.lcpMs) : null,
    inpMs: body.inpMs !== undefined ? Number(body.inpMs) : null,
    clsScore: body.clsScore !== undefined ? Number(body.clsScore) : null,
    jsErrors: Number(body.jsErrors || 0),
    userAgent: c.req.header("user-agent") || ""
  }));
  return c.json({ ok: true }, 201);
});

// Bidirectional Omnichannel Action Webhook: accepts API_SECRET_TOKEN OR HMAC-SHA256 X-Ars-Signature
app.post("/api/v1/omnichannel/webhook-action", apiBodyLimit, async (c) => {
  const rawBody = await c.req.text();
  const authHdr = c.req.header("Authorization") || "";
  const sigHdr = c.req.header("X-Ars-Signature") || "";
  let authorized = authHdr.startsWith("Bearer ") && verifyOperatorToken(authHdr.slice(7).trim());

  if (!authorized && sigHdr) {
    const secrets: string[] = [];
    if (process.env.OMNICHANNEL_WEBHOOK_SECRET) secrets.push(process.env.OMNICHANNEL_WEBHOOK_SECRET);
    if (pool) {
      const sRes = await pool.query<{ secret_token: string }>(`SELECT secret_token FROM omnichannel_channels WHERE enabled = TRUE AND secret_token <> ''`);
      for (const r of sRes.rows) secrets.push(String(r.secret_token));
    }
    for (const sec of secrets) {
      const expectedHex = createHmac("sha256", sec).update(rawBody).digest("hex");
      const providedHex = sigHdr.replace(/^sha256=/i, "").trim();
      const a = Buffer.from(expectedHex, "utf8");
      const b = Buffer.from(providedHex, "utf8");
      if (a.length === b.length && timingSafeEqual(a, b)) {
        authorized = true;
        break;
      }
    }
  }
  if (!authorized) {
    return c.json({ error: "Invalid operator token or HMAC signature" }, 401);
  }
  const body = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  const incidentId = Number(body.incidentId);
  const command = String(body.command || "").toLowerCase() as "ack" | "mitigate" | "resolve";
  const actorName = String(body.actorName || "operator").trim();
  if (!Number.isInteger(incidentId) || incidentId <= 0 || !["ack", "mitigate", "resolve"].includes(command)) {
    return c.json({ error: "Invalid bidirectional action" }, 400);
  }
  try {
    await runWithTenantScope({ userId: null, tenantId: FOUNDER_TENANT_ID, systemScopes: ["*"] }, () =>
      handleBidirectionalAction({ incidentId, command, actorName, note: typeof body.note === "string" ? body.note : undefined })
    );
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Action failed" }, 400);
  }
});

// GitHub Webhook: verifies X-Hub-Signature-256 and updates git_collaborator_states immediately on push
app.post("/api/v1/webhooks/github", apiBodyLimit, async (c) => {
  const rawBody = await c.req.text();
  const sig = c.req.header("X-Hub-Signature-256") || "";
  const secret = process.env.GITHUB_WEBHOOK_SECRET || config.apiSecretToken;
  if (!secret || !sig.startsWith("sha256=")) {
    return c.json({ error: "Missing or invalid GitHub webhook signature" }, 401);
  }
  const expectedHex = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return c.json({ error: "Invalid GitHub webhook signature" }, 401);
  }
  const event = c.req.header("X-GitHub-Event") || "push";
  if (event !== "push") return c.json({ ok: true, ignored: event });

  const payload = JSON.parse(rawBody || "{}") as {
    ref?: string;
    after?: string;
    repository?: { full_name?: string; default_branch?: string };
    pusher?: { name?: string; email?: string };
    sender?: { login?: string };
    commits?: Array<{ added?: string[]; modified?: string[]; removed?: string[] }>;
  };
  const repoFullName = payload.repository?.full_name || "";
  const branchName = (payload.ref || "").replace(/^refs\/heads\//, "") || "main";
  const commitSha = payload.after || "";
  const actorHandle = payload.sender?.login || payload.pusher?.email || payload.pusher?.name || "github";
  if (!repoFullName || !commitSha) return c.json({ ok: true, skipped: true });

  const touched = new Set<string>();
  for (const cm of payload.commits || []) {
    for (const f of [...(cm.added || []), ...(cm.modified || []), ...(cm.removed || [])]) {
      touched.add(f);
    }
  }
  await runWithTenantScope({ userId: null, tenantId: FOUNDER_TENANT_ID, systemScopes: ["*"] }, () => recordGitHeartbeat({
    repoFullName,
    actorHandle,
    branchName,
    commitSha,
    aheadBy: branchName === (payload.repository?.default_branch || "main") ? 0 : 1,
    behindBy: 0,
    dirtyFiles: 0,
    touchedFiles: Array.from(touched).slice(0, 40),
    source: "github_webhook"
  }));
  return c.json({ ok: true, repoFullName, branchName });
});

// Stripe Webhook (authenticated via HMAC-SHA256 Stripe-Signature, NEVER operator cookie)
app.route("/", stripeWebhookRoutes);

app.use("/", requireOperator);
app.use("/visoes/*", requireOperator);
app.use("/sistemas", requireOperator);
app.use("/sistemas/*", requireOperator);
app.use("/metrics", requireOperator);
app.use("/api/v1/*", requireOperator);
app.use("/api/v1/*", requireJsonContentType);
app.use("/api/v1/*", async (c, next) => {
  if (c.req.path.startsWith("/api/v1/observability/ingest/")) {
    return next();
  }
  return apiBodyLimit(c, next);
});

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

app.get("/sistemas/:slug", async (c) => {
  const slug = c.req.param("slug");
  const authUser = c.get("authUser" as never) as AuthUser | undefined;
  const sys = getSystemDefinition(slug) || await getTenantSystem(authUser?.activeTenantId || FOUNDER_TENANT_ID, slug);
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
app.route("/api/v1/releases", releaseRoutes);
app.route("/", omnichannelFinopsRoutes);
app.route("/", faseBRoutes);
app.route("/", saasRoutes);
app.route("/", edgeAgentRoutes);
app.route("/", otlpRoutes);
app.route("/", graphRoutes);
app.route("/", billingRoutes);

app.notFound((c) => c.json({ error: "Not Found" }, 404));
app.onError((err, c) => {
  if (err instanceof SyntaxError) return c.json({ error: "Invalid JSON" }, 400);
  if (err instanceof DatabaseUnavailable) return c.json({ error: "Factory database unavailable" }, 503);
  logger.error({ err }, "Unhandled exception");
  return c.json({ error: "Internal Server Error" }, 500);
});
