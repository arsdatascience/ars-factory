import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requireOperator } from "../auth.js";
import { pool } from "../db/index.js";
import {
  ingestScrubbedErrorEvent,
  MAX_SOURCEMAP_GZIP_BYTES,
  registerDeployMarker,
  storeReleaseSourceMap
} from "../services/release-symbolicator.js";

export const releaseRoutes = new Hono();

releaseRoutes.use("*", requireOperator);

const jsonLimit = bodyLimit({
  maxSize: 128 * 1024,
  onError: (c) => c.json({ error: "Payload exceeds 128 KiB" }, 413)
});

const sourcemapLimit = bodyLimit({
  maxSize: MAX_SOURCEMAP_GZIP_BYTES,
  onError: (c) => c.json({ error: "Source map exceeds 10 MiB compressed limit" }, 413)
});

releaseRoutes.get("/overview", async (c) => {
  if (!pool) return c.json({ available: false, deployMarkers: [], sourcemaps: [], recentErrors: [] });
  const [depRes, mapRes, errRes] = await Promise.all([
    pool.query(
      `SELECT system_slug, environment, commit_sha, deployment_uuid, status, branch, author, repo_url, changed_files, shallow_history, deployed_at
       FROM dora_deployment_events
       ORDER BY deployed_at DESC LIMIT 30`
    ),
    pool.query(
      `SELECT id, system_slug, release_sha, artifact_path, sha256_hex, raw_byte_size, gzip_byte_size, uploaded_at
       FROM release_sourcemaps
       ORDER BY uploaded_at DESC LIMIT 40`
    ),
    pool.query(
      `SELECT id, system_slug, environment, release_sha, error_fingerprint, error_type, message_scrubbed, route_path, symbolicated_frames, occurrences, first_seen_at, last_seen_at
       FROM rum_error_events
       ORDER BY last_seen_at DESC LIMIT 40`
    )
  ]);

  return c.json({
    available: true,
    deployMarkers: depRes.rows,
    sourcemaps: mapRes.rows,
    recentErrors: errRes.rows
  });
});

releaseRoutes.post("/deploy-marker", jsonLimit, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);

  const serviceName = String(body.service_name || body.systemSlug || "").trim();
  const commitSha = String(body.commit_sha || body.commitSha || "").trim();
  if (!serviceName || !/^[A-Za-z0-9._-]{4,64}$/.test(commitSha)) {
    return c.json({ error: "service_name and valid commit_sha are required" }, 400);
  }

  const changedFiles = Array.isArray(body.changed_files || body.changedFiles)
    ? ((body.changed_files || body.changedFiles) as unknown[]).map((x) => String(x))
    : [];

  try {
    const marker = await registerDeployMarker({
      serviceName,
      environment: typeof body.environment === "string" ? body.environment : "production",
      commitSha,
      branch: typeof body.branch === "string" ? body.branch : "",
      author: typeof body.author === "string" ? body.author : "",
      repoUrl: typeof body.repo_url === "string" ? body.repo_url : typeof body.repoUrl === "string" ? body.repoUrl : "",
      changedFiles,
      shallowHistory: Boolean(body.shallow_history ?? body.shallowHistory),
      deployedAt: typeof body.deployed_at === "string" ? body.deployed_at : undefined
    });
    return c.json({ ok: true, ...marker });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to register deploy marker" }, 400);
  }
});

releaseRoutes.post("/sourcemaps", sourcemapLimit, async (c) => {
  const service = (c.req.header("X-Obs-Service") || "").trim();
  const release = (c.req.header("X-Obs-Release") || "").trim();
  const artifactPath = (c.req.header("X-Obs-Artifact-Path") || "").trim();
  const sha256Hex = (c.req.header("X-Obs-Artifact-Sha256") || "").trim();
  const encoding = (c.req.header("Content-Encoding") || "").toLowerCase();

  if (!service || !release || !artifactPath || !sha256Hex) {
    return c.json({ error: "Missing required X-Obs-Service, X-Obs-Release, X-Obs-Artifact-Path, or X-Obs-Artifact-Sha256 headers" }, 400);
  }

  try {
    const ab = await c.req.arrayBuffer();
    const stored = await storeReleaseSourceMap({
      systemSlug: service,
      releaseSha: release,
      artifactPath,
      expectedSha256Hex: sha256Hex,
      payloadBytes: Buffer.from(ab),
      isGzipped: encoding === "gzip"
    });
    return c.json({ ok: true, ...stored });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Invalid source map upload" }, 400);
  }
});

releaseRoutes.post("/errors", jsonLimit, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);

  const systemSlug = String(body.systemSlug || body.service_name || "").trim();
  const message = String(body.message || "").trim();
  if (!systemSlug || !message) {
    return c.json({ error: "systemSlug and message are required" }, 400);
  }

  try {
    const ingested = await ingestScrubbedErrorEvent({
      systemSlug,
      environment: typeof body.environment === "string" ? body.environment : "production",
      releaseSha: typeof body.releaseSha === "string" ? body.releaseSha : typeof body.release === "string" ? body.release : "",
      errorType: typeof body.errorType === "string" ? body.errorType : "Error",
      message,
      stack: typeof body.stack === "string" ? body.stack : "",
      routePath: typeof body.routePath === "string" ? body.routePath : "/"
    });
    return c.json({ ok: true, ...ingested });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to ingest error event" }, 400);
  }
});
