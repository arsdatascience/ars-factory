import { config } from "../config.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { scrubUnknown } from "./privacy-scrubber.js";
import { redisIncrementWithTtl } from "./redis-client.js";
import { claimOrInsertDedupEvent, publishIngestEvent, type StreamDriver } from "./redis-streams.js";

export type OtlpSignalType = "traces" | "logs" | "metrics";

export interface OtlpIngestResult {
  accepted: boolean;
  signalType: OtlpSignalType;
  tenantId: string;
  scopeOrgIdHeader: string;
  acceptedItems: number;
  scrubbedPiiCount: number;
  byteSize: number;
  forwarded: boolean;
  streamQueued: boolean;
  streamId: string | null;
  deduplicated: boolean;
  rateLimitRemaining: number;
}

const DEFAULT_OTLP_BATCHES_PER_MINUTE = 120;
const localOtlpRateFallback = new Map<string, { count: number; resetAt: number }>();

function countSignalItems(signalType: OtlpSignalType, payload: Record<string, unknown>): number {
  if (signalType === "traces") {
    const rs = Array.isArray(payload.resourceSpans) ? payload.resourceSpans : [];
    let count = 0;
    for (const r of rs) {
      const scopes = Array.isArray((r as Record<string, unknown>)?.scopeSpans) ? ((r as Record<string, unknown>).scopeSpans as unknown[]) : [];
      for (const s of scopes) {
        const spans = Array.isArray((s as Record<string, unknown>)?.spans) ? ((s as Record<string, unknown>).spans as unknown[]) : [];
        count += spans.length;
      }
    }
    return Math.max(count, rs.length);
  }
  if (signalType === "logs") {
    const rl = Array.isArray(payload.resourceLogs) ? payload.resourceLogs : [];
    let count = 0;
    for (const r of rl) {
      const scopes = Array.isArray((r as Record<string, unknown>)?.scopeLogs) ? ((r as Record<string, unknown>).scopeLogs as unknown[]) : [];
      for (const s of scopes) {
        const recs = Array.isArray((s as Record<string, unknown>)?.logRecords) ? ((s as Record<string, unknown>).logRecords as unknown[]) : [];
        count += recs.length;
      }
    }
    return Math.max(count, rl.length);
  }
  const rm = Array.isArray(payload.resourceMetrics) ? payload.resourceMetrics : [];
  let count = 0;
  for (const r of rm) {
    const scopes = Array.isArray((r as Record<string, unknown>)?.scopeMetrics) ? ((r as Record<string, unknown>).scopeMetrics as unknown[]) : [];
    for (const s of scopes) {
      const ms = Array.isArray((s as Record<string, unknown>)?.metrics) ? ((s as Record<string, unknown>).metrics as unknown[]) : [];
      count += ms.length;
    }
  }
  return Math.max(count, rm.length);
}

export async function checkOtlpTenantRateLimit(
  tenantId: string,
  limitPerMinute = DEFAULT_OTLP_BATCHES_PER_MINUTE
): Promise<{ allowed: boolean; count: number; remaining: number }> {
  const minuteBucket = Math.floor(Date.now() / 60_000);
  const key = `otlp:rate:${tenantId}:${minuteBucket}`;
  const redisCount = await redisIncrementWithTtl(key, 65);
  if (redisCount !== null) {
    return {
      allowed: redisCount <= limitPerMinute,
      count: redisCount,
      remaining: Math.max(0, limitPerMinute - redisCount)
    };
  }
  const now = Date.now();
  const prev = localOtlpRateFallback.get(tenantId);
  const next = (!prev || prev.resetAt <= now)
    ? { count: 1, resetAt: now + 60_000 }
    : { count: prev.count + 1, resetAt: prev.resetAt };
  localOtlpRateFallback.set(tenantId, next);
  return {
    allowed: next.count <= limitPerMinute,
    count: next.count,
    remaining: Math.max(0, limitPerMinute - next.count)
  };
}

/**
 * Ingests an OTLP JSON batch (`traces` | `logs` | `metrics`) with:
 * 1. Mandatory edge PII/secret scrubbing via `privacy-scrubber.ts` (`scrubUnknown`).
 * 2. Per-tenant anti-noisy-neighbor rate limit (`HTTP 429` + `Retry-After: 60`).
 * 3. Server-derived `X-Scope-OrgID: <tenant_uuid>` injection (NEVER trusts client-supplied tenant headers!).
 * 4. Metering record persisted in `otlp_ingest_batches` (`FORCE RLS`).
 */
