import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { runWithTenantScope } from "../db/tenant-context.js";
import { scrubText, scrubUnknown } from "./privacy-scrubber.js";
import { type MinimalRedisClient, sharedRedis } from "./redis-client.js";

export type IngestStreamSignal = "traces" | "logs" | "metrics" | "sentry" | "graph";

export interface StreamEnvelopeMessage {
  streamId: string;
  tenantId: string;
  signalType: IngestStreamSignal;
  eventId: string;
  payload: Record<string, unknown>;
  receivedAtIso: string;
}

export interface ConsumeStreamBatchResult {
  claimed: number;
  read: number;
  acked: number;
  deduplicated: number;
  retried: number;
  deadLettered: number;
}

export interface StreamDriver {
  isReady(): boolean;
  command(args: string[], timeoutMs?: number): Promise<unknown>;
}

const STREAM_MAX_LEN = 50_000;

export function getIngestStreamKey(signalType: IngestStreamSignal): string {
  return `obs:ingest:${signalType}`;
}

function parseFieldArray(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i + 1 < raw.length; i += 2) {
    out[String(raw[i])] = String(raw[i + 1]);
  }
  return out;
}

function parseEnvelope(streamId: string, fields: Record<string, string>, fallbackSignal: IngestStreamSignal): StreamEnvelopeMessage {
  let payload: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(fields.payload || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    payload = { rawUnparseable: true };
  }
  const sig = (fields.signal_type || fallbackSignal) as IngestStreamSignal;
  return {
    streamId,
    tenantId: fields.tenant_id || FOUNDER_TENANT_ID,
    signalType: ["traces", "logs", "metrics", "sentry", "graph"].includes(sig) ? sig : fallbackSignal,
    eventId: fields.event_id || streamId,
    payload,
    receivedAtIso: fields.received_at || new Date().toISOString()
  };
}

export function createRedisStreamDriver(client: MinimalRedisClient = sharedRedis): StreamDriver {
  return {
    isReady: () => client.isConfigured(),
    command: (args, timeoutMs = 2500) => client.command(args, timeoutMs)
  };
}

export async function ensureStreamGroup(
  streamKey: string,
  groupName: string,
  driver: StreamDriver = createRedisStreamDriver()
): Promise<boolean> {
  if (!driver.isReady()) return false;
  try {
    const reply = await driver.command(["XGROUP", "CREATE", streamKey, groupName, "0", "MKSTREAM"]);
    if (reply instanceof Error && !reply.message.includes("BUSYGROUP")) {
      return false;
    }
    return true;
  } catch (err) {
    if (err instanceof Error && err.message.includes("BUSYGROUP")) return true;
    return false;
  }
}

export async function publishIngestEvent(input: {
  signalType: IngestStreamSignal;
  tenantId: string;
  eventId: string;
  scrubbedPayload: Record<string, unknown>;
  streamKey?: string;
  maxLen?: number;
  driver?: StreamDriver;
}): Promise<{ queued: boolean; streamId: string | null }> {
  const driver = input.driver || createRedisStreamDriver();
  if (!driver.isReady()) {
    return { queued: false, streamId: null };
  }
  const streamKey = input.streamKey || getIngestStreamKey(input.signalType);
  const maxLen = Math.max(100, Math.min(200_000, input.maxLen ?? STREAM_MAX_LEN));
  try {
    const reply = await driver.command([
      "XADD",
      streamKey,
      "MAXLEN",
      "~",
      String(maxLen),
      "*",
      "tenant_id",
      input.tenantId,
      "signal_type",
      input.signalType,
      "event_id",
      input.eventId.slice(0, 128),
      "received_at",
      new Date().toISOString(),
      "payload",
      JSON.stringify(input.scrubbedPayload)
    ]);
    if (reply instanceof Error || typeof reply !== "string") {
      return { queued: false, streamId: null };
    }
    return { queued: true, streamId: reply };
  } catch {
    return { queued: false, streamId: null };
  }
}

async function getDeliveryCount(
  streamKey: string,
  groupName: string,
  streamId: string,
  driver: StreamDriver
): Promise<number> {
  try {
    const pending = await driver.command(["XPENDING", streamKey, groupName, streamId, streamId, "1"]);
    if (Array.isArray(pending) && Array.isArray(pending[0]) && pending[0].length >= 4) {
      const cnt = Number(pending[0][3]);
      return Number.isFinite(cnt) && cnt >= 1 ? cnt : 1;
    }
  } catch {
    // Fallback to 1 attempt if XPENDING isn't available
  }
  return 1;
}

