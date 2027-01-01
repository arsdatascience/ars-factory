import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-v2-gaps-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("V2 Gaps: ReadOnlyMcpRegistry graph.query_blast_radius, Stripe HMAC replay guard, and /visoes/grafo-topologia CSP UI", async () => {
  const { ReadOnlyMcpRegistry } = await import("../dist/services/egress-mcp-guard.js");
  const { verifyStripeWebhookSignature } = await import("../dist/services/metering-billing.js");
  const { app } = await import("../dist/app.js");

  // 1. Read-only MCP tool `graph.query_blast_radius` works without LLM-controlled tenant escalation
  const mcp = new ReadOnlyMcpRegistry();
  const out = await mcp.invoke({
    toolName: "graph.query_blast_radius",
    rawArgs: { node_key: "sys:ars-factory", tenant_id: "99999999-9999-4999-a999-999999999999", max_hops: 2 },
    systemSlug: "ars-factory",
    incidentId: "1"
  });
  assert.equal(out.toolName, "graph.query_blast_radius");
  assert.equal(out.payload.backend, "postgres");
  assert.match(out.outputHash, /^[0-9a-f]{64}$/);

  // 2. Stripe webhook HMAC-SHA256 verification + replay protection
  const secret = "whsec_test_secret_123456789";
  const body = JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" });
  const nowSec = 1_750_000_000;
  const sig = createHmac("sha256", secret).update(`${nowSec}.${body}`).digest("hex");
  assert.equal(verifyStripeWebhookSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec), true);
  assert.equal(verifyStripeWebhookSignature(body, `t=${nowSec - 600},v1=${sig}`, secret, nowSec), false);
  assert.equal(verifyStripeWebhookSignature(body, `t=${nowSec},v1=${"0".repeat(64)}`, secret, nowSec), false);

  // 3. New /visoes/grafo-topologia UI route passes CSP nonce, zero inline style="", zero innerHTML
  const res = await app.request("/visoes/grafo-topologia", {
    headers: { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` }
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('id="tab-graph-explorer"'));
  assert.ok(html.includes('id="btn-graph-sync"'));
  assert.ok(html.includes('id="graph-dlq-list"'));
  assert.ok(html.includes('id="graph-quotas-list"'));
  assert.ok(html.includes("function loadGraphExplorer("));
  assert.equal(/\sstyle="/i.test(html), false, "Inline style attribute detected");
  assert.equal(/\.innerHTML\s*=/i.test(html), false, "Unsafe innerHTML assignment detected");

  // 4. Billing & graph status routes respond 200
  const [gStat, qStat] = await Promise.all([
    app.request("/api/v1/graph/status", { headers: { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` } }),
    app.request("/api/v1/billing/quotas", { headers: { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` } })
  ]);
  assert.equal(gStat.status, 200);
  assert.equal(qStat.status, 200);
  const gJson = await gStat.json();
  assert.equal(gJson.bitemporalEnabled, true);
  assert.equal(gJson.activeBackend, "postgres");
});

test("V2 Gaps (PG): Migration 041 SaaS-6 enforces 0 unindexed individual FK columns (CI parity) and FORCE RLS", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const schema = "factory_v2gaps_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();
  const adminUrl = new URL(process.env.TEST_DATABASE_URL);
  adminUrl.searchParams.set("options", `-c search_path=${schema}`);

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    execFileSync(process.execPath, ["dist/db/migrate.js"], {
      env: { ...process.env, DATABASE_URL: adminUrl.toString(), MIGRATION_DATABASE_URL: adminUrl.toString() },
      timeout: 25000
    });

    // Exact same per-column FK index check executed by GitHub Actions CI!
    const unidx = await admin.query(
      `SELECT conrelid::regclass::text AS tbl, a.attname AS col
       FROM pg_constraint c
       JOIN pg_namespace n ON n.oid = c.connamespace
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
       WHERE n.nspname = $1 AND c.contype = 'f'
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i
           WHERE i.indrelid = c.conrelid AND i.indkey[0] = a.attnum
         )`,
      [schema]
    );
    assert.deepEqual(unidx.rows, [], `Unindexed individual FK columns: ${JSON.stringify(unidx.rows)}`);

    const missingRls = await admin.query(
      `SELECT cl.relname
       FROM pg_class cl
       JOIN pg_namespace n ON n.oid = cl.relnamespace
       WHERE n.nspname = $1 AND cl.relkind = 'r'
         AND cl.relname IN ('tenant_usage_hourly', 'tenant_subscriptions', 'billing_webhook_events')
         AND (NOT cl.relrowsecurity OR NOT cl.relforcerowsecurity)`,
      [schema]
    );
    assert.deepEqual(missingRls.rows, [], `Tables missing FORCE RLS: ${JSON.stringify(missingRls.rows)}`);

    const plans = await admin.query(`SELECT plan_tier FROM ${schema}.saas_plan_definitions ORDER BY plan_tier`);
    assert.equal(plans.rowCount, 4);
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
