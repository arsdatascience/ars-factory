import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-saas-5-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("SaaS-5: OTLP gateway scrubs PII, enforces server-derived X-Scope-OrgID & quota 429, and enforces API key scopes", async () => {
  const { ingestOtlpSignalBatch, checkOtlpTenantRateLimit } = await import("../dist/services/otlp-gateway.js");
  const { apiKeyScopeAllowsRequest } = await import("../dist/services/api-keys.js");
  const { app } = await import("../dist/app.js");

  const tenantA = "00000000-0000-4000-a000-000000000001";
  const fakeEmail = "cliente.sigiloso@exemplo.com.br";
  const fakeJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
  const fakeCpf = "123.456.789-00";
  const fakeKey = "sk-proj-1234567890abcdefghijklmnopqrstuv";

  let forwardedHeaders = null;
  let forwardedBody = "";

  const res = await ingestOtlpSignalBatch({
    tenantId: tenantA,
    signalType: "logs",
    rawPayload: {
      resourceLogs: [
        {
          scopeLogs: [
            {
              logRecords: [
                {
                  body: {
                    stringValue: `email=${fakeEmail} cpf=${fakeCpf} auth=Bearer ${fakeJwt} key=${fakeKey}`
                  },
                  attributes: [{ key: "api_key", value: { stringValue: fakeKey } }]
                },
                {
                  body: { stringValue: "ok health log" }
                }
              ]
            }
          ]
        }
      ]
    },
    forwardToCollector: true,
    fetchFn: async (_url, init) => {
      forwardedHeaders = init?.headers || {};
      forwardedBody = String(init?.body || "");
      return new Response("{}", { status: 200 });
    }
  });

  assert.equal(res.accepted, true);
  assert.equal(res.signalType, "logs");
  assert.equal(res.acceptedItems, 2);
  assert.ok(res.scrubbedPiiCount >= 3, `Expected >= 3 PII/secret redactions, got ${res.scrubbedPiiCount}`);
  assert.equal(res.scopeOrgIdHeader, tenantA);
  assert.equal(res.forwarded, true);

  assert.equal(forwardedHeaders["X-Scope-OrgID"], tenantA);
  assert.equal(forwardedBody.includes(fakeEmail), false);
  assert.equal(forwardedBody.includes(fakeCpf), false);
  assert.equal(forwardedBody.includes(fakeJwt), false);
  assert.equal(forwardedBody.includes(fakeKey), false);

  // Scoped `ingest:otlp` allows OTLP ingest and blocks admin/SaaS routes
  const otlpScopes = new Set(["ingest:otlp"]);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/observability/ingest/v1/logs"), true);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/observability/ingest/v1/traces"), true);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/observability/ingest/v1/metrics"), true);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "GET", "/api/v1/observability/ingest/summary"), false);
  assert.equal(apiKeyScopeAllowsRequest(otlpScopes, "POST", "/api/v1/saas/b2b/tenants"), false);

  // Client cannot spoof X-Scope-OrgID header on HTTP route
  const httpRes = await app.request("/api/v1/observability/ingest/v1/traces", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.API_SECRET_TOKEN}`,
      "Content-Type": "application/json",
      "X-Scope-OrgID": "99999999-9999-4999-a999-999999999999"
    },
    body: JSON.stringify({
      resourceSpans: [{ scopeSpans: [{ spans: [{ name: `span-${fakeEmail}` }] }] }]
    })
  });
  assert.equal(httpRes.status, 202);
  assert.equal(httpRes.headers.get("X-Scope-OrgID"), tenantA);
  const httpJson = await httpRes.json();
  assert.equal(httpJson.tenantId, tenantA);
  assert.equal(httpJson.acceptedItems, 1);
  assert.ok(httpJson.scrubbedPiiCount >= 1);

  // Rate limit quota enforcement (per-tenant anti-noisy-neighbor)
  const quotaTenant = randomUUID();
  const r1 = await checkOtlpTenantRateLimit(quotaTenant, 2);
  const r2 = await checkOtlpTenantRateLimit(quotaTenant, 2);
  const r3 = await checkOtlpTenantRateLimit(quotaTenant, 2);
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.equal(r3.remaining, 0);
});

test("SaaS-5: Cloudflare R2 object keys enforce tenant prefix and block cross-tenant reads", async () => {
  const {
    archiveAndVerifyWindow,
    buildTenantColdArchiveObjectKey,
    ColdArchiveAccessDeniedError,
    InMemoryColdStorageBackend,
    readVerifiedColdArchiveRows
  } = await import("../dist/services/cold-archiver.js");

  const tenantA = "00000000-0000-4000-a000-000000000001";
  const tenantB = "22222222-2222-4222-a222-222222222222";
  const storage = new InMemoryColdStorageBackend();
  const nowMs = Date.parse("2026-12-31T20:00:00Z");

  const key = buildTenantColdArchiveObjectKey({
    tenantId: tenantA,
    systemSlug: "contdigital",
    sourceTable: "slo_evaluations",
    startDay: "2026-12-30",
    winHash: "abcdef0123456789"
  });
  assert.equal(key, `tenants/${tenantA}/cold-archive/contdigital/slo_evaluations/2026-12-30/abcdef0123456789.ndjson.gz`);

  const archived = await archiveAndVerifyWindow({
    tenantId: tenantA,
    sourceTable: "slo_evaluations",
    systemSlug: "contdigital",
    windowStartIso: "2026-12-30T00:00:00Z",
    windowEndIso: "2026-12-31T00:00:00Z",
    rows: [{ id: "1", system_slug: "contdigital", timestampIso: "2026-12-30T05:00:00Z", payload: { ok: true } }],
    storage,
    nowMs
  });
  assert.ok(archived.manifest.objectKey.startsWith(`tenants/${tenantA}/cold-archive/contdigital/`));

  // Tenant A reads own archive
  const rowsA = await readVerifiedColdArchiveRows({
    manifest: archived.manifest,
    authorizedTenantId: tenantA,
    authorizedSystemScopes: ["contdigital"],
    storage
  });
  assert.equal(rowsA.length, 1);

  // Tenant B CANNOT read Tenant A's archive even with wildcard system scope
  await assert.rejects(
    () =>
      readVerifiedColdArchiveRows({
        manifest: archived.manifest,
        authorizedTenantId: tenantB,
        authorizedSystemScopes: ["*"],
        storage
      }),
    ColdArchiveAccessDeniedError
  );
});

test("SaaS-5 (PG): Migration 037 applies cleanly with FORCE RLS & zero cross-tenant leaks on rag_vector_samples and otlp_ingest_batches", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 25000
}, async () => {
  const schema = "factory_saas5_" + randomUUID().replaceAll("-", "");
  const rlsRole = "saas5_rls_" + randomUUID().replaceAll("-", "").slice(0, 8);
  const rlsPass = "saas5_pw_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();

  const adminUrl = new URL(process.env.TEST_DATABASE_URL);
  adminUrl.searchParams.set("options", `-c search_path=${schema}`);

  const rlsUrl = new URL(process.env.TEST_DATABASE_URL);
  rlsUrl.username = rlsRole;
  rlsUrl.password = rlsPass;
  rlsUrl.searchParams.set("options", `-c search_path=${schema}`);

  const tenantA = "00000000-0000-4000-a000-000000000001";
  const tenantB = "00000000-0000-4000-a000-000000000502";

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    execFileSync(process.execPath, ["dist/db/migrate.js"], {
      env: { ...process.env, DATABASE_URL: adminUrl.toString(), MIGRATION_DATABASE_URL: adminUrl.toString() },
      timeout: 20000
    });

    const migRes = await admin.query(
      `SELECT version FROM ${schema}.factory_schema_migrations WHERE version = '037-pgvector-and-otlp-gateway.sql'`
    );
    assert.equal(migRes.rowCount, 1);

    await admin.query(
      `INSERT INTO ${schema}.tenants (id, slug, name, plan_tier, status) VALUES ($1::uuid, 'tenant-b-saas5', 'Tenant B', 'enterprise', 'active')`,
      [tenantB]
    );
    await admin.query(
      `INSERT INTO ${schema}.systems (tenant_id, slug, name, name_en, category) VALUES ($1::uuid, 'sys-b', 'Sistema B', 'System B', 'platform')`,
      [tenantB]
    );

    await admin.query(
      `INSERT INTO ${schema}.rag_vector_samples
         (tenant_id, system_slug, environment, collection_name, embedding_model, vector_dim, embedding_json, eval_score, ttft_ms)
       VALUES
         ($1::uuid, 'contdigital', 'production', 'docs', 'text-embedding-3-small', 3, '[0.1,0.2,0.3]'::jsonb, 0.91, 140),
         ($2::uuid, 'sys-b', 'production', 'docs', 'text-embedding-3-small', 3, '[0.9,0.1,0.0]'::jsonb, 0.72, 320)`,
      [tenantA, tenantB]
    );
    await admin.query(
      `INSERT INTO ${schema}.otlp_ingest_batches (tenant_id, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded)
       VALUES
         ($1::uuid, 'logs', 5, 2, 512, false),
         ($2::uuid, 'traces', 3, 0, 256, false)`,
      [tenantA, tenantB]
    );

    // Verify FORCE RLS is enabled on both SaaS-5 tables
    const rlsRes = await admin.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1 AND relname IN ('rag_vector_samples', 'otlp_ingest_batches')`,
      [schema]
    );
    assert.equal(rlsRes.rows.length, 2);
    for (const row of rlsRes.rows) {
      assert.equal(row.relrowsecurity, true, `${row.relname} missing ENABLE RLS`);
      assert.equal(row.relforcerowsecurity, true, `${row.relname} missing FORCE RLS`);
    }

    await admin.query(`CREATE ROLE ${rlsRole} LOGIN PASSWORD '${rlsPass}' NOSUPERUSER NOBYPASSRLS NOCREATEDB`);
    await admin.query(`GRANT USAGE ON SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${rlsRole}`);
    await admin.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${schema} TO ${rlsRole}`);

    const rlsPool = new pg.Pool({ connectionString: rlsUrl.toString(), max: 1 });
    try {
      const c = await rlsPool.connect();
      try {
        // Fail-closed: empty scope returns 0 rows
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', 'NONE', true), set_config('app.system_scopes', '', true)");
        assert.equal((await c.query(`SELECT count(*)::int AS c FROM rag_vector_samples`)).rows[0].c, 0);
        assert.equal((await c.query(`SELECT count(*)::int AS c FROM otlp_ingest_batches`)).rows[0].c, 0);
        await c.query("COMMIT");

        // Tenant A sees only Tenant A rows
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.enforce_rls', 'on', true), set_config('app.current_tenant_id', $1, true), set_config('app.system_scopes', '*', true)", [tenantA]);
        const vecA = await c.query(`SELECT tenant_id::text, system_slug FROM rag_vector_samples`);
        assert.equal(vecA.rows.length, 1);
        assert.equal(vecA.rows[0].tenant_id, tenantA);
        assert.equal(vecA.rows[0].system_slug, "contdigital");
        const batchA = await c.query(`SELECT tenant_id::text, signal_type FROM otlp_ingest_batches`);
        assert.equal(batchA.rows.length, 1);
        assert.equal(batchA.rows[0].signal_type, "logs");
        await c.query("COMMIT");
      } finally {
        c.release();
      }
    } finally {
      await rlsPool.end();
      await admin.query(`REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`REVOKE USAGE ON SCHEMA ${schema} FROM ${rlsRole}`);
      await admin.query(`DROP ROLE IF EXISTS ${rlsRole}`);
    }
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
