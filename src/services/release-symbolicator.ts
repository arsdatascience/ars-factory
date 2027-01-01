import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { pool } from "../db/index.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";
import { scrubText, stripUrlCredentials } from "./privacy-scrubber.js";

export const MAX_SOURCEMAP_GZIP_BYTES = 10 * 1024 * 1024;
export const MAX_SOURCEMAP_RAW_BYTES = 20 * 1024 * 1024;

export interface SourceMapV3 {
  version: number;
  file?: string;
  sourceRoot?: string;
  sources: string[];
  sourcesContent?: Array<string | null>;
  names?: string[];
  mappings: string;
}

export interface DecodedMappingSegment {
  genCol: number;
  sourceIdx: number;
  origLine: number;
  origCol: number;
  nameIdx: number | null;
}

export interface SymbolicatedFrame {
  rawFrame: string;
  functionName: string;
  artifactPath: string;
  generatedLine: number;
  generatedColumn: number;
  symbolicated: boolean;
  originalFile: string | null;
  originalLine: number | null;
  originalColumn: number | null;
  originalSymbol: string | null;
  sourceLinePreview: string | null;
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LOOKUP = new Int8Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

function decodeVlqValue(str: string, startIdx: number): [number, number] {
  let result = 0;
  let shift = 0;
  let idx = startIdx;
  while (idx < str.length) {
    const code = str.charCodeAt(idx++);
    const digit = code < 128 ? B64_LOOKUP[code] : -1;
    if (digit < 0) throw new Error("Invalid VLQ character in source map");
    const continuation = (digit & 32) !== 0;
    result += (digit & 31) << shift;
    shift += 5;
    if (!continuation) {
      const isNeg = (result & 1) === 1;
      const shifted = result >> 1;
      return [isNeg ? -shifted : shifted, idx];
    }
  }
  throw new Error("Incomplete VLQ sequence in source map");
}

/**
 * Decodes ECMA-426 Source Map v3 `mappings` into per-line sorted segments for fast binary-search lookup.
 */
export function decodeSourceMapMappings(mappings: string): DecodedMappingSegment[][] {
  const lines: DecodedMappingSegment[][] = [];
  let sourceIdx = 0;
  let origLine = 0;
  let origCol = 0;
  let nameIdx = 0;

  for (const rawLine of mappings.split(";")) {
    const lineSegments: DecodedMappingSegment[] = [];
    let genCol = 0;
    if (rawLine.length > 0) {
      for (const seg of rawLine.split(",")) {
        if (!seg) continue;
        let p = 0;
        let delta = 0;
        [delta, p] = decodeVlqValue(seg, p);
        genCol += delta;
        if (p >= seg.length) continue;

        [delta, p] = decodeVlqValue(seg, p);
        sourceIdx += delta;
        [delta, p] = decodeVlqValue(seg, p);
        origLine += delta;
        [delta, p] = decodeVlqValue(seg, p);
        origCol += delta;

        let segName: number | null = null;
        if (p < seg.length) {
          [delta, p] = decodeVlqValue(seg, p);
          nameIdx += delta;
          segName = nameIdx;
        }
        lineSegments.push({
          genCol,
          sourceIdx,
          origLine,
          origCol,
          nameIdx: segName
        });
      }
      lineSegments.sort((a, b) => a.genCol - b.genCol);
    }
    lines.push(lineSegments);
  }
  return lines;
}

/**
 * Resolves a 1-based `(generatedLine, generatedColumn)` against a parsed Source Map v3.
 */
export function resolveSourceMapPosition(
  smap: SourceMapV3,
  generatedLine1Based: number,
  generatedColumn1Based: number
): {
  originalFile: string;
  originalLine: number;
  originalColumn: number;
  originalSymbol: string | null;
  sourceLinePreview: string | null;
} | null {
  if (generatedLine1Based < 1) return null;
  const decoded = decodeSourceMapMappings(smap.mappings);
  const lineSegs = decoded[generatedLine1Based - 1];
  if (!lineSegs || !lineSegs.length) return null;

  const targetCol0 = Math.max(0, generatedColumn1Based - 1);
  let lo = 0;
  let hi = lineSegs.length - 1;
  let best = lineSegs[0];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineSegs[mid].genCol <= targetCol0) {
      best = lineSegs[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const rawSrc = smap.sources[best.sourceIdx];
  if (typeof rawSrc !== "string") return null;
  const root = smap.sourceRoot ? smap.sourceRoot.replace(/\/+$/, "") + "/" : "";
  const originalFile = `${root}${rawSrc}`.replace(/^webpack:\/\/\/?/, "");
  const originalLine = best.origLine + 1;
  const originalColumn = best.origCol + 1;
  const originalSymbol =
    best.nameIdx !== null && smap.names && typeof smap.names[best.nameIdx] === "string"
      ? smap.names[best.nameIdx]
      : null;

  let sourceLinePreview: string | null = null;
  const content = smap.sourcesContent?.[best.sourceIdx];
  if (typeof content === "string") {
    const srcLines = content.split(/\r?\n/);
    const lineTxt = srcLines[best.origLine];
    if (typeof lineTxt === "string") {
      sourceLinePreview = scrubText(lineTxt.trim().slice(0, 200));
    }
  }

  return { originalFile, originalLine, originalColumn, originalSymbol, sourceLinePreview };
}

/**
 * Validates artifact path safety (blocks path traversal), enforces GZIP decompression ceiling (anti-zip-bomb),
 * verifies SHA-256 integrity of raw `.map` bytes, and validates Source Map v3 JSON schema.
 */
export function validateAndUnpackSourceMap(input: {
  artifactPath: string;
  expectedSha256Hex: string;
  payloadBytes: Buffer;
  isGzipped: boolean;
}): {
  normalizedPath: string;
  sha256Hex: string;
  rawBytes: Buffer;
  gzipBytes: Buffer;
  parsedMap: SourceMapV3;
} {
  const rawPath = input.artifactPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !rawPath ||
    rawPath.length > 260 ||
    !rawPath.endsWith(".map") ||
    rawPath.includes("\0") ||
    /^[A-Za-z]:/.test(rawPath) ||
    rawPath.split("/").some((seg) => seg === ".." || seg === "." || seg === "")
  ) {
    throw new Error("Invalid or unsafe source map artifact path");
  }

  const expectedSha = input.expectedSha256Hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expectedSha)) {
    throw new Error("Invalid X-Obs-Artifact-Sha256 header (expected 64 hex chars)");
  }

  let rawBytes: Buffer;
  let gzipBytes: Buffer;
  if (input.isGzipped) {
    if (input.payloadBytes.length === 0 || input.payloadBytes.length > MAX_SOURCEMAP_GZIP_BYTES) {
      throw new Error("Compressed source map exceeds 10 MiB limit");
    }
    rawBytes = gunzipSync(input.payloadBytes, { maxOutputLength: MAX_SOURCEMAP_RAW_BYTES });
    gzipBytes = input.payloadBytes;
  } else {
    if (input.payloadBytes.length === 0 || input.payloadBytes.length > MAX_SOURCEMAP_RAW_BYTES) {
      throw new Error("Uncompressed source map exceeds 20 MiB limit");
    }
    rawBytes = input.payloadBytes;
    gzipBytes = gzipSync(rawBytes, { level: 6 });
  }

  const actualSha = createHash("sha256").update(rawBytes).digest("hex");
  if (actualSha !== expectedSha) {
    throw new Error(`Source map SHA-256 mismatch (expected ${expectedSha}, got ${actualSha})`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBytes.toString("utf8"));
  } catch {
    throw new Error("Source map payload is not valid UTF-8 JSON");
  }

  const obj = parsed as Partial<SourceMapV3> | null;
  if (!obj || obj.version !== 3 || !Array.isArray(obj.sources) || typeof obj.mappings !== "string") {
    throw new Error("Invalid Source Map v3 structure (requires version=3, sources[], mappings)");
  }

  // Decode once upfront to reject malformed VLQ mappings before storing
  decodeSourceMapMappings(obj.mappings);

  return {
    normalizedPath: rawPath,
    sha256Hex: actualSha,
    rawBytes,
    gzipBytes,
    parsedMap: obj as SourceMapV3
  };
}

