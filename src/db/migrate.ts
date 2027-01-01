import { readFile } from "node:fs/promises";
import pg from "pg";
import { config } from "../config.js";

const migUrl = config.migrationDatabaseUrl || config.databaseUrl;
if (!migUrl) throw new Error("DATABASE_URL or MIGRATION_DATABASE_URL is required to migrate");

const allowedHosts = process.env.FACTORY_MIGRATION_HOSTS?.split(",").map((host) => host.trim());
if (allowedHosts && !allowedHosts.includes(new URL(migUrl).hostname)) {
  throw new Error("MIGRATION_DATABASE_URL host is outside FACTORY_MIGRATION_HOSTS");
}

const pool = new pg.Pool({ connectionString: migUrl, max: 2, connectionTimeoutMillis: 4000 });

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [47320611]);
    await client.query(`CREATE TABLE IF NOT EXISTS factory_schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    for (const version of [
      "001-jobs.sql",
      "schema.sql",
      "002-ops-audit.sql",
      "003-persistence-suite.sql",
      "004-cpu-guard.sql",
      "005-network-guard.sql",
      "006-team-tasks.sql",
      "007-user-activity-logs.sql",
      "008-users-rbac.sql",
      "009-cve-tracker.sql",
      "010-p0-slo-incidents-ebpf.sql",
      "011-p1-aiops-dora-cnapp.sql",
      "012-p2-synthetics-servicemap.sql",
      "013-stack-release-guardian.sql",
      "014-git-team-sync.sql",
      "015-git-repos-eveo-11.sql",
      "016-system-slug-remap.sql",
      "017-remove-false-slo-data.sql",
      "018-consolidate-slos-and-dependencies.sql",
      "019-anomaly-autotriage.sql",
      "020-omnichannel-finops.sql",
      "021-fase-b-selfhealing-rum-status.sql",
      "022-finops-llm-and-webhooks.sql",
      "023-gold-standard-foundation.sql",
      "024-releases-sourcemaps-rum-errors.sql",
      "025-bubbleup-and-evidence-dag.sql",
      "026-llm-budget-ledger-and-genai-drift.sql",
      "027-cold-archive-manifests.sql",
      "028-complete-rls-coverage.sql",
      "029-saas-tenants-and-memberships.sql",
      "030-composite-tenant-fks-and-rls.sql",
      "031-dynamic-tenant-catalog.sql",
      "032-b2b-contracts-signup-mfa-apikeys.sql",
      "033-systems-criticality-column.sql",
      "034-complete-tenant-rls-coverage.sql",
      "035-edge-agents-and-commands.sql",
      "036-rls-auth-bootstrap-functions.sql",
      "037-pgvector-and-otlp-gateway.sql",
      "038-ingest-streams-dedup-dlq.sql",
      "039-pgvector-diskann-and-models.sql",
      "040-native-property-graph-and-outbox.sql",
      "041-saas-plans-metering-billing.sql",
      "042-pqc-signatures-and-parquet-manifests.sql",
      "043-fleet-maturity-archgate.sql"
    ]) {
      const existing = await client.query("SELECT 1 FROM factory_schema_migrations WHERE version = $1", [version]);
      if (existing.rowCount) continue;
      await client.query(await readFile(new URL(version, import.meta.url), "utf8"));
      await client.query("INSERT INTO factory_schema_migrations (version) VALUES ($1)", [version]);
    }
    await client.query("COMMIT");
    console.log("Factory database migrations applied");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
