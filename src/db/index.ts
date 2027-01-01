import pg from "pg";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { getTenantScope, type RequestDbScope } from "./tenant-context.js";

export const FOUNDER_TENANT_ID = "00000000-0000-4000-a000-000000000001";

export const rawPool = config.databasePoolUrl ? new pg.Pool({
  connectionString: config.databasePoolUrl,
  max: config.dbPoolMax,
  connectionTimeoutMillis: 2000,
  statement_timeout: 5000
}) : undefined;

rawPool?.on("error", (err) => logger.error({ err }, "Idle PostgreSQL connection failed"));

export class DatabaseUnavailable extends Error {}

export interface ScopedTransactionContext {
  userId?: number | null;
  tenantId?: string | null;
  systemScopes: string[];
  enforceRls?: boolean;
}

/**
 * Sets transaction-local (`is_local = true`) PostgreSQL RLS session variables on an open transaction client.
 * Safe for PgBouncer transaction pooling (zero state leaks after COMMIT/ROLLBACK).
 */
export async function applyTenantScopeOnClient(
  client: pg.PoolClient,
  overrideScope?: Partial<RequestDbScope>
): Promise<void> {
  const active = overrideScope ?? getTenantScope();
  const enforceFlag = overrideScope?.enforceRls ?? active?.enforceRls ?? config.enforceRls;
  const enforce = enforceFlag ? "on" : "off";

  if (!active && enforceFlag) {
    // Fail-closed: if RLS is enforced and code forgot to enter `runWithTenantScope`, grant ZERO access.
    await client.query(
      `SELECT set_config('app.user_id', '', true),
              set_config('app.system_scopes', '', true),
              set_config('app.enforce_rls', 'on', true),
              set_config('app.current_tenant_id', 'NONE', true)`
    );
    return;
  }

  const scopesArr = active?.systemScopes ?? ["*"];
  const scopesCsv = scopesArr
    .map((s) => s.trim())
    .filter((s) => s === "*" || /^[a-z0-9-]{2,64}$/.test(s))
    .join(",");
  const tenantId = active?.tenantId === null
    ? "NONE"
    : (active?.tenantId && /^[0-9a-f-]{36}$/i.test(active.tenantId.trim()) ? active.tenantId.trim() : FOUNDER_TENANT_ID);

  await client.query(
    `SELECT set_config('app.user_id', $1, true),
            set_config('app.system_scopes', $2, true),
            set_config('app.enforce_rls', $3, true),
            set_config('app.current_tenant_id', $4, true)`,
    [active?.userId ? String(active.userId) : "", scopesCsv, enforce, tenantId]
  );
}

/**
 * Wraps `rawPool.query()` so that whenever `FACTORY_ENFORCE_RLS=true` (or `config.enforceRls === true`),
 * every single query across the codebase runs inside an explicit transaction with transaction-local
 * `AsyncLocalStorage` tenant & system scope variables (fail-closed if no scope is active).
 */
async function scopedPoolQuery<R extends pg.QueryResultRow = any>(
  sqlOrConfig: string | pg.QueryConfig,
  params?: unknown[]
): Promise<pg.QueryResult<R>> {
  if (!rawPool) throw new DatabaseUnavailable("DATABASE_URL is required");
  if (!config.enforceRls) {
    return params !== undefined
      ? rawPool.query<R>(sqlOrConfig as string, params)
      : rawPool.query<R>(sqlOrConfig as string);
  }
  const client = await rawPool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client);
    const res = params !== undefined
      ? await client.query<R>(sqlOrConfig as string, params)
      : await client.query<R>(sqlOrConfig as string);
    await client.query("COMMIT");
    return res;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export const pool: pg.Pool | undefined = rawPool
  ? new Proxy(rawPool, {
      get(target, prop, receiver) {
        if (prop === "query") {
          return scopedPoolQuery;
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      }
    })
  : undefined;

/**
 * Runs a callback inside an explicit PostgreSQL transaction with transaction-local (`is_local = true`)
 * RLS session variables. Safe for PgBouncer transaction pooling (zero state leaks after COMMIT/ROLLBACK).
 */
export async function withScopedTransaction<T>(
  ctx: ScopedTransactionContext,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  if (!rawPool) throw new DatabaseUnavailable("DATABASE_URL is required");
  const client = await rawPool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client, {
      userId: ctx.userId ?? null,
      tenantId: ctx.tenantId === undefined ? FOUNDER_TENANT_ID : ctx.tenantId,
      systemScopes: ctx.systemScopes,
      enforceRls: ctx.enforceRls ?? config.enforceRls
    });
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
  if (!rawPool) throw new DatabaseUnavailable("DATABASE_URL is required");
  try {
    return await scopedPoolQuery<Row>(sql, params);
  } catch (err) {
    logger.error({ code: (err as { code?: string }).code }, "Factory database query failed");
    throw new DatabaseUnavailable("Factory database unavailable");
  }
}

export async function databaseReady() {
  if (!rawPool) return false;
  try {
    const { rows } = await rawPool.query<{ ready: boolean }>(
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
