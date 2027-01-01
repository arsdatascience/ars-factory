import { createHash, createHmac } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { parquetReadObjects } from "hyparquet";
import { parquetWriteBuffer } from "hyparquet-writer";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";
import { getRuntimePqcKeys, pqcSignMlDsa65, pqcVerifyMlDsa65 } from "./pqc-crypto.js";
import { canonicalSerialize } from "./query-guard.js";

export type ArchivableTable =
  | "slo_evaluations"
  | "synthetic_runs"
  | "rum_telemetry_events"
  | "user_activity_events"
  | "rum_error_events";

export interface ArchiveRecordRow {
  id: string | number;
  system_slug: string;
  timestampIso: string;
  payload: Record<string, unknown>;
}

export interface ColdArchiveManifest {
  manifestKey: string;
  tenantId?: string;
  sourceTable: ArchivableTable;
  systemSlug: string;
  windowStartIso: string;
  windowEndIso: string;
  rowCount: number;
  idListSha256: string;
  rawByteSize: number;
  gzipByteSize: number;
  payloadSha256: string;
  storageBackend: "r2_s3" | "memory_verified";
  archiveFormat?: "ndjson_gz" | "parquet";
  manifestPqcSignature?: string;
  pqcKeyId?: string;
  objectKey: string;
  status: "staged" | "verified" | "purged" | "corrupted";
}

export interface ColdStorageBackend {
  readonly kind: "r2_s3" | "memory_verified";
  putObject(objectKey: string, gzipBytes: Buffer, expectedSha256Hex: string): Promise<void>;
  getObject(objectKey: string): Promise<Buffer | null>;
}

export class ColdArchiveIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ColdArchiveIntegrityError";
  }
}

export class ColdArchiveAccessDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ColdArchiveAccessDeniedError";
  }
}

/**
 * Deterministic in-memory storage backend supporting controlled corruption injection for E09 safety testing.
 */
export class InMemoryColdStorageBackend implements ColdStorageBackend {
  readonly kind = "memory_verified" as const;
  private readonly objects = new Map<string, Buffer>();

  async putObject(objectKey: string, gzipBytes: Buffer): Promise<void> {
    this.objects.set(objectKey, Buffer.from(gzipBytes));
  }

  async getObject(objectKey: string): Promise<Buffer | null> {
    const found = this.objects.get(objectKey);
    return found ? Buffer.from(found) : null;
  }

  corruptObjectForTest(objectKey: string, truncatedBytes: number): void {
    const cur = this.objects.get(objectKey);
    if (cur) {
      this.objects.set(objectKey, cur.subarray(0, Math.max(1, truncatedBytes)));
    }
  }
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Pure AWS Signature Version 4 signer for Cloudflare R2 S3-compatible HTTPS endpoints (zero external AWS SDK bloat).
 */
export function signR2S3Request(input: {
  method: "PUT" | "GET";
  endpointUrl: string;
  bucket: string;
  objectKey: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadSha256Hex: string;
  now?: Date;
  region?: string;
}): { url: string; headers: Record<string, string> } {
  const base = new URL(input.endpointUrl);
  if (base.protocol !== "https:") {
    throw new Error("Cloudflare R2 endpoint must use HTTPS");
  }
  const region = input.region || "auto";
  const now = input.now || new Date();
  const isoBasic = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); // YYYYMMDDTHHMMSSZ
  const dateStamp = isoBasic.slice(0, 8);

  const cleanKey = input.objectKey
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const canonicalUri = `/${encodeURIComponent(input.bucket)}/${cleanKey}`;
  const url = `${base.origin}${canonicalUri}`;

  const host = base.host.toLowerCase();
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${input.payloadSha256Hex}\n` +
    `x-amz-date:${isoBasic}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    input.method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    input.payloadSha256Hex
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    isoBasic,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");

  const kDate = hmacSha256(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url,
    headers: {
      Host: host,
      "x-amz-content-sha256": input.payloadSha256Hex,
      "x-amz-date": isoBasic,
      Authorization: authorization
    }
  };
}

export class CloudflareR2StorageBackend implements ColdStorageBackend {
  readonly kind = "r2_s3" as const;
  private readonly fetchFn: typeof fetch;

  constructor(
    private readonly cfg: {
      endpointUrl: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      fetchFn?: typeof fetch;
    }
  ) {
    this.fetchFn = cfg.fetchFn || fetch;
  }