export async function claimOrInsertDedupEvent(input: {
  tenantId: string;
  signalType: IngestStreamSignal;
  eventId: string;
  dbQuery?: (sql: string, params: unknown[]) => Promise<{ rowCount: number | null }>;
}): Promise<{ isDuplicate: boolean }> {
  const cleanId = input.eventId.trim().slice(0, 128);
  if (!cleanId) return { isDuplicate: false };
  const exec = input.dbQuery || (pool ? (sql: string, params: unknown[]) => pool!.query(sql, params) : null);
  if (!exec) return { isDuplicate: false };
  const res = await exec(
    `INSERT INTO ingest_dedup_events (tenant_id, signal_type, event_id)
     VALUES ($1::uuid, $2, $3)
     ON CONFLICT (tenant_id, signal_type, event_id) DO NOTHING`,
    [input.tenantId, input.signalType, cleanId]
  );
  return { isDuplicate: (res.rowCount ?? 0) === 0 };
}

export async function persistDlqEvent(input: {
  tenantId: string;
  signalType: IngestStreamSignal;
  streamKey: string;
  streamId: string;
  eventId: string;
  attempts: number;
  errorReason: string;
  payload: Record<string, unknown>;
  dbQuery?: (sql: string, params: unknown[]) => Promise<unknown>;
}): Promise<void> {
  const scrubbed = scrubUnknown(input.payload);
  const safeErr = scrubText(String(input.errorReason || "unknown_error")).slice(0, 400);
  const exec = input.dbQuery || (pool ? (sql: string, params: unknown[]) => pool!.query(sql, params) : null);
  if (!exec) return;
  await exec(
    `INSERT INTO ingest_dlq_events
       (tenant_id, signal_type, stream_key, stream_id, event_id, attempts, error_reason, scrubbed_payload)
     VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      input.tenantId,
      input.signalType,
      input.streamKey.slice(0, 120),
      input.streamId.slice(0, 64),
      input.eventId.slice(0, 128),
      Math.max(1, Math.floor(input.attempts)),
      safeErr,
      JSON.stringify(scrubbed.value)
    ]
  );
}

/**
 * Consumes a resilient batch from a Redis Stream consumer group (E06 / GAP-028):
 * 1. Reclaims orphaned pending entries via XAUTOCLAIM (recovers worker crashes between write and ACK).
 * 2. Reads fresh messages via XREADGROUP `>`.
 * 3. Deduplicates idempotently via `ingest_dedup_events` before invoking `handler`.
 * 4. Sends exhausted failures (`attempts >= maxRetries`) to `ingest_dlq_events` (scrubbed!) and ACKs them.
 */
export async function consumeIngestBatch(input: {
  signalType: IngestStreamSignal;
  groupName: string;
  consumerName: string;
  streamKey?: string;
  count?: number;
  claimIdleMs?: number;
  maxRetries?: number;
  driver?: StreamDriver;
  handler: (msg: StreamEnvelopeMessage) => Promise<void>;
  dedupFn?: (msg: StreamEnvelopeMessage) => Promise<{ isDuplicate: boolean }>;
  dlqFn?: (msg: StreamEnvelopeMessage, attempts: number, reason: string) => Promise<void>;
}): Promise<ConsumeStreamBatchResult> {
  const driver = input.driver || createRedisStreamDriver();
  const stats: ConsumeStreamBatchResult = {
    claimed: 0,
    read: 0,
    acked: 0,
    deduplicated: 0,
    retried: 0,
    deadLettered: 0
  };
  if (!driver.isReady()) return stats;

  const streamKey = input.streamKey || getIngestStreamKey(input.signalType);
  const count = Math.max(1, Math.min(200, input.count ?? 25));
  const claimIdleMs = Math.max(0, input.claimIdleMs ?? 30_000);
  const maxRetries = Math.max(1, Math.min(10, input.maxRetries ?? 3));

  const ready = await ensureStreamGroup(streamKey, input.groupName, driver);
  if (!ready) return stats;

  const entries: Array<{ streamId: string; fields: Record<string, string>; isReclaimed: boolean }> = [];

  // 1. Recover pending messages from crashed consumers using XAUTOCLAIM
  try {
    const claimed = await driver.command([
      "XAUTOCLAIM",
      streamKey,
      input.groupName,
      input.consumerName,
      String(claimIdleMs),
      "0-0",
      "COUNT",
      String(count)
    ]);
    if (Array.isArray(claimed) && Array.isArray(claimed[1])) {
      for (const row of claimed[1]) {
        if (!Array.isArray(row) || row.length < 2) continue;
        entries.push({
          streamId: String(row[0]),
          fields: parseFieldArray(row[1]),
          isReclaimed: true
        });
        stats.claimed++;
      }
    }
  } catch {
    // Continue reading new messages even if XAUTOCLAIM returned error
  }

  // 2. Read new messages using XREADGROUP `>`
  const remaining = Math.max(1, count - entries.length);
  if (entries.length < count) {
    try {
      const readReply = await driver.command([
        "XREADGROUP",
        "GROUP",
        input.groupName,
        input.consumerName,
        "COUNT",
        String(remaining),
        "STREAMS",
        streamKey,
        ">"
      ]);
      if (Array.isArray(readReply) && Array.isArray(readReply[0]) && Array.isArray(readReply[0][1])) {
        for (const row of readReply[0][1]) {
          if (!Array.isArray(row) || row.length < 2) continue;
          entries.push({
            streamId: String(row[0]),
            fields: parseFieldArray(row[1]),
            isReclaimed: false
          });
          stats.read++;
        }
      }
    } catch {
      // Leave stats intact
    }
  }

  for (const item of entries) {
    const env = parseEnvelope(item.streamId, item.fields, input.signalType);
    // Run dedup, handler, and DLQ strictly inside the message's own tenant RLS scope!
    await runWithTenantScope({ userId: null, tenantId: env.tenantId || FOUNDER_TENANT_ID, systemScopes: ["*"] }, async () => {
      try {
        const dedup = input.dedupFn
          ? await input.dedupFn(env)
          : await claimOrInsertDedupEvent({
              tenantId: env.tenantId,
              signalType: env.signalType,
              eventId: env.eventId
            });
        if (dedup.isDuplicate) {
          stats.deduplicated++;
          await driver.command(["XACK", streamKey, input.groupName, item.streamId]);
          stats.acked++;
          return;
        }

        await input.handler(env);
        await driver.command(["XACK", streamKey, input.groupName, item.streamId]);
        stats.acked++;
      } catch (err) {
        const reason = err instanceof Error ? err.message : "handler_error";
        const attempts = item.isReclaimed
          ? await getDeliveryCount(streamKey, input.groupName, item.streamId, driver)
          : 1;
        if (attempts >= maxRetries) {
          if (input.dlqFn) {
            await input.dlqFn(env, attempts, reason);
          } else {
            await persistDlqEvent({
              tenantId: env.tenantId,
              signalType: env.signalType,
              streamKey,
              streamId: env.streamId,
              eventId: env.eventId,
              attempts,
              errorReason: reason,
              payload: env.payload
            });
          }
          await driver.command(["XACK", streamKey, input.groupName, item.streamId]);
          stats.deadLettered++;
          stats.acked++;
        } else {
          stats.retried++;
        }
      }
    });
  }

  return stats;
}

export async function listTenantDlqEvents(tenantId = FOUNDER_TENANT_ID, limit = 50): Promise<Array<{
  id: number;
  signalType: string;
  streamKey: string;
  streamId: string;
  eventId: string;
  attempts: number;
  errorReason: string;
  scrubbedPayload: Record<string, unknown>;
  createdAt: string;
}>> {
  if (!pool) return [];
  const res = await pool.query<{
    id: string;
    signal_type: string;
    stream_key: string;
    stream_id: string;
    event_id: string;
    attempts: number;
    error_reason: string;
    scrubbed_payload: Record<string, unknown>;
    created_at: string;
  }>(
    `SELECT id::text, signal_type, stream_key, stream_id, event_id, attempts, error_reason, scrubbed_payload, created_at::text
     FROM ingest_dlq_events
     WHERE tenant_id = $1::uuid
     ORDER BY created_at DESC
     LIMIT $2`,
    [tenantId, Math.max(1, Math.min(200, limit))]
  );
  return res.rows.map((r) => ({
    id: Number(r.id),
    signalType: r.signal_type,
    streamKey: r.stream_key,
    streamId: r.stream_id,
    eventId: r.event_id,
    attempts: r.attempts,
    errorReason: r.error_reason,
    scrubbedPayload: r.scrubbed_payload || {},
    createdAt: new Date(r.created_at).toISOString()
  }));
}