export async function storeReleaseSourceMap(input: {
  systemSlug: string;
  releaseSha: string;
  artifactPath: string;
  expectedSha256Hex: string;
  payloadBytes: Buffer;
  isGzipped: boolean;
}): Promise<{ id: number; artifactPath: string; sha256Hex: string; rawBytes: number; gzipBytes: number }> {
  if (!pool) throw new Error("Database unavailable");
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const rel = input.releaseSha.trim().slice(0, 64);
  if (!/^[A-Za-z0-9._-]{4,64}$/.test(rel)) {
    throw new Error("Invalid release identifier");
  }

  const unpacked = validateAndUnpackSourceMap({
    artifactPath: input.artifactPath,
    expectedSha256Hex: input.expectedSha256Hex,
    payloadBytes: input.payloadBytes,
    isGzipped: input.isGzipped
  });

  const res = await pool.query<{ id: string }>(
    `INSERT INTO release_sourcemaps
       (tenant_id, system_slug, release_sha, artifact_path, sha256_hex, raw_byte_size, gzip_byte_size, gzip_payload, uploaded_at)
     VALUES (app_active_tenant_id(), $1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (tenant_id, system_slug, release_sha, artifact_path) DO UPDATE SET
       sha256_hex = EXCLUDED.sha256_hex,
       raw_byte_size = EXCLUDED.raw_byte_size,
       gzip_byte_size = EXCLUDED.gzip_byte_size,
       gzip_payload = EXCLUDED.gzip_payload,
       uploaded_at = NOW()
     RETURNING id`,
    [
      slug,
      rel,
      unpacked.normalizedPath,
      unpacked.sha256Hex,
      unpacked.rawBytes.length,
      unpacked.gzipBytes.length,
      unpacked.gzipBytes
    ]
  );

  return {
    id: Number(res.rows[0].id),
    artifactPath: unpacked.normalizedPath,
    sha256Hex: unpacked.sha256Hex,
    rawBytes: unpacked.rawBytes.length,
    gzipBytes: unpacked.gzipBytes.length
  };
}