export async function ingestOtlpSignalBatch(input: {
  tenantId: string;
  signalType: OtlpSignalType;
  rawPayload: unknown;
  eventId?: string;
  forwardToCollector?: boolean;
  fetchFn?: typeof fetch;
  streamDriver?: StreamDriver;
}): Promise<OtlpIngestResult> {
  const tenantId = input.tenantId || FOUNDER_TENANT_ID;
  const rate = await checkOtlpTenantRateLimit(tenantId);
  if (!rate.allowed) {
    throw Object.assign(new Error("Tenant OTLP ingestion quota exceeded (HTTP 429)"), { status: 429 });
  }

  const scrubbed = scrubUnknown(
    input.rawPayload && typeof input.rawPayload === "object" ? (input.rawPayload as Record<string, unknown>) : {}
  );
  const serialized = JSON.stringify(scrubbed.value);
  const byteSize = Buffer.byteLength(serialized, "utf8");
  const acceptedItems = countSignalItems(input.signalType, scrubbed.value);
  const scopeOrgIdHeader = tenantId;

  const explicitEventId = (input.eventId || "").trim().slice(0, 128);
  if (explicitEventId) {
    const dedup = await claimOrInsertDedupEvent({
      tenantId,
      signalType: input.signalType,
      eventId: explicitEventId
    });
    if (dedup.isDuplicate) {
      return {
        accepted: true,
        signalType: input.signalType,
        tenantId,
        scopeOrgIdHeader,
        acceptedItems: 0,
        scrubbedPiiCount: scrubbed.totalRedactions,
        byteSize,
        forwarded: false,
        streamQueued: false,
        streamId: null,
        deduplicated: true,
        rateLimitRemaining: rate.remaining
      };
    }
  }

  const streamRes = await publishIngestEvent({
    signalType: input.signalType,
    tenantId,
    eventId: explicitEventId || `${input.signalType}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
    scrubbedPayload: scrubbed.value,
    driver: input.streamDriver
  });

  let forwarded = false;
  if (input.forwardToCollector !== false && config.observability.otelTracesUrl) {
    const httpFetch = input.fetchFn || fetch;
    const baseOtel = config.observability.otelTracesUrl.replace(/\/v1\/traces\/?$/, "");
    const targetUrl = `${baseOtel}/v1/${input.signalType}`;
    try {
      const resp = await httpFetch(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Scope-OrgID": scopeOrgIdHeader
        },
        body: serialized,
        redirect: "error",
        signal: AbortSignal.timeout(2500)
      });
      forwarded = resp.ok;
    } catch {
      forwarded = false;
    }
  }

  if (pool) {
    await pool.query(
      `INSERT INTO otlp_ingest_batches
         (tenant_id, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded)
       VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
      [tenantId, input.signalType, acceptedItems, scrubbed.totalRedactions, byteSize, forwarded]
    );
  }

  return {
    accepted: true,
    signalType: input.signalType,
    tenantId,
    scopeOrgIdHeader,
    acceptedItems,
    scrubbedPiiCount: scrubbed.totalRedactions,
    byteSize,
    forwarded,
    streamQueued: streamRes.queued,
    streamId: streamRes.streamId,
    deduplicated: false,
    rateLimitRemaining: rate.remaining
  };
}

export async function getOtlpGatewaySummary(tenantId = FOUNDER_TENANT_ID): Promise<{
  tenantId: string;
  scopeOrgIdHeader: string;
  vectorBackend: "pgvector";
  coldStorageBackend: "cloudflare_r2";
  r2ObjectPrefix: string;
  r2Configured: boolean;
  pgvectorEnabled: boolean;
  totals: {
    batches: number;
    items: number;
    scrubbedPii: number;
    bytes: number;
    vectorSamples: number;
  };
}> {
  const r2Configured = Boolean(
    process.env.R2_ENDPOINT_URL &&
    process.env.R2_COLD_BUCKET &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY
  );
  if (!pool) {
    return {
      tenantId,
      scopeOrgIdHeader: tenantId,
      vectorBackend: "pgvector",
      coldStorageBackend: "cloudflare_r2",
      r2ObjectPrefix: `tenants/${tenantId}/cold-archive/`,
      r2Configured,
      pgvectorEnabled: false,
      totals: { batches: 0, items: 0, scrubbedPii: 0, bytes: 0, vectorSamples: 0 }
    };
  }

  const [extRes, batchRes, vecRes] = await Promise.all([
    pool.query<{ installed: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS installed`
    ),
    pool.query<{ batches: number; items: string; scrubbed: string; bytes: string }>(
      `SELECT COUNT(*)::int AS batches,
              COALESCE(SUM(accepted_items), 0)::text AS items,
              COALESCE(SUM(scrubbed_pii_count), 0)::text AS scrubbed,
              COALESCE(SUM(byte_size), 0)::text AS bytes
       FROM otlp_ingest_batches
       WHERE tenant_id = $1::uuid`,
      [tenantId]
    ),
    pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM rag_vector_samples WHERE tenant_id = $1::uuid`,
      [tenantId]
    )
  ]);

  const b = batchRes.rows[0] || { batches: 0, items: "0", scrubbed: "0", bytes: "0" };
  return {
    tenantId,
    scopeOrgIdHeader: tenantId,
    vectorBackend: "pgvector",
    coldStorageBackend: "cloudflare_r2",
    r2ObjectPrefix: `tenants/${tenantId}/cold-archive/`,
    r2Configured,
    pgvectorEnabled: Boolean(extRes.rows[0]?.installed),
    totals: {
      batches: Number(b.batches || 0),
      items: Number(b.items || 0),
      scrubbedPii: Number(b.scrubbed || 0),
      bytes: Number(b.bytes || 0),
      vectorSamples: Number(vecRes.rows[0]?.c || 0)
    }
  };
}
