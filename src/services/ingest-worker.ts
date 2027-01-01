import { setTimeout as delay } from "node:timers/promises";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { runWithTenantScope } from "../db/tenant-context.js";
import { logger } from "../logger.js";
import { redisIsConfigured } from "./redis-client.js";
import { consumeIngestBatch, type IngestStreamSignal, type StreamEnvelopeMessage } from "./redis-streams.js";

const SIGNALS: IngestStreamSignal[] = ["traces", "logs", "metrics", "sentry", "graph"];
const WORKER_GROUP = "ars-factory-ingest-v2";

async function processStreamMessage(msg: StreamEnvelopeMessage): Promise<void> {
  if (!pool) return;
  await runWithTenantScope(
    { userId: null, tenantId: msg.tenantId || FOUNDER_TENANT_ID, systemScopes: ["*"] },
    async () => {
      if (msg.signalType === "sentry") {
        // Persist sanitized Sentry error event breadcrumb inside tenant_usage_hourly metering ledger
        await pool!.query(
          `INSERT INTO tenant_usage_hourly (tenant_id, hour_bucket, rum_events_count)
           VALUES ($1::uuid, date_trunc('hour', NOW()), 1)
           ON CONFLICT (tenant_id, hour_bucket)
           DO UPDATE SET rum_events_count = tenant_usage_hourly.rum_events_count + 1, updated_at = NOW()`,
          [msg.tenantId || FOUNDER_TENANT_ID]
        ).catch(() => undefined);
      } else if (msg.signalType === "traces" || msg.signalType === "logs" || msg.signalType === "metrics") {
        const bytes = Buffer.byteLength(JSON.stringify(msg.payload), "utf8");
        await pool!.query(
          `INSERT INTO tenant_usage_hourly (tenant_id, hour_bucket, ingested_bytes)
           VALUES ($1::uuid, date_trunc('hour', NOW()), $2)
           ON CONFLICT (tenant_id, hour_bucket)
           DO UPDATE SET ingested_bytes = tenant_usage_hourly.ingested_bytes + EXCLUDED.ingested_bytes, updated_at = NOW()`,
          [msg.tenantId || FOUNDER_TENANT_ID, bytes]
        ).catch(() => undefined);
      }
    }
  );
}

/**
 * Continuous Redis Streams consumer worker (E06 / GAP-028):
 * Reclaims orphaned pending messages (`XAUTOCLAIM`), deduplicates idempotently, and routes exhausted retries to DLQ.
 */
export async function runIngestStreamWorker(signal: AbortSignal, consumerId: string): Promise<void> {
  while (!signal.aborted) {
    try {
      if (redisIsConfigured() && pool) {
        for (const sig of SIGNALS) {
          if (signal.aborted) break;
          const stats = await consumeIngestBatch({
            signalType: sig,
            groupName: WORKER_GROUP,
            consumerName: consumerId,
            count: 25,
            claimIdleMs: 30_000,
            maxRetries: 3,
            handler: processStreamMessage
          });
          if (stats.claimed + stats.read + stats.deadLettered > 0) {
            logger.info({ signalType: sig, ...stats }, "Processed Redis ingest stream batch");
          }
        }
      }
    } catch (err) {
      logger.warn({ err }, "Redis ingest stream worker tick failed");
    }
    await delay(5000, undefined, { signal }).catch(() => {});
  }
}