/**
 * Registers an idempotent deploy marker directly in `dora_deployment_events` (consolidating DORA + RCA deploy diff context).
 */
export async function registerDeployMarker(input: {
  serviceName: string;
  environment?: string;
  commitSha: string;
  branch?: string;
  author?: string;
  repoUrl?: string;
  changedFiles?: string[];
  shallowHistory?: boolean;
  deployedAt?: string;
  leadTimeSeconds?: number;
}): Promise<{ deploymentUuid: string; systemSlug: string; commitSha: string; changedFilesCount: number }> {
  if (!pool) throw new Error("Database unavailable");
  const slug = normalizeCanonicalSystemSlug(input.serviceName);
  const env = input.environment === "staging" ? "staging" : "production";
  const sha = input.commitSha.trim().slice(0, 64);
  if (!/^[A-Za-z0-9._-]{4,64}$/.test(sha)) {
    throw new Error("Invalid commit_sha");
  }

  const cleanRepo = stripUrlCredentials((input.repoUrl || "").trim()).slice(0, 300);
  const cleanBranch = scrubText((input.branch || "").trim()).slice(0, 120);
  const cleanAuthor = scrubText((input.author || "").trim()).slice(0, 120);
  const cleanFiles = (input.changedFiles || [])
    .map((f) => f.trim().replace(/\\/g, "/"))
    .filter((f) => f.length > 0 && f.length <= 260)
    .slice(0, 100);
  const deployedIso =
    input.deployedAt && Number.isFinite(Date.parse(input.deployedAt))
      ? new Date(Date.parse(input.deployedAt)).toISOString()
      : new Date().toISOString();

  // Deterministic UUID guarantees idempotent retries for the exact same (system, env, commit)
  const markerKey = createHash("sha256").update(`${slug}:${env}:${sha}`).digest("hex").slice(0, 32);
  const deploymentUuid = `marker-${markerKey}`;

  await pool.query(
    `INSERT INTO dora_deployment_events
       (system_slug, environment, commit_sha, deployment_uuid, status, lead_time_seconds, deployed_at, branch, author, repo_url, changed_files, shallow_history)
     VALUES ($1, $2, $3, $4, 'finished', $5, $6, $7, $8, $9, $10::jsonb, $11)
     ON CONFLICT (deployment_uuid) DO UPDATE SET
       branch = CASE WHEN EXCLUDED.branch <> '' THEN EXCLUDED.branch ELSE dora_deployment_events.branch END,
       author = CASE WHEN EXCLUDED.author <> '' THEN EXCLUDED.author ELSE dora_deployment_events.author END,
       repo_url = CASE WHEN EXCLUDED.repo_url <> '' THEN EXCLUDED.repo_url ELSE dora_deployment_events.repo_url END,
       changed_files = CASE WHEN jsonb_array_length(EXCLUDED.changed_files) > 0 THEN EXCLUDED.changed_files ELSE dora_deployment_events.changed_files END,
       shallow_history = EXCLUDED.shallow_history`,
    [
      slug,
      env,
      sha,
      deploymentUuid,
      input.leadTimeSeconds ?? 90,
      deployedIso,
      cleanBranch,
      cleanAuthor,
      cleanRepo,
      JSON.stringify(cleanFiles),
      Boolean(input.shallowHistory)
    ]
  );

  return { deploymentUuid, systemSlug: slug, commitSha: sha, changedFilesCount: cleanFiles.length };
}

const STACK_FRAME_RE = /^\s*at\s+(?:(.+?)\s+\()?((?:https?:\/\/[^\s)]+|[^\s():]+)):(\d+):(\d+)\)?\s*$/;

