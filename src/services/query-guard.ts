import { createHash } from "node:crypto";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";

export const ALLOWED_QUERY_METRICS = new Set([
  "probe_success",
  "probe_duration_seconds",
  "probe_http_status_code",
  "sli_current_percent",
  "burn_rate_1h",
  "rum_error_occurrences",
  "ebpf_events_total",
  "llm_ttft_p95_ms",
  "llm_eval_score"
]);

export const ALLOWED_QUERY_DIMENSIONS = new Set([
  "system_slug",
  "environment",
  "instance",
  "route_path",
  "status_code",
  "error_fingerprint",
  "commit_sha",
  "container_name",
  "priority",
  "llm_model"
]);

export interface TelemetryQueryPlanInput {
  systemSlug: string;
  environment?: "production" | "staging";
  metric: string;
  dimensions: string[];
  windowStartIso: string;
  windowEndIso: string;
  maxRows?: number;
  maxBytes?: number;
  timeoutMs?: number;
}

export interface CompiledTelemetryQueryPlan {
  systemSlug: string;
  environment: "production" | "staging";
  metric: string;
  dimensions: string[];
  windowStartIso: string;
  windowEndIso: string;
  maxRows: number;
  maxBytes: number;
  timeoutMs: number;
  planHash: string;
}

/**
 * Deterministically normalizes JS/DB values (`BigInt`, `Date`, non-finite floats, unsorted object keys)
 * into a canonical JSON string so identical logical payloads always produce the exact same SHA-256 hash (GAP-015).
 */
export function canonicalSerialize(value: unknown): string {
  const normalize = (v: unknown): unknown => {
    if (v === null || v === undefined) return null;
    if (typeof v === "bigint") return v.toString();
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "boolean" || typeof v === "string") return v;
    if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toISOString() : null;
    if (Array.isArray(v)) return v.map((item) => normalize(item));
    if (typeof v === "object") {
      const entries = Object.entries(v as Record<string, unknown>)
        .filter(([, val]) => val !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      const sorted: Record<string, unknown> = {};
      for (const [k, val] of entries) {
        sorted[k] = normalize(val);
      }
      return sorted;
    }
    return String(v);
  };
  return JSON.stringify(normalize(value));
}

export function hashPayload(value: unknown): string {
  return createHash("sha256").update(canonicalSerialize(value), "utf8").digest("hex");
}

/**
 * Compiles and validates a typed telemetry query plan (E07 / GAP-012 / GAP-015).
 * Invalid metrics, unauthorized dimensions, inverted windows, or excessive limits are rejected before reaching any DB.
 */
export function compileTelemetryQueryPlan(input: TelemetryQueryPlanInput): CompiledTelemetryQueryPlan {
  if (!input.systemSlug || !/^[a-z0-9-]{2,64}$/.test(input.systemSlug.trim())) {
    throw new Error("QueryPlan rejected: valid systemSlug is required");
  }
  const systemSlug = normalizeCanonicalSystemSlug(input.systemSlug);
  const environment: "production" | "staging" = input.environment === "staging" ? "staging" : "production";

  if (!ALLOWED_QUERY_METRICS.has(input.metric)) {
    throw new Error(`QueryPlan rejected: metric '${input.metric}' is not in allowlist`);
  }

  const dims = Array.from(new Set(input.dimensions.map((d) => d.trim()).filter(Boolean)));
  if (dims.length > 6) {
    throw new Error("QueryPlan rejected: maximum 6 dimensions per query");
  }
  for (const dim of dims) {
    if (!ALLOWED_QUERY_DIMENSIONS.has(dim)) {
      throw new Error(`QueryPlan rejected: dimension '${dim}' is not in allowlist`);
    }
  }

  const startMs = Date.parse(input.windowStartIso);
  const endMs = Date.parse(input.windowEndIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new Error("QueryPlan rejected: UTC window [windowStartIso, windowEndIso) must have valid start < end");
  }
  const maxWindowMs = 90 * 24 * 3600 * 1000;
  if (endMs - startMs > maxWindowMs) {
    throw new Error("QueryPlan rejected: window exceeds 90-day maximum");
  }

  const maxRows = Math.max(1, Math.min(500, Math.floor(input.maxRows ?? 100)));
  const maxBytes = Math.max(1024, Math.min(512 * 1024, Math.floor(input.maxBytes ?? 128 * 1024)));
  const timeoutMs = Math.max(250, Math.min(10_000, Math.floor(input.timeoutMs ?? 5000)));

  const normalizedStart = new Date(startMs).toISOString();
  const normalizedEnd = new Date(endMs).toISOString();

  const planBase = {
    systemSlug,
    environment,
    metric: input.metric,
    dimensions: [...dims].sort(),
    windowStartIso: normalizedStart,
    windowEndIso: normalizedEnd,
    maxRows,
    maxBytes,
    timeoutMs
  };

  return {
    ...planBase,
    planHash: hashPayload(planBase)
  };
}