  async putObject(objectKey: string, gzipBytes: Buffer, expectedSha256Hex: string): Promise<void> {
    const signed = signR2S3Request({
      method: "PUT",
      endpointUrl: this.cfg.endpointUrl,
      bucket: this.cfg.bucket,
      objectKey,
      accessKeyId: this.cfg.accessKeyId,
      secretAccessKey: this.cfg.secretAccessKey,
      payloadSha256Hex: expectedSha256Hex
    });

    const contentType = objectKey.endsWith(".parquet") ? "application/vnd.apache.parquet" : "application/gzip";
    const resp = await this.fetchFn(signed.url, {
      method: "PUT",
      headers: {
        ...signed.headers,
        "Content-Type": contentType
      },
      body: new Uint8Array(gzipBytes),
      redirect: "error",
      signal: AbortSignal.timeout(15_000)
    });
    if (!resp.ok) {
      throw new Error(`R2 PUT failed with HTTP ${resp.status}`);
    }
  }

  async getObject(objectKey: string): Promise<Buffer | null> {
    const emptySha = sha256Hex("");
    const signed = signR2S3Request({
      method: "GET",
      endpointUrl: this.cfg.endpointUrl,
      bucket: this.cfg.bucket,
      objectKey,
      accessKeyId: this.cfg.accessKeyId,
      secretAccessKey: this.cfg.secretAccessKey,
      payloadSha256Hex: emptySha
    });

    const resp = await this.fetchFn(signed.url, {
      method: "GET",
      headers: {
        ...signed.headers,
        "Accept-Encoding": "identity"
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000)
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new Error(`R2 GET failed with HTTP ${resp.status}`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }
}

export function computeSortedIdsHash(ids: Array<string | number>): string {
  const canonicalIds = [...ids].map((x) => String(x)).sort();
  return sha256Hex(JSON.stringify(canonicalIds));
}

/**
 * Exports, deduplicates, compresses, uploads, and verifies a historical telemetry window BEFORE publishing manifest
 * or allowing any local row purge (E09 acceptance criteria):
 * 1. Late-arrival buffer (`lateArrivalGuardMs`, default 15 min): refuses windows whose `windowEnd` is too recent.
 * 2. Deduplicates duplicate event IDs deterministically and filters strictly to `systemSlug` and `[windowStart, windowEnd)`.
 * 3. Reads back the uploaded object from storage, decompresses it, and verifies exact `payloadSha256`, `rowCount`, and `idListSha256`.
 * 4. Only if 100% verified does it allow `purgeCallback` to delete the archived IDs; any mismatch throws `ColdArchiveIntegrityError` and blocks purge!
 */
export function buildTenantColdArchiveObjectKey(input: {
  tenantId?: string;
  systemSlug: string;
  sourceTable: ArchivableTable;
  startDay: string;
  winHash: string;
  format?: "ndjson_gz" | "parquet";
}): string {
  const tenantId = (input.tenantId || FOUNDER_TENANT_ID).trim();
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) {
    throw new Error("Invalid tenantId UUID for cold archive prefix");
  }
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const ext = input.format === "parquet" ? "parquet" : "ndjson.gz";
  return `tenants/${tenantId}/cold-archive/${slug}/${input.sourceTable}/${input.startDay}/${input.winHash}.${ext}`;
}

export function buildManifestCanonicalSigningText(m: {
  manifestKey: string;
  tenantId?: string;
  sourceTable: string;
  systemSlug: string;
  rowCount: number;
  idListSha256: string;
  payloadSha256: string;
  objectKey: string;
}): string {
  return [
    m.manifestKey,
    m.tenantId || FOUNDER_TENANT_ID,
    m.sourceTable,
    m.systemSlug,
    String(m.rowCount),
    m.idListSha256,
    m.payloadSha256,
    m.objectKey
  ].join("|");
}

function makeArrayBufferFromBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

export async function archiveAndVerifyWindow(input: {
  tenantId?: string;
  sourceTable: ArchivableTable;
  systemSlug: string;
  windowStartIso: string;
  windowEndIso: string;
  rows: ArchiveRecordRow[];
  storage: ColdStorageBackend;
  format?: "ndjson_gz" | "parquet";
  nowMs?: number;
  lateArrivalGuardMs?: number;
  onBeforeVerifyHook?: (objectKey: string) => Promise<void> | void;
  purgeVerifiedIds?: (verifiedIds: string[]) => Promise<number>;
}): Promise<{
  manifest: ColdArchiveManifest;
  verifiedIds: string[];
  purgedCount: number;
}> {
  const tenantId = (input.tenantId || FOUNDER_TENANT_ID).trim();
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const archiveFormat: "ndjson_gz" | "parquet" = input.format === "parquet" ? "parquet" : "ndjson_gz";
  const startMs = Date.parse(input.windowStartIso);
  const endMs = Date.parse(input.windowEndIso);
  const nowMs = input.nowMs ?? Date.now();
  const guardMs = input.lateArrivalGuardMs ?? 15 * 60_000;

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new Error("Invalid archive UTC window [windowStartIso, windowEndIso)");
  }
  if (endMs > nowMs - guardMs) {
    throw new Error("Archive window end is inside late-arrival safety buffer; refusing premature archival");
  }

  // Filter strictly to authorized systemSlug and [windowStart, windowEnd), and deduplicate by row ID
  const dedupedById = new Map<string, ArchiveRecordRow>();
  for (const row of input.rows) {
    if (normalizeCanonicalSystemSlug(row.system_slug) !== slug) continue;
    const ts = Date.parse(row.timestampIso);
    if (!Number.isFinite(ts) || ts < startMs || ts >= endMs) continue;
    const key = String(row.id);
    if (!dedupedById.has(key)) {
      dedupedById.set(key, row);
    }
  }

  const orderedRows = Array.from(dedupedById.values()).sort((a, b) =>
    String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0
  );
  const expectedIds = orderedRows.map((r) => String(r.id));
  const expectedIdHash = computeSortedIdsHash(expectedIds);

  const normalizedRecords = orderedRows.map((r) => ({
    id: String(r.id),
    system_slug: slug,
    timestamp: new Date(Date.parse(r.timestampIso)).toISOString(),
    payload_json: canonicalSerialize(r.payload)
  }));
  const ndjson = orderedRows
    .map((r) =>
      canonicalSerialize({
        id: String(r.id),
        system_slug: slug,
        timestamp: new Date(Date.parse(r.timestampIso)).toISOString(),
        payload: r.payload
      })
    )
    .join("\n");

  const rawBuf = Buffer.from(ndjson, "utf8");
  const outBuf =
    archiveFormat === "parquet"
      ? Buffer.from(
          parquetWriteBuffer({
            columnData: [
              { name: "id", data: normalizedRecords.map((r) => r.id), type: "STRING" },
              { name: "system_slug", data: normalizedRecords.map((r) => r.system_slug), type: "STRING" },
              { name: "timestamp", data: normalizedRecords.map((r) => r.timestamp), type: "STRING" },
              { name: "payload_json", data: normalizedRecords.map((r) => r.payload_json), type: "STRING" }
            ]
          })
        )
      : gzipSync(rawBuf, { level: 6 });
  const gzSha = sha256Hex(outBuf);

  const startDay = new Date(startMs).toISOString().slice(0, 10);
  const winHash = sha256Hex(`${tenantId}:${slug}:${input.sourceTable}:${archiveFormat}:${new Date(startMs).toISOString()}:${new Date(endMs).toISOString()}`).slice(0, 16);
  const manifestKey = `${slug}:${input.sourceTable}:${winHash}`;
  const objectKey = buildTenantColdArchiveObjectKey({
    tenantId,
    systemSlug: slug,
    sourceTable: input.sourceTable,
    startDay,
    winHash,
    format: archiveFormat
  });

  // Stage upload to R2 / Storage
  await input.storage.putObject(objectKey, outBuf, gzSha);

  // Optional fault-injection hook used by chaos/integrity tests to simulate partial/corrupted R2 upload
  if (input.onBeforeVerifyHook) {
    await input.onBeforeVerifyHook(objectKey);
  }

  // Mandatory Read-Back & Full Verification BEFORE publishing manifest or purging (E09)
  const readBackBuf = await input.storage.getObject(objectKey);
  if (!readBackBuf) {
    throw new ColdArchiveIntegrityError(`Read-back failed: object '${objectKey}' missing in storage; purge blocked`);
  }

  const actualSha = sha256Hex(readBackBuf);
  if (actualSha !== gzSha || readBackBuf.length !== outBuf.length) {
    throw new ColdArchiveIntegrityError(
      `Archive SHA-256 or byte size mismatch on read-back (expected ${gzSha}, got ${actualSha}); purge blocked`
    );
  }

  let parsedIds: string[] = [];
  if (archiveFormat === "parquet") {
    try {
      const pqRows = await parquetReadObjects({ file: makeArrayBufferFromBuffer(readBackBuf) });
      parsedIds = pqRows.map((row) => String((row as Record<string, unknown>).id));
    } catch {
      throw new ColdArchiveIntegrityError("Archived Parquet file is corrupted/unreadable; purge blocked");
    }
  } else {
    let decompressed: Buffer;
    try {
      decompressed = gunzipSync(readBackBuf, { maxOutputLength: 100 * 1024 * 1024 });
    } catch {
      throw new ColdArchiveIntegrityError("Archived GZIP stream is corrupted/incomplete; purge blocked");
    }
    parsedIds = decompressed
      .toString("utf8")
      .split("\n")
      .filter((l) => l.length > 0)
      .map((l) => (JSON.parse(l) as { id: string }).id);
  }

  if (parsedIds.length !== orderedRows.length) {
    throw new ColdArchiveIntegrityError(
      `Row count mismatch after transition (expected ${orderedRows.length}, got ${parsedIds.length}); purge blocked`
    );
  }

  const actualIdHash = computeSortedIdsHash(parsedIds);
  if (actualIdHash !== expectedIdHash) {
    throw new ColdArchiveIntegrityError("Archived event ID set diverges from source cohort; purge blocked");
  }

  let status: ColdArchiveManifest["status"] = "verified";
  let purgedCount = 0;

  if (input.purgeVerifiedIds && expectedIds.length > 0) {
    purgedCount = await input.purgeVerifiedIds(expectedIds);
    status = "purged";
  }

  const pqcKeys = getRuntimePqcKeys();
  const signingText = buildManifestCanonicalSigningText({
    manifestKey,
    tenantId,
    sourceTable: input.sourceTable,
    systemSlug: slug,
    rowCount: orderedRows.length,
    idListSha256: expectedIdHash,
    payloadSha256: gzSha,
    objectKey
  });
  const manifestPqcSignature = pqcKeys.dsaPrivateKeyPem ? pqcSignMlDsa65(signingText, pqcKeys.dsaPrivateKeyPem) : "";

  const manifest: ColdArchiveManifest = {
    manifestKey,
    tenantId,
    sourceTable: input.sourceTable,
    systemSlug: slug,
    windowStartIso: new Date(startMs).toISOString(),
    windowEndIso: new Date(endMs).toISOString(),
    rowCount: orderedRows.length,
    idListSha256: expectedIdHash,
    rawByteSize: rawBuf.length,
    gzipByteSize: outBuf.length,
    payloadSha256: gzSha,
    storageBackend: input.storage.kind,
    archiveFormat,
    manifestPqcSignature: manifestPqcSignature || undefined,
    pqcKeyId: manifestPqcSignature ? pqcKeys.keyId || undefined : undefined,
    objectKey,
    status
  };

  if (pool) {
    await pool.query(
      `INSERT INTO cold_archive_manifests
         (manifest_key, source_table, system_slug, window_start, window_end, row_count, id_list_sha256,
          raw_byte_size, gzip_byte_size, payload_sha256, storage_backend, archive_format, manifest_pqc_signature, pqc_key_id, object_key, status, verified_at, purged_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW(), $17)
       ON CONFLICT (manifest_key) DO UPDATE SET
         row_count = EXCLUDED.row_count,
         id_list_sha256 = EXCLUDED.id_list_sha256,
         payload_sha256 = EXCLUDED.payload_sha256,
         archive_format = EXCLUDED.archive_format,
         manifest_pqc_signature = EXCLUDED.manifest_pqc_signature,
         pqc_key_id = EXCLUDED.pqc_key_id,
         status = EXCLUDED.status,
         verified_at = NOW(),
         purged_at = COALESCE(EXCLUDED.purged_at, cold_archive_manifests.purged_at)`,
      [
        manifest.manifestKey,
        manifest.sourceTable,
        manifest.systemSlug,
        manifest.windowStartIso,
        manifest.windowEndIso,
        manifest.rowCount,
        manifest.idListSha256,
        manifest.rawByteSize,
        manifest.gzipByteSize,
        manifest.payloadSha256,
        manifest.storageBackend,
        archiveFormat,
        manifestPqcSignature,
        manifestPqcSignature ? pqcKeys.keyId || "" : "",
        manifest.objectKey,
        manifest.status,
        status === "purged" ? new Date().toISOString() : null
      ]
    );
  }

  return { manifest, verifiedIds: expectedIds, purgedCount };
}

/**
 * Federated reader over verified cold-archive objects enforcing strict system-scope isolation
 * so System A can NEVER read or inspect archived objects belonging to System B (E09 acceptance criterion).
 */
export async function readVerifiedColdArchiveRows(input: {
  manifest: ColdArchiveManifest;
  authorizedSystemScopes: string[];
  authorizedTenantId?: string;
  storage: ColdStorageBackend;
}): Promise<Array<{ id: string; system_slug: string; timestamp: string; payload: Record<string, unknown> }>> {
  const targetSlug = normalizeCanonicalSystemSlug(input.manifest.systemSlug);
  const authTenantId = (input.authorizedTenantId || FOUNDER_TENANT_ID).trim();
  const scopes = input.authorizedSystemScopes.map((s) => s.trim());
  const isAuthorizedScope = scopes.includes("*") || scopes.includes(targetSlug);
  const tenantMatches = !input.manifest.tenantId || input.manifest.tenantId === authTenantId;
  const expectedTenantPrefix = `tenants/${authTenantId}/cold-archive/${targetSlug}/`;
  const legacyFounderPrefix = `cold-archive/${targetSlug}/`;
  const prefixAllowed =
    input.manifest.objectKey.startsWith(expectedTenantPrefix) ||
    (!input.manifest.tenantId && authTenantId === FOUNDER_TENANT_ID && input.manifest.objectKey.startsWith(legacyFounderPrefix));

  if (!isAuthorizedScope || !tenantMatches || !prefixAllowed) {
    throw new ColdArchiveAccessDeniedError(
      `Cross-tenant/system cold archive read denied for tenant='${authTenantId}' system='${targetSlug}'`
    );
  }

  const pqcKeys = getRuntimePqcKeys();
  if (input.manifest.manifestPqcSignature && pqcKeys.dsaPublicKeyPem) {
    const signingText = buildManifestCanonicalSigningText(input.manifest);
    if (!pqcVerifyMlDsa65(signingText, input.manifest.manifestPqcSignature, pqcKeys.dsaPublicKeyPem)) {
      throw new ColdArchiveIntegrityError("Cold archive manifest failed ML-DSA-65 post-quantum signature verification");
    }
  }

  const objBuf = await input.storage.getObject(input.manifest.objectKey);
  if (!objBuf) {
    throw new ColdArchiveIntegrityError(`Cold archive object '${input.manifest.objectKey}' not found`);
  }
  if (sha256Hex(objBuf) !== input.manifest.payloadSha256) {
    throw new ColdArchiveIntegrityError("Cold archive object failed SHA-256 verification on read");
  }

  if (input.manifest.archiveFormat === "parquet" || input.manifest.objectKey.endsWith(".parquet")) {
    const pqRows = await parquetReadObjects({ file: makeArrayBufferFromBuffer(objBuf) });
    return pqRows
      .map((row) => {
        const rec = row as Record<string, unknown>;
        return {
          id: String(rec.id),
          system_slug: String(rec.system_slug),
          timestamp: String(rec.timestamp),
          payload: JSON.parse(String(rec.payload_json || "{}")) as Record<string, unknown>
        };
      })
      .filter((row) => row.system_slug === targetSlug);
  }

  const raw = gunzipSync(objBuf, { maxOutputLength: 100 * 1024 * 1024 }).toString("utf8");
  if (!raw.trim()) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { id: string; system_slug: string; timestamp: string; payload: Record<string, unknown> })
    .filter((row) => row.system_slug === targetSlug);
}