export function parseAndSymbolicateStack(
  rawStack: string,
  lookupMap: (jsPathHint: string) => SourceMapV3 | null
): SymbolicatedFrame[] {
  const frames: SymbolicatedFrame[] = [];
  for (const line of rawStack.split(/\r?\n/).slice(0, 30)) {
    const m = STACK_FRAME_RE.exec(line);
    if (!m) continue;
    const fnName = scrubText((m[1] || "<anonymous>").trim()).slice(0, 120);
    let urlOrPath = m[2].trim();
    try {
      if (/^https?:\/\//i.test(urlOrPath)) {
        urlOrPath = new URL(urlOrPath).pathname;
      }
    } catch {
      // Keep raw path
    }
    const cleanJsPath = urlOrPath.replace(/^\/+/, "").split("?")[0];
    const genLine = Number(m[3]);
    const genCol = Number(m[4]);
    const smap = lookupMap(`${cleanJsPath}.map`);
    const resolved = smap ? resolveSourceMapPosition(smap, genLine, genCol) : null;

    frames.push({
      rawFrame: scrubText(line.trim()).slice(0, 260),
      functionName: fnName,
      artifactPath: cleanJsPath,
      generatedLine: genLine,
      generatedColumn: genCol,
      symbolicated: Boolean(resolved),
      originalFile: resolved?.originalFile ?? null,
      originalLine: resolved?.originalLine ?? null,
      originalColumn: resolved?.originalColumn ?? null,
      originalSymbol: resolved?.originalSymbol ?? null,
      sourceLinePreview: resolved?.sourceLinePreview ?? null
    });
  }
  return frames;
}

export function computeErrorFingerprint(errorType: string, messageScrubbed: string, frames: SymbolicatedFrame[]): string {
  const topAnchor = frames
    .slice(0, 3)
    .map((f) => (f.symbolicated ? `${f.originalFile}:${f.originalLine}` : `${f.artifactPath}:${f.generatedLine}`))
    .join("|");
  const normalizedMsg = messageScrubbed.replace(/\b\d+\b/g, "#").slice(0, 160);
  return createHash("sha256").update(`${errorType}|${normalizedMsg}|${topAnchor}`).digest("hex").slice(0, 32);
}

export async function ingestScrubbedErrorEvent(input: {
  systemSlug: string;
  environment?: string;
  releaseSha?: string;
  errorType?: string;
  message: string;
  stack?: string;
  routePath?: string;
}): Promise<{ errorFingerprint: string; symbolicatedFrames: SymbolicatedFrame[] }> {
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const env = input.environment === "staging" ? "staging" : "production";
  const rel = (input.releaseSha || "").trim().slice(0, 64);
  const errType = scrubText((input.errorType || "Error").trim()).slice(0, 120) || "Error";
  const msgScrubbed = scrubText((input.message || "Unhandled error").trim()).slice(0, 500);
  const stackScrubbed = scrubText((input.stack || "").trim()).slice(0, 8000);
  const routePath = scrubText((input.routePath || "/").trim()).slice(0, 160) || "/";

  const mapCache = new Map<string, SourceMapV3>();
  if (pool && rel) {
    const mapsRes = await pool.query<{ artifact_path: string; gzip_payload: Buffer }>(
      `SELECT artifact_path, gzip_payload FROM release_sourcemaps WHERE system_slug = $1 AND release_sha = $2 LIMIT 40`,
      [slug, rel]
    );
    for (const r of mapsRes.rows) {
      try {
        const raw = gunzipSync(r.gzip_payload, { maxOutputLength: MAX_SOURCEMAP_RAW_BYTES });
        const parsed = JSON.parse(raw.toString("utf8")) as SourceMapV3;
        mapCache.set(r.artifact_path, parsed);
        const base = r.artifact_path.split("/").pop();
        if (base && !mapCache.has(base)) mapCache.set(base, parsed);
      } catch {
        // Ignore invalid stored map
      }
    }
  }

  const frames = parseAndSymbolicateStack(stackScrubbed, (mapPathHint) => {
    if (mapCache.has(mapPathHint)) return mapCache.get(mapPathHint)!;
    const base = mapPathHint.split("/").pop() || "";
    return mapCache.get(base) || null;
  });

  const fp = computeErrorFingerprint(errType, msgScrubbed, frames);

  if (pool) {
    await pool.query(
      `INSERT INTO rum_error_events
         (tenant_id, system_slug, environment, release_sha, error_fingerprint, error_type, message_scrubbed, route_path, stack_scrubbed, symbolicated_frames, occurrences, first_seen_at, last_seen_at)
       VALUES (app_active_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 1, NOW(), NOW())
       ON CONFLICT (tenant_id, system_slug, environment, release_sha, error_fingerprint) DO UPDATE SET
         occurrences = rum_error_events.occurrences + 1,
         last_seen_at = NOW(),
         symbolicated_frames = CASE
           WHEN jsonb_array_length(EXCLUDED.symbolicated_frames) > 0 THEN EXCLUDED.symbolicated_frames
           ELSE rum_error_events.symbolicated_frames
         END`,
      [slug, env, rel, fp, errType, msgScrubbed, routePath, stackScrubbed, JSON.stringify(frames)]
    );
  }

  return { errorFingerprint: fp, symbolicatedFrames: frames };
}
