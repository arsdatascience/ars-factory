import pg from "pg";
import { config } from "../config.js";
import { logger } from "../logger.js";

export const pool = config.databasePoolUrl ? new pg.Pool({
  connectionString: config.databasePoolUrl,
  max: config.dbPoolMax,
  connectionTimeoutMillis: 2000,
  statement_timeout: 5000
}) : undefined;

pool?.on("error", (err) => logger.error({ err }, "Idle PostgreSQL connection failed"));

export class DatabaseUnavailable extends Error {}

export const FOUNDER_TENANT_ID = "00000000-0000-4000-a000-000000000001";

export interface ScopedTransactionContext {
  userId?: number | null;
  tenantId?: string | null;
  systemScopes: string[];
  enforceRls?: boolean;
}

/**
 * Runs a callback inside an explicit PostgreSQL transaction with transaction-local (`is_local = true`)
 * RLS session variables. Safe for PgBouncer transaction pooling (zero state leaks after COMMIT/ROLLBACK).
 */
export async function withScopedTransaction<T>(
  ctx: ScopedTransactionContext,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  if (!pool) throw new DatabaseUnavailable("DATABASE_URL is required");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const scopesCsv = ctx.systemScopes
      .map((s) => s.trim())
      .filter((s) => s === "*" || /^[a-z0-9-]{2,64}$/.test(s))
      .join(",");
    const enforce = (ctx.enforceRls ?? config.enforceRls) ? "on" : "off";
    const tenantId = ctx.tenantId === null
      ? "NONE"
      : (ctx.tenantId && /^[0-9a-f-]{36}$/i.test(ctx.tenantId.trim()) ? ctx.tenantId.trim() : FOUNDER_TENANT_ID);
    await client.query(
      `SELECT set_config('app.user_id', $1, true),
              set_config('app.system_scopes', $2, true),
              set_config('app.enforce_rls', $3, true),
              set_config('app.current_tenant_id', $4, true)`,
      [ctx.userId ? String(ctx.userId) : "", scopesCsv, enforce, tenantId]
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function query<Row extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  if (!pool) throw new DatabaseUnavailable("DATABASE_URL is required");
  try {
    return await pool.query<Row>(sql, params);
  } catch (err) {
    logger.error({ code: (err as { code?: string }).code }, "Factory database query failed");
    throw new DatabaseUnavailable("Factory database unavailable");
  }
}

export async function databaseReady() {
  if (!pool) return false;
  try {
    const { rows } = await pool.query<{ ready: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM factory_schema_migrations WHERE version = '001-jobs.sql')
        AND has_table_privilege(to_regclass('factory_jobs'), 'SELECT')
        AND has_table_privilege(to_regclass('factory_job_events'), 'SELECT')
        AND (NOT $1 OR (
          has_table_privilege(to_regclass('factory_jobs'), 'INSERT')
          AND has_table_privilege(to_regclass('factory_jobs'), 'UPDATE')
          AND has_table_privilege(to_regclass('factory_job_events'), 'INSERT')
        )) AS ready`,
      [config.demoMode]
    );
    return rows[0].ready === true;
  } catch {
    return false;
  }
}
