import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";

export type DriftClassification =
  | "healthy"
  | "low_eval"
  | "vector_drift"
  | "low_eval_and_drift"
  | "incompatible_baseline"
  | "insufficient_samples";

export interface VectorCohortMetadata {
  embeddingModel: string;
  vectorDim: number;
  indexVersion: string;
}

export interface EmbeddedSamplePoint {
  systemSlug: string;
  environment: "production" | "staging";
  timestampIso: string;
  vector: number[];
  evalScore?: number | null;
  ttftMs?: number | null;
}

export interface DriftEvaluationResult {
  systemSlug: string;
  environment: "production" | "staging";
  collectionName: string;
  embeddingModel: string;
  vectorDim: number;
  indexVersion: string;
  sampleCount: number;
  p95TtftMs: number | null;
  avgEvalScore: number | null;
  cosineDriftScore: number | null;
  classification: DriftClassification;
  detail: string;
}

export interface DriftThresholds {
  minSamples?: number;
  maxHealthyCosineDrift?: number; // Default 0.18 (cosine distance 1 - cos_sim)
  minHealthyEvalScore?: number;   // Default 0.75
}

function computeCentroid(vectors: number[][], dim: number): number[] {
  const sum = new Array<number>(dim).fill(0);
  for (const vec of vectors) {
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i];
    }
  }
  const n = vectors.length;
  for (let i = 0; i < dim; i++) sum[i] /= n;
  return sum;
}

function cosineDistance(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 1e-12) return 1;
  const sim = Math.max(-1, Math.min(1, dot / denom));
  return Number((1 - sim).toFixed(6));
}

function quantileP95(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Math.round(sorted[idx]);
}

/**
 * Evaluates GenAI RAG quality & semantic vector drift while enforcing Observability-V2 E15 / GAP-013 / GAP-014 invariants:
 * 1. Never compares vectors from incompatible embedding models, vector dimensions, or index versions (`incompatible_baseline`).
 * 2. Strictly filters out cross-system, cross-environment, and out-of-window samples.
 * 3. Separates prompt/answer `low_eval` degradation from semantic embedding `vector_drift`.
 */
