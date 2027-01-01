import assert from "node:assert/strict";
import test from "node:test";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-saas-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("SaaS-3: RFC 6238 TOTP MFA generation, ±1 window verification, and one-time recovery codes", async () => {
  const {
    base32Decode,
    base32Encode,
    buildOtpAuthUri,
    computeTotpCode,
    consumeRecoveryCode,
    generateRecoveryCodes,
    generateTotpSecret,
    verifyTotpCode
  } = await import("../dist/services/mfa-totp.js");

  const secret = generateTotpSecret(20);
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal(base32Encode(base32Decode(secret)), secret);

  const fixedTs = 1_735_689_600_000;
  const codeNow = computeTotpCode(secret, fixedTs);
  assert.match(codeNow, /^\d{6}$/);

  assert.equal(verifyTotpCode(secret, codeNow, fixedTs), true);
  // +30s (+1 step) allowed within ±1 window
  assert.equal(verifyTotpCode(secret, codeNow, fixedTs + 30_000), true);
  // +90s (+3 steps) rejected outside ±1 window
  const codeFar = computeTotpCode(secret, fixedTs + 90_000);
  if (codeFar !== codeNow) {
    assert.equal(verifyTotpCode(secret, codeFar, fixedTs), false);
  }
  assert.equal(verifyTotpCode(secret, "abcdef", fixedTs), false);

  const uri = buildOtpAuthUri({ secretBase32: secret, email: "cto@cliente.com.br" });
  assert.ok(uri.startsWith("otpauth://totp/"));
  assert.ok(uri.includes(`secret=${secret}`));

  const { rawCodes, sha256Hashes } = generateRecoveryCodes(8);
  assert.equal(rawCodes.length, 8);
  assert.equal(sha256Hashes.length, 8);

  const firstUse = consumeRecoveryCode(sha256Hashes, rawCodes[2]);
  assert.equal(firstUse.matched, true);
  assert.equal(firstUse.remainingHashes.length, 7);

  // Replay of already-consumed recovery code must fail
  const replay = consumeRecoveryCode(firstUse.remainingHashes, rawCodes[2]);
  assert.equal(replay.matched, false);
  assert.equal(replay.remainingHashes.length, 7);
});

test("SaaS-3: Scoped SHA-256 API keys enforce least-privilege endpoint boundaries", async () => {
  const {
    apiKeyScopeAllowsRequest,
    generateRawApiKey,
    hashApiKey,
    isScopedTenantApiKeyFormat,
    sanitizeApiKeyScopes
  } = await import("../dist/services/api-keys.js");

  const ing = generateRawApiKey("ingest");
  const live = generateRawApiKey("live");
  assert.equal(isScopedTenantApiKeyFormat(ing.rawKey), true);
  assert.equal(isScopedTenantApiKeyFormat(live.rawKey), true);
  assert.equal(ing.keySha256, hashApiKey(ing.rawKey));
  assert.equal(ing.keySha256.length, 64);

  assert.deepEqual(sanitizeApiKeyScopes(["cli:releases", "evil:root", "cli:releases"]), ["cli:releases"]);

  const cliScopes = new Set(["cli:releases"]);
  assert.equal(apiKeyScopeAllowsRequest(cliScopes, "POST", "/api/v1/releases/deploy"), true);
  assert.equal(apiKeyScopeAllowsRequest(cliScopes, "POST", "/api/v1/releases/sourcemaps"), true);
  assert.equal(apiKeyScopeAllowsRequest(cliScopes, "GET", "/api/v1/ops/users"), false);
  assert.equal(apiKeyScopeAllowsRequest(cliScopes, "POST", "/api/v1/saas/b2b/tenants"), false);

  const otlpScopes = new Set(["ingest:otlp"]);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/rum/beacon"), true);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/releases/rum-errors"), true);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/ops/action"), false);

  const readScopes = new Set(["api:read"]);
  assert.equal(apiKeyScopeAllowsRequest(readScopes, "GET", "/api/v1/observability/overview"), true);
  assert.equal(apiKeyScopeAllowsRequest(readScopes, "GET", "/api/v1/saas/catalog/systems"), true);
  assert.equal(apiKeyScopeAllowsRequest(readScopes, "POST", "/api/v1/observability/overview"), false);
  assert.equal(apiKeyScopeAllowsRequest(readScopes, "GET", "/api/v1/saas/b2b/overview"), false);
});

