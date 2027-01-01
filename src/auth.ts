import { createHash, createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify, type JsonWebKey } from "node:crypto";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { config, operatorConfigured } from "./config.js";
import { FOUNDER_TENANT_ID, pool } from "./db/index.js";
import { runWithTenantScope } from "./db/tenant-context.js";
import { apiKeyScopeAllowsRequest, isScopedTenantApiKeyFormat, verifyTenantApiKey } from "./services/api-keys.js";
import { redisDel, redisGetNumber, redisIncrementWithTtl } from "./services/redis-client.js";
import { renderLoginHtml } from "./views/login.js";

export const SESSION_COOKIE_NAME = "ars_factory_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

const digest = (value: string) => createHash("sha256").update(value).digest();
const expected = digest(config.apiSecretToken);
const expectedMetrics = /^[A-Za-z0-9._~-]{32,}$/.test(config.metricsSecretToken)
  ? digest(config.metricsSecretToken)
  : undefined;

const AUTH_FAIL_WINDOW_MS = 5 * 60_000;
const AUTH_FAIL_LIMIT = 40;
const MAX_TRACKED_IPS = 4096;

export class SharedMemoryRateLimitStore {
  private readonly entries = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private readonly limit: number = AUTH_FAIL_LIMIT,
    private readonly windowMs: number = AUTH_FAIL_WINDOW_MS,
    private readonly maxTracked: number = MAX_TRACKED_IPS
  ) {}

  isLimited(ip: string, now: number): boolean {
    const entry = this.entries.get(ip);
    if (!entry) return false;
    if (entry.resetAt <= now) {
      this.entries.delete(ip);
      return false;
    }
    return entry.count >= this.limit;
  }

  recordFailure(ip: string, now: number): void {
    if (this.entries.size >= this.maxTracked) this.entries.clear();
    const prev = this.entries.get(ip);
    if (!prev || prev.resetAt <= now) {
      this.entries.set(ip, { count: 1, resetAt: now + this.windowMs });
    } else {
      prev.count += 1;
    }
  }

  syncCount(ip: string, count: number, resetAt: number): void {
    if (this.entries.size >= this.maxTracked) this.entries.clear();
    this.entries.set(ip, { count, resetAt });
  }

  clear(ip: string): void {
    this.entries.delete(ip);
  }
}

const localAuthRateStore = new SharedMemoryRateLimitStore();

export function clientIpFromHeaders(headerFn: (name: string) => string | undefined): string {
  const cf = headerFn("CF-Connecting-IP")?.trim();
  if (cf) return cf.slice(0, 64);
  const xff = headerFn("X-Forwarded-For")?.split(",")[0]?.trim();
  if (xff) return xff.slice(0, 64);
  return "direct";
}

export interface AuthUser {
  id: number | null;
  name: string;
  email: string;
  isRootToken: boolean;
  activeTenantId: string;
  permissions: Set<string>;
  apiKeyScopes?: Set<string>;
  apiKeyId?: string;
}

function parseSessionUserId(raw: string | undefined): number | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if ((parts.length === 4 && parts[0] === "v2") || (parts.length === 5 && parts[0] === "v3")) {
    const id = Number(parts[2]);
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  return null;
}

export function parseSessionTenantId(raw: string | undefined): string | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length === 5 && parts[0] === "v3" && /^[0-9a-f-]{36}$/i.test(parts[3])) {
    return parts[3];
  }
  return null;
}

