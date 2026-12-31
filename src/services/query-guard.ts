import { createHash } from "node:crypto";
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