export function evaluateRagCohortDrift(input: {
  systemSlug: string;
  environment?: "production" | "staging";
  collectionName: string;
  baselineMeta: VectorCohortMetadata;
  currentMeta: VectorCohortMetadata;
  baselineSamples: EmbeddedSamplePoint[];
  currentSamples: EmbeddedSamplePoint[];
  windowStartIso: string;
  windowEndIso: string;
  thresholds?: DriftThresholds;
}): DriftEvaluationResult {
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const env = input.environment === "staging" ? "staging" : "production";
  const minSamples = input.thresholds?.minSamples ?? 5;
  const driftThreshold = input.thresholds?.maxHealthyCosineDrift ?? 0.18;
  const evalThreshold = input.thresholds?.minHealthyEvalScore ?? 0.75;

  // Invariant 1 (GAP-013 / GAP-014): Check embedding model, dynamic vectorDim, and index compatibility upfront
  if (
    input.baselineMeta.embeddingModel !== input.currentMeta.embeddingModel ||
    input.baselineMeta.vectorDim !== input.currentMeta.vectorDim ||
    input.baselineMeta.indexVersion !== input.currentMeta.indexVersion ||
    input.currentMeta.vectorDim <= 0
  ) {
    return {
      systemSlug: slug,
      environment: env,
      collectionName: input.collectionName,
      embeddingModel: input.currentMeta.embeddingModel,
      vectorDim: Math.max(1, input.currentMeta.vectorDim),
      indexVersion: input.currentMeta.indexVersion,
      sampleCount: 0,
      p95TtftMs: null,
      avgEvalScore: null,
      cosineDriftScore: null,
      classification: "incompatible_baseline",
      detail: `Baseline incompatível (${input.baselineMeta.embeddingModel}/${input.baselineMeta.vectorDim}d/${input.baselineMeta.indexVersion} vs ${input.currentMeta.embeddingModel}/${input.currentMeta.vectorDim}d/${input.currentMeta.indexVersion}).`
    };
  }

  const dim = input.currentMeta.vectorDim;
  const startMs = Date.parse(input.windowStartIso);
  const endMs = Date.parse(input.windowEndIso);

  // Invariant 2: Filter strictly by systemSlug, environment, exact vector length, and UTC window [start, end)
  const validBaseline = input.baselineSamples.filter(
    (s) => normalizeCanonicalSystemSlug(s.systemSlug) === slug && s.environment === env && s.vector.length === dim
  );
  const validCurrent = input.currentSamples.filter((s) => {
    const ts = Date.parse(s.timestampIso);
    return (
      normalizeCanonicalSystemSlug(s.systemSlug) === slug &&
      s.environment === env &&
      s.vector.length === dim &&
      Number.isFinite(ts) &&
      ts >= startMs &&
      ts < endMs
    );
  });

  if (validBaseline.length < minSamples || validCurrent.length < minSamples) {
    return {
      systemSlug: slug,
      environment: env,
      collectionName: input.collectionName,
      embeddingModel: input.currentMeta.embeddingModel,
      vectorDim: dim,
      indexVersion: input.currentMeta.indexVersion,
      sampleCount: validCurrent.length,
      p95TtftMs: null,
      avgEvalScore: null,
      cosineDriftScore: null,
      classification: "insufficient_samples",
      detail: `Amostras insuficientes na janela (baseline=${validBaseline.length}, atual=${validCurrent.length}, mínimo=${minSamples}).`
    };
  }

  const baseCentroid = computeCentroid(
    validBaseline.map((s) => s.vector),
    dim
  );
  const currCentroid = computeCentroid(
    validCurrent.map((s) => s.vector),
    dim
  );
  const driftScore = cosineDistance(baseCentroid, currCentroid);

  const evalScores = validCurrent
    .map((s) => s.evalScore)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const avgEval = evalScores.length
    ? Number((evalScores.reduce((a, b) => a + b, 0) / evalScores.length).toFixed(4))
    : null;

  const ttfts = validCurrent
    .map((s) => s.ttftMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
  const p95Ttft = quantileP95(ttfts);

  const hasDrift = driftScore >= driftThreshold;
  const hasLowEval = avgEval !== null && avgEval < evalThreshold;

  let classification: DriftClassification = "healthy";
  if (hasDrift && hasLowEval) classification = "low_eval_and_drift";
  else if (hasDrift) classification = "vector_drift";
  else if (hasLowEval) classification = "low_eval";

  const detail = `cosine_drift=${driftScore.toFixed(4)} (limiar=${driftThreshold}), avg_eval=${
    avgEval !== null ? avgEval.toFixed(3) : "n/a"
  } (limiar=${evalThreshold}), amostras=${validCurrent.length}`;

  return {
    systemSlug: slug,
    environment: env,
    collectionName: input.collectionName,
    embeddingModel: input.currentMeta.embeddingModel,
    vectorDim: dim,
    indexVersion: input.currentMeta.indexVersion,
    sampleCount: validCurrent.length,
    p95TtftMs: p95Ttft,
    avgEvalScore: avgEval,
    cosineDriftScore: driftScore,
    classification,
    detail
  };
}

/**
 * Primary vector storage backend: native PostgreSQL `pgvector` (`rag_vector_samples` with FORCE RLS).
 * Stores `embedding_json` universally and native `vector` column when extension `vector` is installed.
 */
export async function ingestPgVectorSample(input: {
  tenantId?: string;
  systemSlug: string;
  environment?: "production" | "staging";
  collectionName: string;
  embeddingModel: string;
  indexVersion?: string;
  vector: number[];
  evalScore?: number | null;
  ttftMs?: number | null;
  metadata?: Record<string, unknown>;
}): Promise<{ id: number; pgvectorNative: boolean }> {
  if (!pool) throw new Error("Database unavailable");
  const tenantId = input.tenantId || FOUNDER_TENANT_ID;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const env = input.environment === "staging" ? "staging" : "production";
  if (!Array.isArray(input.vector) || input.vector.length === 0 || input.vector.length > 4096) {
    throw new Error("Invalid embedding vector dimensions");
  }
  const vecLit = `[${input.vector.map((v) => Number(v)).join(",")}]`;
  const hasExt = await pool.query<{ installed: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS installed`
  );
  const pgvectorNative = Boolean(hasExt.rows[0]?.installed);

  const res = pgvectorNative
    ? await pool.query<{ id: string }>(
        `INSERT INTO rag_vector_samples
           (tenant_id, system_slug, environment, collection_name, embedding_model, vector_dim, index_version,
            embedding_json, embedding, eval_score, ttft_ms, metadata)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::vector, $10, $11, $12::jsonb)
         RETURNING id::text`,
        [
          tenantId,
          slug,
          env,
          input.collectionName.slice(0, 120),
          input.embeddingModel.slice(0, 120),
          input.vector.length,
          (input.indexVersion || "v1").slice(0, 32),
          JSON.stringify(input.vector),
          vecLit,
          input.evalScore ?? null,
          input.ttftMs !== undefined && input.ttftMs !== null ? Math.max(0, Math.round(input.ttftMs)) : null,
          JSON.stringify(input.metadata || {})
        ]
      )
    : await pool.query<{ id: string }>(
        `INSERT INTO rag_vector_samples
           (tenant_id, system_slug, environment, collection_name, embedding_model, vector_dim, index_version,
            embedding_json, eval_score, ttft_ms, metadata)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb)
         RETURNING id::text`,
        [
          tenantId,
          slug,
          env,
          input.collectionName.slice(0, 120),
          input.embeddingModel.slice(0, 120),
          input.vector.length,
          (input.indexVersion || "v1").slice(0, 32),
          JSON.stringify(input.vector),
          input.evalScore ?? null,
          input.ttftMs !== undefined && input.ttftMs !== null ? Math.max(0, Math.round(input.ttftMs)) : null,
          JSON.stringify(input.metadata || {})
        ]
      );

  return { id: Number(res.rows[0].id), pgvectorNative };
}

export async function queryPgVectorTelemetrySamples(input: {
  tenantId?: string;
  systemSlug: string;
  environment: "production" | "staging";
  collectionName: string;
  windowStartIso: string;
  windowEndIso: string;
  limit?: number;
}): Promise<EmbeddedSamplePoint[]> {
  if (!pool) return [];
  const tenantId = input.tenantId || FOUNDER_TENANT_ID;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const limit = Math.max(10, Math.min(500, input.limit ?? 200));

  const res = await pool.query<{
    system_slug: string;
    environment: string;
    recorded_at: string;
    embedding_json: number[];
    eval_score: string | null;
    ttft_ms: number | null;
  }>(
    `SELECT system_slug, environment, recorded_at::text, embedding_json, eval_score::text, ttft_ms
     FROM rag_vector_samples
     WHERE tenant_id = $1::uuid
       AND system_slug = $2
       AND environment = $3
       AND collection_name = $4
       AND recorded_at >= $5::timestamptz
       AND recorded_at < $6::timestamptz
     ORDER BY recorded_at DESC
     LIMIT $7`,
    [tenantId, slug, input.environment, input.collectionName, input.windowStartIso, input.windowEndIso, limit]
  );

  return res.rows.map((r) => ({
    systemSlug: r.system_slug,
    environment: r.environment === "staging" ? "staging" : "production",
    timestampIso: new Date(r.recorded_at).toISOString(),
    vector: Array.isArray(r.embedding_json) ? r.embedding_json.map(Number) : [],
    evalScore: r.eval_score !== null ? Number(r.eval_score) : null,
    ttftMs: r.ttft_ms !== null ? Number(r.ttft_ms) : null
  }));
}

/**
 * @deprecated Legacy Qdrant adapter retained strictly for backward-compatible unit tests.
 * Production vector drift uses `pgvector` (`ingestPgVectorSample` / `queryPgVectorTelemetrySamples`).
 */
export async function scrollQdrantTelemetrySamples(input: {
  qdrantBaseUrl: string;
  apiKey?: string;
  collectionName: string;
  systemSlug: string;
  environment: "production" | "staging";
  windowStartIso: string;
  windowEndIso: string;
  pageSize?: number;
  maxPages?: number;
  fetchFn?: typeof fetch;
}): Promise<EmbeddedSamplePoint[]> {
  const httpFetch = input.fetchFn || fetch;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const base = input.qdrantBaseUrl.replace(/\/+$/, "");
  const limit = Math.max(10, Math.min(100, input.pageSize ?? 50));
  const maxPages = Math.max(1, Math.min(10, input.maxPages ?? 4));

  const samples: EmbeddedSamplePoint[] = [];
  let offset: string | number | null = null;

  for (let page = 0; page < maxPages; page++) {
    const body: Record<string, unknown> = {
      limit,
      with_payload: true,
      with_vector: true,
      ...(offset !== null ? { offset } : {}),
      filter: {
        must: [
          { key: "system_slug", match: { value: slug } },
          { key: "environment", match: { value: input.environment } },
          {
            key: "timestamp",
            range: {
              gte: input.windowStartIso,
              lt: input.windowEndIso
            }
          }
        ]
      }
    };

    const resp = await httpFetch(
      `${base}/collections/${encodeURIComponent(input.collectionName)}/points/scroll`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(input.apiKey ? { "api-key": input.apiKey } : {})
        },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!resp.ok) {
      throw new Error(`Qdrant scroll returned HTTP ${resp.status}`);
    }

    const parsed = (await resp.json()) as {
      result?: {
        points?: Array<{ vector?: number[]; payload?: Record<string, unknown> }>;
        next_page_offset?: string | number | null;
      };
    };

    const pts = parsed.result?.points || [];
    for (const pt of pts) {
      if (!Array.isArray(pt.vector)) continue;
      const pl = pt.payload || {};
      samples.push({
        systemSlug: String(pl.system_slug || slug),
        environment: pl.environment === "staging" ? "staging" : "production",
        timestampIso: String(pl.timestamp || input.windowStartIso),
        vector: pt.vector,
        evalScore: typeof pl.eval_score === "number" ? pl.eval_score : null,
        ttftMs: typeof pl.ttft_ms === "number" ? pl.ttft_ms : null
      });
    }

    offset = parsed.result?.next_page_offset ?? null;
    if (offset === null || pts.length === 0) break;
  }

  return samples;
}

export async function persistDriftEvaluation(evalRes: DriftEvaluationResult): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO genai_drift_evaluations
       (system_slug, environment, collection_name, embedding_model, vector_dim, index_version,
        sample_count, p95_ttft_ms, avg_eval_score, cosine_drift_score, classification, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      evalRes.systemSlug,
      evalRes.environment,
      evalRes.collectionName,
      evalRes.embeddingModel,
      evalRes.vectorDim,
      evalRes.indexVersion,
      evalRes.sampleCount,
      evalRes.p95TtftMs,
      evalRes.avgEvalScore,
      evalRes.cosineDriftScore,
      evalRes.classification,
      evalRes.detail.slice(0, 400)
    ]
  );
}

export async function listRecentGenAiDriftAndBudgets(): Promise<{
  available: boolean;
  budgets: Array<{
    scopeKey: string;
    systemSlug: string;
    tokenLimit: number;
    tokensReserved: number;
    tokensConsumed: number;
    usdLimit: number;
    usdConsumed: number;
  }>;
  driftEvaluations: DriftEvaluationResult[];
}> {
  if (!pool) return { available: false, budgets: [], driftEvaluations: [] };
  const [bRes, dRes] = await Promise.all([
    pool.query(
      `SELECT scope_key, system_slug, token_limit, tokens_reserved, tokens_consumed, usd_limit, usd_consumed
       FROM llm_budget_accounts
       ORDER BY tokens_consumed DESC, system_slug ASC LIMIT 30`
    ),
    pool.query(
      `SELECT system_slug, environment, collection_name, embedding_model, vector_dim, index_version,
              sample_count, p95_ttft_ms, avg_eval_score, cosine_drift_score, classification, detail
       FROM genai_drift_evaluations
       ORDER BY evaluated_at DESC LIMIT 30`
    )
  ]);

  return {
    available: true,
    budgets: bRes.rows.map((r: Record<string, unknown>) => ({
      scopeKey: String(r.scope_key),
      systemSlug: String(r.system_slug),
      tokenLimit: Number(r.token_limit),
      tokensReserved: Number(r.tokens_reserved),
      tokensConsumed: Number(r.tokens_consumed),
      usdLimit: Number(r.usd_limit),
      usdConsumed: Number(r.usd_consumed)
    })),
    driftEvaluations: dRes.rows.map((r: Record<string, unknown>) => ({
      systemSlug: String(r.system_slug),
      environment: r.environment === "staging" ? "staging" : "production",
      collectionName: String(r.collection_name),
      embeddingModel: String(r.embedding_model),
      vectorDim: Number(r.vector_dim),
      indexVersion: String(r.index_version),
      sampleCount: Number(r.sample_count),
      p95TtftMs: r.p95_ttft_ms !== null ? Number(r.p95_ttft_ms) : null,
      avgEvalScore: r.avg_eval_score !== null ? Number(r.avg_eval_score) : null,
      cosineDriftScore: r.cosine_drift_score !== null ? Number(r.cosine_drift_score) : null,
      classification: r.classification as DriftClassification,
      detail: String(r.detail || "")
    }))
  };
}