async function resolveAuthUser(opts: {
  isRootToken: boolean;
  userId: number | null;
  cfEmail: string | null;
  cookieTenantId?: string | null;
}): Promise<AuthUser> {
  const fallbackTenant = opts.cookieTenantId || FOUNDER_TENANT_ID;
  if (opts.isRootToken) {
    return {
      id: null,
      name: "operator",
      email: "",
      isRootToken: true,
      activeTenantId: fallbackTenant,
      permissions: new Set(["*"])
    };
  }
  if (!pool) {
    return {
      id: opts.userId,
      name: opts.cfEmail || "operator",
      email: opts.cfEmail || "",
      isRootToken: false,
      activeTenantId: fallbackTenant,
      permissions: new Set()
    };
  }
  try {
    const userRes = opts.userId
      ? await pool.query<{ id: number; name: string; email: string }>(
          `SELECT id, name, email FROM team_users WHERE id = $1 AND status = 'active' LIMIT 1`,
          [opts.userId]
        )
      : opts.cfEmail
      ? await pool.query<{ id: number; name: string; email: string }>(
          `SELECT id, name, email FROM team_users WHERE LOWER(email) = LOWER($1) AND status = 'active' LIMIT 1`,
          [opts.cfEmail]
        )
      : { rows: [] as Array<{ id: number; name: string; email: string }> };

    const u = userRes.rows[0];
    if (!u) {
      return {
        id: opts.userId,
        name: opts.cfEmail || "operator",
        email: opts.cfEmail || "",
        isRootToken: false,
        activeTenantId: fallbackTenant,
        permissions: new Set()
      };
    }

    let activeTenantId = opts.cookieTenantId || "";
    if (!activeTenantId) {
      const sessRes = await pool.query<{ active_tenant_id: string | null }>(
        `SELECT active_tenant_id::text FROM user_sessions
         WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW() AND active_tenant_id IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [u.id]
      );
      activeTenantId = sessRes.rows[0]?.active_tenant_id || "";
    }
    if (!activeTenantId) {
      const memRes = await pool.query<{ tenant_id: string }>(
        `SELECT tenant_id FROM rls_list_user_memberships($1) LIMIT 1`,
        [u.id]
      );
      activeTenantId = memRes.rows[0]?.tenant_id || FOUNDER_TENANT_ID;
    }

    const permRes = await pool.query<{ code: string }>(
      `SELECT code FROM rls_list_user_permissions($1, $2::uuid)`,
      [u.id, activeTenantId]
    );
    return {
      id: Number(u.id),
      name: String(u.name),
      email: String(u.email),
      isRootToken: false,
      activeTenantId,
      permissions: new Set(permRes.rows.map((r) => String(r.code)))
    };
  } catch {
    return {
      id: opts.userId,
      name: opts.cfEmail || "operator",
      email: opts.cfEmail || "",
      isRootToken: false,
      activeTenantId: fallbackTenant,
      permissions: new Set()
    };
  }
}

export function requirePermission(code: string) {
  return createMiddleware(async (c, next) => {
    const user = c.get("authUser" as never) as AuthUser | undefined;
    if (!user) return c.json({ error: "Authentication required" }, 401);
    if (user.isRootToken || user.permissions.has("*") || user.permissions.has(code)) {
      await next();
      return;
    }
    return c.json({ error: `Forbidden: missing permission '${code}'` }, 403);
  });
}

export async function checkAuthRateLimit(c: Context): Promise<Response | null> {
  const clientIp = clientIpFromHeaders((name) => c.req.header(name));
  const now = Date.now();
  let limited = localAuthRateStore.isLimited(clientIp, now);

  if (!limited) {
    const redisCount = await redisGetNumber(`auth:fail:${clientIp}`);
    if (redisCount !== null && redisCount >= AUTH_FAIL_LIMIT) {
      localAuthRateStore.syncCount(clientIp, redisCount, now + AUTH_FAIL_WINDOW_MS);
      limited = true;
    }
  }

  if (!limited && pool) {
    try {
      const res = await pool.query<{ fail_count: number; reset_at: string }>(
        `SELECT fail_count, reset_at FROM auth_rate_limits WHERE ip_key = $1 AND reset_at > NOW() LIMIT 1`,
        [clientIp]
      );
      if (res.rowCount && Number(res.rows[0].fail_count) >= AUTH_FAIL_LIMIT) {
        const resetMs = Date.parse(String(res.rows[0].reset_at)) || now + AUTH_FAIL_WINDOW_MS;
        localAuthRateStore.syncCount(clientIp, Number(res.rows[0].fail_count), resetMs);
        limited = true;
      }
    } catch {
      // Fallback gracefully to in-process rate limiter when DB/table is unavailable
    }
  }

  if (limited) {
    c.header("Retry-After", "300");
    return c.json({ error: "Too many authentication failures; try again later" }, 429);
  }
  return null;
}

export async function noteAuthFailure(c: Context): Promise<void> {
  const ip = clientIpFromHeaders((name) => c.req.header(name));
  const now = Date.now();
  localAuthRateStore.recordFailure(ip, now);
  const redisCount = await redisIncrementWithTtl(`auth:fail:${ip}`, Math.ceil(AUTH_FAIL_WINDOW_MS / 1000));
  if (redisCount !== null) {
    localAuthRateStore.syncCount(ip, redisCount, now + AUTH_FAIL_WINDOW_MS);
  }
  if (!pool) return;
  try {
    const res = await pool.query<{ fail_count: number; reset_at: string }>(
      `INSERT INTO auth_rate_limits (ip_key, fail_count, reset_at, updated_at)
       VALUES ($1, 1, NOW() + ($2::bigint * INTERVAL '1 millisecond'), NOW())
       ON CONFLICT (ip_key) DO UPDATE SET
         fail_count = CASE WHEN auth_rate_limits.reset_at <= NOW() THEN 1 ELSE auth_rate_limits.fail_count + 1 END,
         reset_at = CASE WHEN auth_rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE auth_rate_limits.reset_at END,
         updated_at = NOW()
       RETURNING fail_count, reset_at`,
      [ip, AUTH_FAIL_WINDOW_MS]
    );
    if (res.rowCount && redisCount === null) {
      localAuthRateStore.syncCount(ip, Number(res.rows[0].fail_count), Date.parse(String(res.rows[0].reset_at)) || now + AUTH_FAIL_WINDOW_MS);
    }
  } catch {
    // Keep in-memory / Redis protection active even on DB outage
  }
}

export async function clearAuthFailures(c: Context): Promise<void> {
  const ip = clientIpFromHeaders((name) => c.req.header(name));
  localAuthRateStore.clear(ip);
  void redisDel(`auth:fail:${ip}`);
  if (!pool) return;
  try {
    await pool.query(`DELETE FROM auth_rate_limits WHERE ip_key = $1`, [ip]);
  } catch {
    // Non-fatal
  }
}

export function verifyOperatorToken(token: string): boolean {
  if (!operatorConfigured || !token) return false;
  return timingSafeEqual(expected, digest(token));
}

function sessionSignature(payload: string, secretOverride?: string): Buffer {
  const key = secretOverride || config.sessionSecret || config.apiSecretToken;
  return createHmac("sha256", `ars-factory-session:${key}`).update(payload).digest();
}

export function createSessionCookieValue(
  nowSec = Math.floor(Date.now() / 1000),
  userId?: number | null,
  activeTenantId?: string | null
): string {
  const expSec = nowSec + SESSION_TTL_SECONDS;
  let payload: string;
  if (activeTenantId && /^[0-9a-f-]{36}$/i.test(activeTenantId)) {
    payload = `v3.${expSec}.${userId && userId > 0 ? userId : 0}.${activeTenantId.toLowerCase()}`;
  } else if (userId && userId > 0) {
    payload = `v2.${expSec}.${userId}`;
  } else {
    payload = `v1.${expSec}`;
  }
  const sig = sessionSignature(payload).toString("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionCookieValue(raw: string | undefined, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!operatorConfigured || !raw) return false;
  const parts = raw.split(".");
  let payload = "";
  let sigPart = "";
  let expSec = 0;
  if (parts.length === 3 && parts[0] === "v1") {
    expSec = Number(parts[1]);
    payload = `v1.${parts[1]}`;
    sigPart = parts[2];
  } else if (parts.length === 4 && parts[0] === "v2") {
    expSec = Number(parts[1]);
    if (!Number.isInteger(Number(parts[2]))) return false;
    payload = `v2.${parts[1]}.${parts[2]}`;
    sigPart = parts[3];
  } else if (parts.length === 5 && parts[0] === "v3") {
    expSec = Number(parts[1]);
    if (!Number.isInteger(Number(parts[2])) || !/^[0-9a-f-]{36}$/i.test(parts[3])) return false;
    payload = `v3.${parts[1]}.${parts[2]}.${parts[3]}`;
    sigPart = parts[4];
  } else {
    return false;
  }
  if (!Number.isInteger(expSec) || expSec <= nowSec) return false;
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigPart, "base64url");
  } catch {
    return false;
  }
  const expectedSig = sessionSignature(payload);
  if (actualSig.length === expectedSig.length && timingSafeEqual(expectedSig, actualSig)) return true;
  if (config.sessionSecret && config.sessionSecret !== config.apiSecretToken) {
    const legacySig = sessionSignature(payload, config.apiSecretToken);
    return actualSig.length === legacySig.length && timingSafeEqual(legacySig, actualSig);
  }
  return false;
}

let cfJwksCache: { expiresAt: number; keys: Map<string, ReturnType<typeof createPublicKey>> } = {
  expiresAt: 0,
  keys: new Map()
};

async function getCfAccessPublicKey(kid: string): Promise<ReturnType<typeof createPublicKey> | null> {
  if (!config.cfAccessTeamDomain || config.cfAccessAuds.length === 0) return null;
  if (Date.now() < cfJwksCache.expiresAt && cfJwksCache.keys.has(kid)) {
    return cfJwksCache.keys.get(kid) ?? null;
  }
  try {
    const res = await fetch(`https://${config.cfAccessTeamDomain}/cdn-cgi/access/certs`, {
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
    const map = new Map<string, ReturnType<typeof createPublicKey>>();
    for (const jwk of data.keys || []) {
      if (jwk.kid) {
        map.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
      }
    }
    cfJwksCache = { expiresAt: Date.now() + 10 * 60_000, keys: map };
    return map.get(kid) ?? null;
  } catch {
    return null;
  }
}

export function cfJwtAudienceMatches(payloadAud: string | string[] | undefined, allowedAuds: readonly string[]): boolean {
  if (!payloadAud || allowedAuds.length === 0) return false;
  const audList = Array.isArray(payloadAud) ? payloadAud : [payloadAud];
  return audList.some((a) => typeof a === "string" && allowedAuds.includes(a));
}

/**
 * Cryptographically verifies `Cf-Access-Jwt-Assertion` (RS256 signature, issuer, multi-AUD, exp)
 * and returns the authenticated email even before the invited B2B user completes `/signup`.
 */
export async function extractVerifiedCfAccessEmail(jwt: string | undefined): Promise<string | null> {
  if (!jwt || !config.cfAccessTeamDomain || config.cfAccessAuds.length === 0) return null;
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { kid?: string; alg?: string };
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      aud?: string[] | string;
      iss?: string;
      exp?: number;
      email?: string;
    };
    if (!header.kid || header.alg !== "RS256") return null;
    const expectedIss = `https://${config.cfAccessTeamDomain}`;
    if (payload.iss !== expectedIss) return null;

    let allowedAuds = config.cfAccessAuds;
    if (!cfJwtAudienceMatches(payload.aud, allowedAuds) && pool) {
      try {
        const extra = await pool.query<{ audience_tag: string }>(
          `SELECT audience_tag FROM rls_list_active_cf_auds()`
        );
        if (extra.rowCount) {
          allowedAuds = [...allowedAuds, ...extra.rows.map((r) => r.audience_tag)];
        }
      } catch {
        // Fallback to static CF_ACCESS_AUD list
      }
    }
    if (!cfJwtAudienceMatches(payload.aud, allowedAuds)) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec || !payload.email) return null;

    const pubKey = await getCfAccessPublicKey(header.kid);
    if (!pubKey) return null;
    const validSig = cryptoVerify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      pubKey,
      Buffer.from(parts[2], "base64url")
    );
    if (!validSig) return null;
    return payload.email.toLowerCase();
  } catch {
    return null;
  }
}

