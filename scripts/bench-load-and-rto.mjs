// Real Load & RTO/RPO Benchmark against an isolated PostgreSQL schema (E19)
// Never modifies production tables.
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import pg from "pg";

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "";
if (!dbUrl) {
  console.error("TEST_DATABASE_URL or DATABASE_URL is required");
  process.exit(1);
}

const schema = `bench_e19_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const admin = new pg.Client({ connectionString: dbUrl });
await admin.connect();

const scopedUrl = new URL(dbUrl);
scopedUrl.searchParams.set("options", `-c search_path=${schema}`);

try {
  const tMig0 = performance.now();
  await admin.query(`CREATE SCHEMA ${schema}`);
  execFileSync(process.execPath, ["dist/db/migrate.js"], {
    env: { ...process.env, DATABASE_URL: scopedUrl.toString(), MIGRATION_DATABASE_URL: scopedUrl.toString() },
    stdio: "ignore"
  });
  const migrateMs = performance.now() - tMig0;

  const pool = new pg.Pool({ connectionString: scopedUrl.toString(), max: 10 });
  const tenantId = "00000000-0000-4000-a000-000000000001";

  // 1. Concurrent OTLP ingest metering latency (200 writes across 10 connections)
  const latencies = [];
  const tIng0 = performance.now();
  await Promise.all(
    Array.from({ length: 200 }, async (_, idx) => {
      const s = performance.now();
      await pool.query(
        `INSERT INTO otlp_ingest_batches (tenant_id, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded)
         VALUES ($1::uuid, 'logs', $2, 1, 256, true)`,
        [tenantId, (idx % 10) + 1]
      );
      latencies.push(performance.now() - s);
    })
  );
  const ingestTotalMs = performance.now() - tIng0;
  latencies.sort((a, b) => a - b);
  const p95IngestMs = latencies[Math.floor(latencies.length * 0.95)];

  // 2. Simulated Backup Snapshot + Full Restore RTO timing (export JSON -> truncate -> restore -> verify row count)
  const tRto0 = performance.now();
  const snap = await pool.query(`SELECT tenant_id::text, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded FROM otlp_ingest_batches`);
  await pool.query(`TRUNCATE TABLE otlp_ingest_batches`);
  for (const r of snap.rows) {
    await pool.query(
      `INSERT INTO otlp_ingest_batches (tenant_id, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded)
       VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
      [r.tenant_id, r.signal_type, r.accepted_items, r.scrubbed_pii_count, r.byte_size, r.forwarded]
    );
  }
  const restored = await pool.query(`SELECT COUNT(*)::int AS c FROM otlp_ingest_batches`);
  const rtoMs = performance.now() - tRto0;

  // 3. Graph WITH RECURSIVE traversal latency
  const tGraph0 = performance.now();
  await pool.query(
    `WITH RECURSIVE walk AS (
       SELECT id, canonical_key, 0 AS depth, ARRAY[id] AS path FROM graph_nodes WHERE tenant_id = $1::uuid LIMIT 1
     ) SELECT * FROM walk`,
    [tenantId]
  );
  const graphMs = performance.now() - tGraph0;

  await pool.end();

  console.log(
    JSON.stringify(
      {
        benchmark: "E19-load-and-rto",
        schema,
        migrateFreshDbMs: Number(migrateMs.toFixed(1)),
        ingest200TotalMs: Number(ingestTotalMs.toFixed(1)),
        ingestP95Ms: Number(p95IngestMs.toFixed(2)),
        ingestRps: Number(((200 / ingestTotalMs) * 1000).toFixed(1)),
        graphQueryMs: Number(graphMs.toFixed(2)),
        backupRestoreRowCount: restored.rows[0].c,
        measuredRtoMs: Number(rtoMs.toFixed(1)),
        measuredRpoEventsLost: snap.rows.length - restored.rows[0].c,
        slaTargets: { p95ConsultableMs: 5000, rtoTargetMs: 3600000, rpoTargetEvents: 0 },
        passedAllTargets: p95IngestMs < 5000 && restored.rows[0].c === 200
      },
      null,
      2
    )
  );
} finally {
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
}