export interface GuardedQueryExecutionResult {
  planHash: string;
  sourceTable: string;
  rowCount: number;
  rows: Array<Record<string, unknown>>;
  outputHash: string;
}

/**
 * Executes a validated `CompiledTelemetryQueryPlan` safely against PostgreSQL/TimescaleDB (E07 / GAP-012):
 * Enforces `SET LOCAL statement_timeout`, `BEGIN READ ONLY`, UTC `[start, end)` bounds, `tenant_id` scoping, and canonical output hash.
 */
export async function executeGuardedTelemetryQuery(
  plan: CompiledTelemetryQueryPlan,
  tenantId = FOUNDER_TENANT_ID
): Promise<GuardedQueryExecutionResult> {
  if (!pool) {
    return { planHash: plan.planHash, sourceTable: "unavailable", rowCount: 0, rows: [], outputHash: hashPayload([]) };
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query(`SELECT set_config('statement_timeout', $1, true)`, [String(plan.timeoutMs)]);

    let sourceTable = "slo_evaluations";
    let rows: Array<Record<string, unknown>> = [];

    if (plan.metric === "sli_current_percent" || plan.metric === "burn_rate_1h") {
      sourceTable = "slo_evaluations";
      const res = await client.query(
        `SELECT e.evaluated_at, s.system_slug, e.sli_current_percent, e.burn_rate_1h
         FROM slo_evaluations e
         JOIN service_slos s ON s.id = e.slo_id
         WHERE e.tenant_id = $1::uuid AND s.system_slug = $2
           AND e.evaluated_at >= $3::timestamptz AND e.evaluated_at < $4::timestamptz
         ORDER BY e.evaluated_at DESC
         LIMIT $5`,
        [tenantId, plan.systemSlug, plan.windowStartIso, plan.windowEndIso, plan.maxRows]
      );
      rows = res.rows;
    } else if (plan.metric === "rum_error_occurrences") {
      sourceTable = "rum_error_events";
      const res = await client.query(
        `SELECT recorded_at, system_slug, environment, error_fingerprint, route_path, occurrences
         FROM rum_error_events
         WHERE tenant_id = $1::uuid AND system_slug = $2 AND environment = $3
           AND recorded_at >= $4::timestamptz AND recorded_at < $5::timestamptz
         ORDER BY recorded_at DESC
         LIMIT $6`,
        [tenantId, plan.systemSlug, plan.environment, plan.windowStartIso, plan.windowEndIso, plan.maxRows]
      );
      rows = res.rows;
    } else {
      sourceTable = "genai_drift_evaluations";
      const res = await client.query(
        `SELECT evaluated_at, system_slug, environment, embedding_model AS llm_model, p95_ttft_ms, avg_eval_score, cosine_drift_score, classification
         FROM genai_drift_evaluations
         WHERE tenant_id = $1::uuid AND system_slug = $2 AND environment = $3
           AND evaluated_at >= $4::timestamptz AND evaluated_at < $5::timestamptz
         ORDER BY evaluated_at DESC
         LIMIT $6`,
        [tenantId, plan.systemSlug, plan.environment, plan.windowStartIso, plan.windowEndIso, plan.maxRows]
      );
      rows = res.rows;
    }

    await client.query("COMMIT");
    return {
      planHash: plan.planHash,
      sourceTable,
      rowCount: rows.length,
      rows,
      outputHash: hashPayload(rows)
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

const FORBIDDEN_SQL_RE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|CALL|DO|EXECUTE|SET\s+ROLE|PG_SLEEP|PG_READ_FILE|PG_LS_DIR|DBLINK)\b/i;

/**
 * Validates that a candidate SQL string is strictly a single read-only SELECT statement
 * without comments, stacked statements, DDL/DML, or dangerous server functions (GAP-012).
 */
export function assertSafeReadOnlySql(rawSql: string, requiredSystemSlug: string): string {
  const trimmed = rawSql.trim();
  if (!trimmed) throw new Error("SQLGuard rejected: empty query");
  if (trimmed.includes(";") || trimmed.includes("--") || trimmed.includes("/*")) {
    throw new Error("SQLGuard rejected: comments and multiple statements are forbidden");
  }
  if (!/^SELECT\b/i.test(trimmed)) {
    throw new Error("SQLGuard rejected: only SELECT queries are allowed");
  }
  if (FORBIDDEN_SQL_RE.test(trimmed)) {
    throw new Error("SQLGuard rejected: forbidden DDL/DML/system keyword detected");
  }
  if (!trimmed.includes(requiredSystemSlug) && !/\$1\b/.test(trimmed)) {
    throw new Error("SQLGuard rejected: query must bind system_slug parameter ($1)");
  }
  return trimmed;
}
