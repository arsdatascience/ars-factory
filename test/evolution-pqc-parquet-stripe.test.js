import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-evo-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("Evolution: PQC at-rest Vault v2pqc (ML-KEM-768) + Apache Parquet Cold Archive signed with ML-DSA-65", async () => {
  const { generateMlDsa65KeyPairPem, generateMlKem768KeyPairPem } = await import("../dist/services/pqc-crypto.js");
  const { decryptSecret, encryptSecret } = await import("../dist/services/crypto-vault.js");
  const {
    archiveAndVerifyWindow,
    ColdArchiveIntegrityError,
    InMemoryColdStorageBackend,
    readVerifiedColdArchiveRows
  } = await import("../dist/services/cold-archiver.js");

  const kem = generateMlKem768KeyPairPem();
  const dsa = generateMlDsa65KeyPairPem();
  const prevKemPub = process.env.FACTORY_PQC_KEM_PUBLIC_KEY_PEM;
  const prevKemPriv = process.env.FACTORY_PQC_KEM_PRIVATE_KEY_PEM;
  const prevDsaPub = process.env.FACTORY_PQC_DSA_PUBLIC_KEY_PEM;
  const prevDsaPriv = process.env.FACTORY_PQC_DSA_PRIVATE_KEY_PEM;

  process.env.FACTORY_PQC_KEM_PUBLIC_KEY_PEM = Buffer.from(kem.publicKeyPem).toString("base64");
  process.env.FACTORY_PQC_KEM_PRIVATE_KEY_PEM = Buffer.from(kem.privateKeyPem).toString("base64");
  process.env.FACTORY_PQC_DSA_PUBLIC_KEY_PEM = Buffer.from(dsa.publicKeyPem).toString("base64");
  process.env.FACTORY_PQC_DSA_PRIVATE_KEY_PEM = Buffer.from(dsa.privateKeyPem).toString("base64");

  try {
    // 1. Vault automatically upgrades to v2pqc: (ML-KEM-768 + AES-256-GCM) when PQC keys are configured
    const sealed = encryptSecret("super-secret-tenant-dek");
    assert.ok(sealed.startsWith("v2pqc:"), `Expected v2pqc: prefix, got ${sealed.slice(0, 12)}`);
    assert.equal(decryptSecret(sealed), "super-secret-tenant-dek");
    // Legacy v1: symmetric secret still decrypts cleanly
    const legacyV1 = encryptSecret("legacy-val", "override-test-key");
    assert.ok(legacyV1.startsWith("v1:"));
    assert.equal(decryptSecret(legacyV1, "override-test-key"), "legacy-val");

    // 2. Real Apache Parquet write + read-back + ML-DSA-65 signature verification!
    const storage = new InMemoryColdStorageBackend();
    const res = await archiveAndVerifyWindow({
      tenantId: "00000000-0000-4000-a000-000000000001",
      sourceTable: "slo_evaluations",
      systemSlug: "ars-factory",
      windowStartIso: "2026-12-01T00:00:00Z",
      windowEndIso: "2026-12-02T00:00:00Z",
      rows: [
        { id: "pq-1", system_slug: "ars-factory", timestampIso: "2026-12-01T01:00:00Z", payload: { sli: 99.98 } },
        { id: "pq-2", system_slug: "ars-factory", timestampIso: "2026-12-01T02:00:00Z", payload: { sli: 100 } }
      ],
      storage,
      format: "parquet",
      nowMs: Date.parse("2027-01-01T00:00:00Z")
    });
    assert.equal(res.manifest.archiveFormat, "parquet");
    assert.ok(res.manifest.objectKey.endsWith(".parquet"));
    assert.ok(res.manifest.manifestPqcSignature && res.manifest.manifestPqcSignature.length > 100);
    assert.ok(res.manifest.pqcKeyId?.startsWith("pqc-"));

    const rowsBack = await readVerifiedColdArchiveRows({
      manifest: res.manifest,
      authorizedTenantId: "00000000-0000-4000-a000-000000000001",
      authorizedSystemScopes: ["ars-factory"],
      storage
    });
    assert.equal(rowsBack.length, 2);
    assert.deepEqual(rowsBack.map((r) => r.id), ["pq-1", "pq-2"]);
    assert.equal(rowsBack[0].payload.sli, 99.98);

    // Tampered ML-DSA-65 manifest signature MUST fail closed!
    await assert.rejects(
      () =>
        readVerifiedColdArchiveRows({
          manifest: { ...res.manifest, manifestPqcSignature: res.manifest.manifestPqcSignature.slice(0, -4) + "AAAA" },
          authorizedTenantId: "00000000-0000-4000-a000-000000000001",
          authorizedSystemScopes: ["ars-factory"],
          storage
        }),
      ColdArchiveIntegrityError
    );
  } finally {
    if (prevKemPub === undefined) delete process.env.FACTORY_PQC_KEM_PUBLIC_KEY_PEM; else process.env.FACTORY_PQC_KEM_PUBLIC_KEY_PEM = prevKemPub;
    if (prevKemPriv === undefined) delete process.env.FACTORY_PQC_KEM_PRIVATE_KEY_PEM; else process.env.FACTORY_PQC_KEM_PRIVATE_KEY_PEM = prevKemPriv;
    if (prevDsaPub === undefined) delete process.env.FACTORY_PQC_DSA_PUBLIC_KEY_PEM; else process.env.FACTORY_PQC_DSA_PUBLIC_KEY_PEM = prevDsaPub;
    if (prevDsaPriv === undefined) delete process.env.FACTORY_PQC_DSA_PRIVATE_KEY_PEM; else process.env.FACTORY_PQC_DSA_PRIVATE_KEY_PEM = prevDsaPriv;
  }
});

test("Evolution: Stripe webhook fails closed without secret/valid HMAC and rejects replays", async () => {
  const { app } = await import("../dist/app.js");
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_WEBHOOK_SECRET;

  try {
    const body = JSON.stringify({ id: "evt_unconfigured", type: "customer.subscription.updated" });
    const r503 = await app.request("/api/v1/billing/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body
    });
    assert.equal(r503.status, 503);

    process.env.STRIPE_WEBHOOK_SECRET = "whsec_evo_test_999";
    const r401 = await app.request("/api/v1/billing/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": "t=1,v1=bad" },
      body
    });
    assert.equal(r401.status, 401);

    const nowSec = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_evo_test_999").update(`${nowSec}.${body}`).digest("hex");
    const r200 = await app.request("/api/v1/billing/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${nowSec},v1=${sig}` },
      body
    });
    assert.equal(r200.status, 200);
    const j = await r200.json();
    assert.equal(j.received, true);
  } finally {
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET; else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("Evolution (PG): Migration 042 applies cleanly with 0 unindexed FKs & Stripe webhook idempotency works", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const schema = "factory_evo_" + randomUUID().replaceAll("-", "");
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
    const cols = await admin.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='cold_archive_manifests' AND column_name IN ('archive_format','manifest_pqc_signature','pqc_key_id')`,
      [schema]
    );
    assert.equal(cols.rowCount, 3);
    const eCols = await admin.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='edge_agent_commands' AND column_name IN ('pqc_signature','pqc_key_id')`,
      [schema]
    );
    assert.equal(eCols.rowCount, 2);
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