test("SaaS-2: Dynamic tenant system catalog regex guard blocks ReDoS and preserves Founder Tenant #1", async () => {
  const { FOUNDER_TENANT_ID } = await import("../dist/db/index.js");
  const { listTenantSystems, validateSafeDiscoveryRegex } = await import("../dist/services/system-catalog.js");

  assert.equal(validateSafeDiscoveryRegex("^payments-(prod|stg)-.*", "extraContainerRegex"), "^payments-(prod|stg)-.*");
  assert.throws(() => validateSafeDiscoveryRegex("(a+)+$", "extraContainerRegex"), /ReDoS/);
  assert.throws(() => validateSafeDiscoveryRegex("[unclosed", "extraContainerRegex"), /válida/);

  const founderSystems = await listTenantSystems(FOUNDER_TENANT_ID);
  assert.ok(founderSystems.length >= 12);
  assert.ok(founderSystems.some((s) => s.slug === "legalpro-360"));
  assert.ok(founderSystems.some((s) => s.slug === "ars-factory"));
});

test("SaaS-1..3: Multi-AUD Cloudflare Access, v3 Tenant Session Cookie, Closed /signup & CSP Compliance", async () => {
  const {
    cfJwtAudienceMatches,
    createSessionCookieValue,
    parseSessionTenantId,
    verifySessionCookieValue
  } = await import("../dist/auth.js");
  const { generateRawInvitationToken, hashInvitationToken } = await import("../dist/services/tenants.js");
  const { app } = await import("../dist/app.js");

  // Multi-AUD support for factory.arsdatascience.com + ars-observabilidade360.arsdatascience.com
  const allowedAuds = ["aud-factory-001", "aud-saas-observabilidade360-002"];
  assert.equal(cfJwtAudienceMatches(["aud-saas-observabilidade360-002"], allowedAuds), true);
  assert.equal(cfJwtAudienceMatches("aud-factory-001", allowedAuds), true);
  assert.equal(cfJwtAudienceMatches(["aud-other-app"], allowedAuds), false);

  // v3 HMAC-SHA256 session cookie binds activeTenantId tamper-proof
  const tenantUuid = "00000000-0000-4000-a000-000000000777";
  const nowSec = Math.floor(Date.now() / 1000);
  const v3Cookie = createSessionCookieValue(nowSec, 42, tenantUuid);
  assert.equal(verifySessionCookieValue(v3Cookie, nowSec + 10), true);
  assert.equal(parseSessionTenantId(v3Cookie), tenantUuid);
  const tamperedCookie = v3Cookie.replace("000000000777", "000000000001");
  assert.equal(verifySessionCookieValue(tamperedCookie, nowSec + 10), false);

  // Closed B2B invitation token format & SHA-256 hashing
  const inv = generateRawInvitationToken();
  assert.match(inv.rawToken, /^ars_inv_[A-Za-z0-9_-]{24,}$/);
  assert.equal(inv.tokenSha256, hashInvitationToken(inv.rawToken));

  // GET /signup renders 200 with strict CSP nonce, zero inline style=, zero innerHTML
  const signupRes = await app.request("/signup");
  assert.equal(signupRes.status, 200);
  const csp = signupRes.headers.get("content-security-policy") || "";
  assert.match(csp, /script-src 'nonce-[^']+'/);
  const signupHtml = await signupRes.text();
  assert.ok(signupHtml.includes("Ativação de Workspace B2B"));
  assert.equal(/\sstyle="/i.test(signupHtml), false, "Inline style= attribute forbidden by CSP");
  assert.equal(/innerHTML/i.test(signupHtml), false, "innerHTML forbidden by security invariants");

  // POST /api/v1/auth/signup without valid B2B invitation token is strictly blocked (403)
  const uninvitedRes = await app.request("/api/v1/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Uninvited User", password: "StrongPassword123!" })
  });
  assert.equal(uninvitedRes.status, 403);

  // Authenticated GET /visoes/saas-multitenant renders #tab-saas-b2b and #tenant-workspace-select cleanly
  const opAuth = { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` };
  const dashRes = await app.request("/visoes/saas-multitenant", { headers: opAuth });
  assert.equal(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  assert.ok(dashHtml.includes('id="tab-saas-b2b"'));
  assert.ok(dashHtml.includes('id="tenant-workspace-select"'));
  assert.equal(/\sstyle="/i.test(dashHtml), false, "Dashboard HTML must have zero inline style= attributes");
});