export async function listColdArchiveManifests(limit = 30): Promise<ColdArchiveManifest[]> {
  if (!pool) return [];
  const res = await pool.query(
    `SELECT manifest_key, source_table, system_slug, window_start, window_end, row_count, id_list_sha256,
            raw_byte_size, gzip_byte_size, payload_sha256, storage_backend, object_key, status
     FROM cold_archive_manifests
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(100, limit))]
  );
  return res.rows.map((r: Record<string, unknown>) => ({
    manifestKey: String(r.manifest_key),
    sourceTable: r.source_table as ArchivableTable,
    systemSlug: String(r.system_slug),
    windowStartIso: new Date(String(r.window_start)).toISOString(),
    windowEndIso: new Date(String(r.window_end)).toISOString(),
    rowCount: Number(r.row_count),
    idListSha256: String(r.id_list_sha256),
    rawByteSize: Number(r.raw_byte_size),
    gzipByteSize: Number(r.gzip_byte_size),
    payloadSha256: String(r.payload_sha256),
    storageBackend: r.storage_backend as "r2_s3" | "memory_verified",
    objectKey: String(r.object_key),
    status: r.status as ColdArchiveManifest["status"]
  }));
}

/**
 * Automated retention & verified cold archival job for closed historical telemetry windows (> 30 days old).
 * Uses Cloudflare R2 (`R2_ENDPOINT_URL`, `R2_COLD_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) when configured,
 * or executes a non-destructive `memory_verified` validation pass (`dryRun` = zero local deletes) when R2 env vars are absent.
 */
export async function runAutomatedColdArchivalCycle(opts?: {
  tenantId?: string;
  retentionDays?: number;
  allowPurge?: boolean;
}): Promise<{ r2Configured: boolean; windowsChecked: number; rowsArchived: number; rowsPurged: number }> {
  if (!pool) return { r2Configured: false, windowsChecked: 0, rowsArchived: 0, rowsPurged: 0 };
  const tenantId = (opts?.tenantId || FOUNDER_TENANT_ID).trim();

  const r2Endpoint = (process.env.R2_ENDPOINT_URL || "").trim();
  const r2Bucket = (process.env.R2_COLD_BUCKET || "").trim();
  const r2Key = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const r2Secret = (process.env.R2_SECRET_ACCESS_KEY || "").trim();
  const r2Configured = Boolean(r2Endpoint && r2Bucket && r2Key && r2Secret);

  const storage: ColdStorageBackend = r2Configured
    ? new CloudflareR2StorageBackend({
        endpointUrl: r2Endpoint,
        bucket: r2Bucket,
        accessKeyId: r2Key,
        secretAccessKey: r2Secret
      })
    : new InMemoryColdStorageBackend();

  const retentionDays = Math.max(7, Math.min(365, opts?.retentionDays ?? 30));
  const windowEndMs = Date.now() - retentionDays * 24 * 3600 * 1000;
  const windowStartMs = windowEndMs - 7 * 24 * 3600 * 1000;
  const windowStartIso = new Date(windowStartMs).toISOString();
  const windowEndIso = new Date(windowEndMs).toISOString();

  const oldRes = await pool.query<{
    id: string;
    system_slug: string;
    recorded_at: string;
    route_path: string;
    lcp_ms: number | null;
    js_errors: number;
  }>(
    `SELECT id::text, system_slug, recorded_at, route_path, lcp_ms, js_errors
     FROM rum_telemetry_events
     WHERE recorded_at >= $1::timestamptz AND recorded_at < $2::timestamptz
     ORDER BY id ASC
     LIMIT 2000`,
    [windowStartIso, windowEndIso]
  );

  if (!oldRes.rowCount) {
    return { r2Configured, windowsChecked: 1, rowsArchived: 0, rowsPurged: 0 };
  }

  const bySystem = new Map<string, ArchiveRecordRow[]>();
  for (const r of oldRes.rows) {
    const slug = normalizeCanonicalSystemSlug(r.system_slug);
    const arr = bySystem.get(slug) || [];
    arr.push({
      id: r.id,
      system_slug: slug,
      timestampIso: new Date(String(r.recorded_at)).toISOString(),
      payload: { routePath: r.route_path, lcpMs: r.lcp_ms, jsErrors: r.js_errors }
    });
    bySystem.set(slug, arr);
  }

  let rowsArchived = 0;
  let rowsPurged = 0;
  // Never purge local DB rows unless real R2 persistence is configured AND `allowPurge !== false`
  const canPurge = r2Configured && opts?.allowPurge !== false;

  for (const [slug, rows] of bySystem.entries()) {
    const out = await archiveAndVerifyWindow({
      tenantId,
      sourceTable: "rum_telemetry_events",
      systemSlug: slug,
      windowStartIso,
      windowEndIso,
      rows,
      storage,
      purgeVerifiedIds: canPurge
        ? async (verifiedIds) => {
            const del = await pool!.query(
              `DELETE FROM rum_telemetry_events WHERE system_slug = $1 AND id = ANY($2::bigint[])`,
              [slug, verifiedIds]
            );
            return del.rowCount || 0;
          }
        : undefined
    });
    rowsArchived += out.manifest.rowCount;
    rowsPurged += out.purgedCount;
  }

  return {
    r2Configured,
    windowsChecked: bySystem.size,
    rowsArchived,
    rowsPurged
  };
}
