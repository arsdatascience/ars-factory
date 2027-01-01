import { createHash } from "node:crypto";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { checkOtlpTenantRateLimit } from "./otlp-gateway.js";
import { scrubUnknown } from "./privacy-scrubber.js";
import { claimOrInsertDedupEvent, publishIngestEvent, type StreamDriver } from "./redis-streams.js";

export interface SentryEnvelopeItem {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
}

export interface SentryIngestResult {
  accepted: boolean;
  projectId: string;
  tenantId: string;
  eventId: string;
  acceptedItems: number;
  scrubbedPiiCount: number;
  deduplicated: boolean;
  streamQueued: boolean;
  streamId: string | null;
}

/**
 * Parses a Sentry Envelope (`header\nitemHeader\nitemPayload\n...`) OR a plain JSON Sentry event safely.
 */
export function parseSentryEnvelopeText(rawText: string): {
  envelopeHeader: Record<string, unknown>;
  items: SentryEnvelopeItem[];
} {
  const lines = rawText.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("Empty Sentry envelope");
  }
  const first = JSON.parse(lines[0]) as Record<string, unknown>;
  if (!first || typeof first !== "object" || Array.isArray(first)) {
    throw new Error("Invalid Sentry envelope header");
  }
  // Single JSON event fallback
  if (lines.length === 1) {
    return {
      envelopeHeader: { event_id: first.event_id || "" },
      items: [{ header: { type: "event" }, payload: first }]
    };
  }
  const items: SentryEnvelopeItem[] = [];
  for (let i = 1; i + 1 < lines.length; i += 2) {
    const hdr = JSON.parse(lines[i]) as Record<string, unknown>;
    const pld = JSON.parse(lines[i + 1]) as Record<string, unknown>;
    if (hdr && typeof hdr === "object" && pld && typeof pld === "object") {
      items.push({ header: hdr, payload: pld });
    }
  }
  if (items.length === 0) {
    items.push({ header: { type: "event" }, payload: first });
  }
  return { envelopeHeader: first, items };
}

export async function ingestSentryEnvelope(input: {
  tenantId: string;
  projectId: string;
  rawText: string;
  streamDriver?: StreamDriver;
}): Promise<SentryIngestResult> {
  const tenantId = input.tenantId || FOUNDER_TENANT_ID;
  const projectId = String(input.projectId || "").trim().slice(0, 64);
  if (!/^[a-z0-9._-]{1,64}$/i.test(projectId)) {
    throw new Error("Invalid Sentry projectId");
  }

  const rate = await checkOtlpTenantRateLimit(tenantId);
  if (!rate.allowed) {
    throw Object.assign(new Error("Tenant ingestion quota exceeded (HTTP 429)"), { status: 429 });
  }

  const parsed = parseSentryEnvelopeText(input.rawText);
  const scrubbed = scrubUnknown({
    projectId,
    envelopeHeader: parsed.envelopeHeader,
    items: parsed.items
  });

  const rawEventId = String(
    parsed.envelopeHeader.event_id ||
      parsed.items[0]?.payload?.event_id ||
      createHash("sha256").update(JSON.stringify(scrubbed.value)).digest("hex").slice(0, 32)
  );
  const eventId = rawEventId.replace(/[^a-zA-Z0-9._:-]/g, "").slice(0, 128);

  const dedup = await claimOrInsertDedupEvent({
    tenantId,
    signalType: "sentry",
    eventId
  });
  if (dedup.isDuplicate) {
    return {
      accepted: true,
      projectId,
      tenantId,
      eventId,
      acceptedItems: 0,
      scrubbedPiiCount: scrubbed.totalRedactions,
      deduplicated: true,
      streamQueued: false,
      streamId: null
    };
  }

  const queued = await publishIngestEvent({
    signalType: "sentry",
    tenantId,
    eventId,
    scrubbedPayload: scrubbed.value,
    driver: input.streamDriver
  });

  if (pool) {
    const byteSize = Buffer.byteLength(JSON.stringify(scrubbed.value), "utf8");
    await pool.query(
      `INSERT INTO otlp_ingest_batches
         (tenant_id, signal_type, accepted_items, scrubbed_pii_count, byte_size, forwarded)
       VALUES ($1::uuid, 'logs', $2, $3, $4, $5)`,
      [tenantId, parsed.items.length, scrubbed.totalRedactions, byteSize, queued.queued]
    );
  }

  return {
    accepted: true,
    projectId,
    tenantId,
    eventId,
    acceptedItems: parsed.items.length,
    scrubbedPiiCount: scrubbed.totalRedactions,
    deduplicated: false,
    streamQueued: queued.queued,
    streamId: queued.streamId
  };
}
