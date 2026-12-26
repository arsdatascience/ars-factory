import { createHash, timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { config, operatorConfigured } from "./config.js";

const digest = (value: string) => createHash("sha256").update(value).digest();
const expected = digest(config.apiSecretToken);
const expectedMetrics = /^[A-Za-z0-9._~-]{32,}$/.test(config.metricsSecretToken)
  ? digest(config.metricsSecretToken)
  : undefined;

const AUTH_FAIL_WINDOW_MS = 5 * 60_000;
const AUTH_FAIL_LIMIT = 40;
const MAX_TRACKED_IPS = 4096;
const failedAuthByIp = new Map<string, { count: number; resetAt: number }>();

export function clientIpFromHeaders(headerFn: (name: string) => string | undefined): string {
  const cf = headerFn("CF-Connecting-IP")?.trim();
  if (cf) return cf.slice(0, 64);
  const xff = headerFn("X-Forwarded-For")?.split(",")[0]?.trim();
  if (xff) return xff.slice(0, 64);
  return "direct";
}

function isRateLimited(ip: string, now: number): boolean {
  const entry = failedAuthByIp.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    failedAuthByIp.delete(ip);
    return false;
  }
  return entry.count >= AUTH_FAIL_LIMIT;
}

function recordAuthFailure(ip: string, now: number) {
  if (failedAuthByIp.size >= MAX_TRACKED_IPS) failedAuthByIp.clear();
  const prev = failedAuthByIp.get(ip);
  if (!prev || prev.resetAt <= now) {
    failedAuthByIp.set(ip, { count: 1, resetAt: now + AUTH_FAIL_WINDOW_MS });
  } else {
    prev.count += 1;
  }
}

export const requireOperator = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!operatorConfigured) return c.json({ error: "Operator access is not configured" }, 503);

  const clientIp = clientIpFromHeaders((name) => c.req.header(name));
  const now = Date.now();
  if (isRateLimited(clientIp, now)) {
    c.header("Retry-After", "300");
    return c.json({ error: "Too many authentication failures; try again later" }, 429);
  }

  const authorization = c.req.header("Authorization") ?? "";
  const match = /^(Bearer|Basic) (\S+)$/i.exec(authorization);
  let token = "";
  if (match?.[1].toLowerCase() === "bearer") {
    token = match[2];
  } else if (match) {
    const credentials = Buffer.from(match[2], "base64").toString("utf8");
    if (credentials.startsWith("operator:")) token = credentials.slice("operator:".length);
  }

  const tokenDigest = digest(token);
  const isMetricsReader = c.req.path === "/metrics" && match?.[1].toLowerCase() === "bearer"
    && expectedMetrics && timingSafeEqual(expectedMetrics, tokenDigest);
  if (!isMetricsReader && !timingSafeEqual(expected, tokenDigest)) {
    recordAuthFailure(clientIp, now);
    c.header("WWW-Authenticate", c.req.path === "/" ? 'Basic realm="Ars Factory", charset="UTF-8"' : "Bearer");
    return c.json({ error: "Authentication required" }, 401);
  }
  failedAuthByIp.delete(clientIp);
  await next();
});