async function verifyCfAccessJwt(jwt: string | undefined): Promise<string | null> {
  const verifiedEmail = await extractVerifiedCfAccessEmail(jwt);
  if (!verifiedEmail) return null;
  if (pool) {
    try {
      const r = await pool.query<{ id: number }>(
        `UPDATE team_users SET last_login_at = NOW() WHERE LOWER(email) = LOWER($1) AND status = 'active' RETURNING id`,
        [verifiedEmail]
      );
      if (!r.rowCount) return null;
    } catch {
      return null;
    }
  }
  return verifiedEmail;
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function isHttpsRequest(c: Context): boolean {
  const xfProto = c.req.header("X-Forwarded-Proto")?.split(",")[0]?.trim().toLowerCase();
  if (xfProto) return xfProto === "https";
  return c.req.url.startsWith("https://");
}

export function serializeSessionCookie(value: string, maxAgeSec: number, isHttps: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function buildLoginCspHeader(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}' https://cdnjs.cloudflare.com`,
    "font-src 'self' https://cdnjs.cloudflare.com",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'"
  ].join("; ");
}

export const requireOperator = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!operatorConfigured) return c.json({ error: "Operator access is not configured" }, 503);

  const limited = await checkAuthRateLimit(c);
  if (limited) return limited;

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
  const isValidHeaderToken = timingSafeEqual(expected, tokenDigest);

  // Scoped SHA-256 Tenant API Keys (`ars_ing_...` / `ars_live_...`)
  if (!isMetricsReader && !isValidHeaderToken && match?.[1].toLowerCase() === "bearer" && isScopedTenantApiKeyFormat(token)) {
    const apiKeyCtx = await verifyTenantApiKey(token);
    if (!apiKeyCtx) {
      await noteAuthFailure(c);
      return c.json({ error: "Invalid, expired, or revoked API key" }, 401);
    }
    if (!apiKeyScopeAllowsRequest(apiKeyCtx.scopes, c.req.method, c.req.path)) {
      return c.json({ error: "Forbidden: API key scope does not permit this endpoint" }, 403);
    }
    await clearAuthFailures(c);
    const keyPerms = new Set<string>();
    if (apiKeyCtx.scopes.has("cli:releases")) keyPerms.add("releases:manage");
    const authApiKeyUser: AuthUser = {
      id: null,
      name: `apikey:${apiKeyCtx.tenantSlug}`,
      email: "",
      isRootToken: false,
      activeTenantId: apiKeyCtx.tenantId,
      permissions: keyPerms,
      apiKeyScopes: apiKeyCtx.scopes,
      apiKeyId: apiKeyCtx.keyId
    };
    c.set("authUser" as never, authApiKeyUser);
    await runWithTenantScope(
      { userId: null, tenantId: apiKeyCtx.tenantId, systemScopes: ["*"] },
      () => next()
    );
    return;
  }

  const sessionCookie = c.req.path !== "/metrics"
    ? parseCookie(c.req.header("Cookie"), SESSION_COOKIE_NAME)
    : undefined;
  const isValidCookie = verifySessionCookieValue(sessionCookie);
  const cfAssertion = c.req.header("Cf-Access-Jwt-Assertion");
  const cfEmail = (!isMetricsReader && !isValidHeaderToken && !isValidCookie && c.req.path !== "/metrics")
    ? await verifyCfAccessJwt(cfAssertion)
    : null;

  if (!isMetricsReader && !isValidHeaderToken && !isValidCookie && !cfEmail) {
    const accept = (c.req.header("Accept") || "").toLowerCase();
    const isBrowserPage = c.req.method === "GET"
      && accept.includes("text/html")
      && (c.req.path === "/" || c.req.path.startsWith("/visoes/") || c.req.path === "/sistemas" || c.req.path.startsWith("/sistemas/"));
    // If visitor passed Cloudflare Access SSO but hasn't redeemed their B2B invitation yet, send them to /signup without recording an auth failure
    if (isBrowserPage && cfAssertion) {
      const ssoPendingEmail = await extractVerifiedCfAccessEmail(cfAssertion);
      if (ssoPendingEmail) {
        return c.redirect("/signup", 302);
      }
    }
    await noteAuthFailure(c);
    if (isBrowserPage) {
      const nonce = digest(`${Date.now()}:${Math.random()}`).toString("base64").slice(0, 24);
      c.header("Content-Security-Policy", buildLoginCspHeader(nonce));
      return c.html(renderLoginHtml(nonce, config.demoMode, Boolean(sessionCookie)), 401);
    }
    c.header("WWW-Authenticate", c.req.path === "/" ? 'Basic realm="Ars Factory", charset="UTF-8"' : "Bearer");
    return c.json({ error: "Authentication required" }, 401);
  }
  await clearAuthFailures(c);
  const cookieUserId = isValidCookie ? parseSessionUserId(sessionCookie) : null;
  const cookieTenantId = isValidCookie ? parseSessionTenantId(sessionCookie) : null;
  const isRootToken = isValidHeaderToken || (isValidCookie && cookieUserId === null);
  const authUser: AuthUser = isMetricsReader
    ? {
        id: null,
        name: "metrics-collector",
        email: "",
        isRootToken: false,
        activeTenantId: FOUNDER_TENANT_ID,
        permissions: new Set<string>(["metrics:read"])
      }
    : await resolveAuthUser({ isRootToken, userId: cookieUserId, cfEmail, cookieTenantId });
  c.set("authUser" as never, authUser);
  await runWithTenantScope(
    { userId: authUser.id, tenantId: authUser.activeTenantId, systemScopes: ["*"] },
    () => next()
  );
});
