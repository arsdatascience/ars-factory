import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pool } from "../db/index.js";

export const VALID_API_KEY_SCOPES = [
  "ingest:otlp",
  "ingest:edge_agent",
  "cli:releases",
  "api:read"
] as const;

export type ApiKeyScope = (typeof VALID_API_KEY_SCOPES)[number];

export interface TenantApiKeyView {
  id: string;
  tenantId: string;
  name: string;
  keyPrefix: string;
  keyLast4: string;
  scopes: ApiKeyScope[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface VerifiedApiKeyContext {
  keyId: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  scopes: Set<ApiKeyScope>;
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.trim(), "utf8").digest("hex");
}

export function isScopedTenantApiKeyFormat(token: string): boolean {
  return /^ars_(ing|live)_[A-Za-z0-9_-]{24,80}$/.test(token.trim());
}

export function generateRawApiKey(kind: "ingest" | "live" = "ingest"): {
  rawKey: string;
  keyPrefix: string;
  keyLast4: string;
  keySha256: string;
} {
  const prefixTag = kind === "live" ? "ars_live_" : "ars_ing_";
  const secretPart = randomBytes(28).toString("base64url");
  const rawKey = `${prefixTag}${secretPart}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 14),
    keyLast4: rawKey.slice(-4),
    keySha256: hashApiKey(rawKey)
  };
}

export function sanitizeApiKeyScopes(scopes: unknown): ApiKeyScope[] {
  if (!Array.isArray(scopes)) return ["ingest:otlp"];
  const allowed = new Set<string>(VALID_API_KEY_SCOPES);
  const filtered = Array.from(new Set(scopes.map((s) => String(s).trim()).filter((s) => allowed.has(s)))) as ApiKeyScope[];
  return filtered.length > 0 ? filtered : ["ingest:otlp"];
}

/**
 * Strictly enforces least-privilege path/method access for scoped API keys.
 * A `cli:releases` or `ingest:otlp` key NEVER grants admin/ops/RBAC access.
 */
export function apiKeyScopeAllowsRequest(scopes: ReadonlySet<string>, method: string, path: string): boolean {
  const m = method.toUpperCase();
  if (path === "/health" || path === "/ready") return true;

  if (scopes.has("cli:releases")) {
    if (path === "/api/v1/releases" || path.startsWith("/api/v1/releases/")) {
      return m === "GET" || m === "POST";
    }
  }

  if (scopes.has("ingest:otlp")) {
    if (
      (m === "POST" && path === "/api/v1/rum/beacon") ||
      (m === "POST" && path === "/api/v1/releases/rum-errors") ||
      (m === "POST" && path.startsWith("/api/v1/observability/ingest"))
    ) {
      return true;
    }
  }

  if (scopes.has("ingest:edge_agent")) {
    if (
      (m === "POST" && path === "/api/v1/edge/heartbeat") ||
      (m === "GET" && path === "/api/v1/edge/commands/poll") ||
      (m === "POST" && /^\/api\/v1\/edge\/commands\/[0-9a-f-]{36}\/result$/i.test(path)) ||
      (m === "POST" && path === "/api/v1/ops/git-heartbeat") ||
      (m === "POST" && path === "/api/v1/rum/beacon") ||
      (m === "POST" && path.startsWith("/api/v1/releases/"))
    ) {
      return true;
    }
  }

  if (scopes.has("api:read") && m === "GET") {
    if (
      path.startsWith("/api/v1/observability/") ||
      path.startsWith("/api/v1/monitoring/") ||
      path.startsWith("/api/v1/p0/") ||
      path.startsWith("/api/v1/p1/") ||
      path.startsWith("/api/v1/p2/") ||
      path.startsWith("/api/v1/status/") ||
      path === "/api/v1/saas/catalog/systems" ||
      path === "/api/v1/saas/workspaces"
    ) {
      return true;
    }
  }

  return false;
}

export async function createTenantApiKey(input: {
  tenantId: string;
  name: string;
  kind?: "ingest" | "live";
  scopes: unknown;
  expiresInDays?: number | null;
  createdByUserId?: number | null;
}): Promise<TenantApiKeyView & { rawKey: string }> {
  if (!pool) throw new Error("Database unavailable");
  const cleanName = String(input.name || "").trim().slice(0, 120);
  if (cleanName.length < 3) throw new Error("Informe um nome com ao menos 3 caracteres para a chave.");
  const scopes = sanitizeApiKeyScopes(input.scopes);
  const kind = input.kind === "live" || scopes.includes("api:read") || scopes.includes("cli:releases") ? "live" : "ingest";
  const generated = generateRawApiKey(kind);
  const id = randomUUID();
  const days = input.expiresInDays && Number(input.expiresInDays) > 0
    ? Math.min(3650, Math.floor(Number(input.expiresInDays)))
    : null;

  const res = await pool.query<{
    expires_at: string | null;
    created_at: string;
  }>(
    `INSERT INTO tenant_api_keys
       (id, tenant_id, name, key_prefix, key_last4, key_sha256, scopes, created_by, expires_at)
     VALUES (
       $1::uuid, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8,
       CASE WHEN $9::int IS NOT NULL THEN NOW() + ($9::int || ' days')::interval ELSE NULL END
     )
     RETURNING expires_at::text, created_at::text`,
    [
      id,
      input.tenantId,
      cleanName,
      generated.keyPrefix,
      generated.keyLast4,
      generated.keySha256,
      JSON.stringify(scopes),
      input.createdByUserId ?? null,
      days
    ]
  );

  return {
    id,
    tenantId: input.tenantId,
    name: cleanName,
    rawKey: generated.rawKey,
    keyPrefix: generated.keyPrefix,
    keyLast4: generated.keyLast4,
    scopes,
    expiresAt: res.rows[0].expires_at,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: res.rows[0].created_at
  };
}

export async function listTenantApiKeys(tenantId: string): Promise<TenantApiKeyView[]> {
  if (!pool) return [];
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    name: string;
    key_prefix: string;
    key_last4: string;
    scopes: ApiKeyScope[];
    expires_at: string | null;
    revoked_at: string | null;
    last_used_at: string | null;
    created_at: string;
  }>(
    `SELECT id::text, tenant_id::text, name, key_prefix, key_last4, scopes,
            expires_at::text, revoked_at::text, last_used_at::text, created_at::text
     FROM tenant_api_keys
     WHERE tenant_id = $1::uuid
     ORDER BY created_at DESC`,
    [tenantId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    name: r.name,
    keyPrefix: r.key_prefix,
    keyLast4: r.key_last4,
    scopes: sanitizeApiKeyScopes(r.scopes),
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    lastUsedAt: r.last_used_at,
    createdAt: r.created_at
  }));
}

export async function revokeTenantApiKey(tenantId: string, keyId: string): Promise<boolean> {
  if (!pool) return false;
  const res = await pool.query(
    `UPDATE tenant_api_keys
     SET revoked_at = NOW()
     WHERE tenant_id = $1::uuid AND id = $2::uuid AND revoked_at IS NULL`,
    [tenantId, keyId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function verifyTenantApiKey(rawKey: string): Promise<VerifiedApiKeyContext | null> {
  if (!pool || !isScopedTenantApiKeyFormat(rawKey)) return null;
  const sha = hashApiKey(rawKey);
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    scopes: unknown;
    slug: string;
    tenant_name: string;
  }>(
    `UPDATE tenant_api_keys k
     SET last_used_at = NOW()
     FROM tenants t
     WHERE k.key_sha256 = $1
       AND k.tenant_id = t.id
       AND t.status IN ('active', 'trialing')
       AND k.revoked_at IS NULL
       AND (k.expires_at IS NULL OR k.expires_at > NOW())
     RETURNING k.id::text, k.tenant_id::text, k.scopes, t.slug, t.name AS tenant_name`,
    [sha]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    keyId: row.id,
    tenantId: row.tenant_id,
    tenantSlug: row.slug,
    tenantName: row.tenant_name,
    scopes: new Set(sanitizeApiKeyScopes(row.scopes))
  };
}
