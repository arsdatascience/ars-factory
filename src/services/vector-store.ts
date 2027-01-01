import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";

export const SUPPORTED_VECTOR_DIMS = [768, 1536, 3072] as const;
export type SupportedVectorDim = (typeof SUPPORTED_VECTOR_DIMS)[number];
export type RagSourceType = "incident" | "evidence" | "runbook" | "log_cluster" | "deploy_diff" | "doc_chunk";

export class VectorDimensionMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VectorDimensionMismatchError";
  }
}

export interface VectorCapabilities {
  pgvectorEnabled: boolean;
  vectorscaleEnabled: boolean;
  pgTrgmEnabled: boolean;
  strategies: Record<string, string>;
}

export interface RagEmbeddingModelRecord {
  id: number;
  tenantId: string;
  systemSlug: string;
  embeddingModel: string;
  vectorDim: SupportedVectorDim;
  indexVersion: string;
  metric: "cosine";
  baselineSampleCount: number;
}

export interface HybridSearchHit {
  id: number;
  sourceType: RagSourceType;
  sourceKey: string;
  contentText: string;
  denseCosineScore: number;
  lexicalScore: number;
  rrfScore: number;
  evalScore: number | null;
  metadata: Record<string, unknown>;
  recordedAtIso: string;
}

export function isSupportedVectorDim(dim: number): dim is SupportedVectorDim {
  return dim === 768 || dim === 1536 || dim === 3072;
}

export function tableForVectorDim(dim: SupportedVectorDim): "rag_embeddings_768" | "rag_embeddings_1536" | "rag_embeddings_3072" {
  if (dim === 768) return "rag_embeddings_768";
  if (dim === 1536) return "rag_embeddings_1536";
  if (dim === 3072) return "rag_embeddings_3072";
  throw new VectorDimensionMismatchError(`Unsupported vector dimension: ${String(dim)}`);
}

export function assertValidVector(vector: number[], expectedDim: SupportedVectorDim): void {
  if (!Array.isArray(vector) || vector.length !== expectedDim) {
    throw new VectorDimensionMismatchError(
      `Vector dimension mismatch: expected ${expectedDim}, received ${Array.isArray(vector) ? vector.length : "non-array"}`
    );
  }
  for (let i = 0; i < vector.length; i++) {
    const v = vector[i];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new VectorDimensionMismatchError(`Vector contains non-finite value at index ${i}`);
    }
  }
}

export function computeExactCosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) {
    throw new VectorDimensionMismatchError(`Cannot compare vectors of different lengths (${a.length} vs ${b.length})`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Pure Reciprocal Rank Fusion (RRF) combining dense vector similarity ranking with lexical BM25/TSVector ranking.
 * Critical for observability accuracy where exact error codes (`42P01`, `ECONNRESET`) must rank alongside semantics.
 */
export function computeReciprocalRankFusion<T extends { id: number }>(
  denseRanked: Array<{ item: T; score: number }>,
  lexicalRanked: Array<{ item: T; score: number }>,
  k = 60
): Array<{ item: T; denseScore: number; lexicalScore: number; rrfScore: number }> {
  const map = new Map<number, { item: T; denseScore: number; lexicalScore: number; rrfScore: number }>();

  denseRanked.forEach((entry, idx) => {
    const prev = map.get(entry.item.id) || { item: entry.item, denseScore: 0, lexicalScore: 0, rrfScore: 0 };
    prev.denseScore = entry.score;
    prev.rrfScore += 1 / (k + idx + 1);
    map.set(entry.item.id, prev);
  });

  lexicalRanked.forEach((entry, idx) => {
    const prev = map.get(entry.item.id) || { item: entry.item, denseScore: 0, lexicalScore: 0, rrfScore: 0 };
    prev.lexicalScore = entry.score;
    prev.rrfScore += 1 / (k + idx + 1);
    map.set(entry.item.id, prev);
  });

  return Array.from(map.values()).sort((a, b) =>
    b.rrfScore !== a.rrfScore ? b.rrfScore - a.rrfScore : b.denseScore - a.denseScore
  );
}

export async function getVectorCapabilities(): Promise<VectorCapabilities> {
  if (!pool) {
    return {
      pgvectorEnabled: false,
      vectorscaleEnabled: false,
      pgTrgmEnabled: false,
      strategies: { "768": "unavailable", "1536": "unavailable", "3072": "unavailable" }
    };
  }
  const res = await pool.query<{ extname: string }>(
    `SELECT extname FROM pg_extension WHERE extname IN ('vector', 'vectorscale', 'pg_trgm')`
  );
  const installed = new Set(res.rows.map((r) => r.extname));
  const pgvectorEnabled = installed.has("vector");
  const vectorscaleEnabled = installed.has("vectorscale");
  const pgTrgmEnabled = installed.has("pg_trgm");

  return {
    pgvectorEnabled,
    vectorscaleEnabled,
    pgTrgmEnabled,
    strategies: {
      "768": pgvectorEnabled ? (vectorscaleEnabled ? "diskann_float32_rerank" : "hnsw_float32_rerank") : "json_exact_float32",
      "1536": pgvectorEnabled ? (vectorscaleEnabled ? "diskann_float32_rerank" : "hnsw_float32_rerank") : "json_exact_float32",
      "3072": pgvectorEnabled ? "halfvec_hnsw_float32_exact_rerank" : "json_exact_float32"
    }
  };
}

export async function upsertRagEmbeddingModel(input: {
  tenantId?: string;
  systemSlug: string;
  embeddingModel: string;
  vectorDim: number;
  indexVersion?: string;
}): Promise<RagEmbeddingModelRecord> {
  if (!pool) throw new Error("Database unavailable");
  if (!isSupportedVectorDim(input.vectorDim)) {
    throw new VectorDimensionMismatchError(`Unsupported vector_dim=${input.vectorDim}. Allowed: 768, 1536, 3072`);
  }
  const tenantId = input.tenantId || FOUNDER_TENANT_ID;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const modelName = input.embeddingModel.trim().slice(0, 120);
  const indexVersion = (input.indexVersion || "v1").trim().slice(0, 32);
  if (!modelName) throw new Error("embeddingModel is required");

  const res = await pool.query<{
    id: string;
    tenant_id: string;
    system_slug: string;
    embedding_model: string;
    vector_dim: number;
    index_version: string;
    metric: string;
    baseline_sample_count: number;
  }>(
    `INSERT INTO rag_embedding_models (tenant_id, system_slug, embedding_model, vector_dim, index_version, metric)
     VALUES ($1::uuid, $2, $3, $4, $5, 'cosine')
     ON CONFLICT (tenant_id, system_slug, embedding_model, index_version)
     DO UPDATE SET updated_at = NOW(), active = TRUE
     RETURNING id::text, tenant_id::text, system_slug, embedding_model, vector_dim, index_version, metric, baseline_sample_count`,
    [tenantId, slug, modelName, input.vectorDim, indexVersion]
  );

  const row = res.rows[0];
  if (row.vector_dim !== input.vectorDim) {
    throw new VectorDimensionMismatchError(
      `Model '${modelName}' (${indexVersion}) is locked to dim=${row.vector_dim}, cannot use dim=${input.vectorDim}`
    );
  }
  return {
    id: Number(row.id),
    tenantId: row.tenant_id,
    systemSlug: row.system_slug,
    embeddingModel: row.embedding_model,
    vectorDim: row.vector_dim as SupportedVectorDim,
    indexVersion: row.index_version,
    metric: "cosine",
    baselineSampleCount: Number(row.baseline_sample_count)
  };
}

export async function ingestTypedVectorEmbedding(input: {
  tenantId?: string;
  systemSlug: string;
  environment?: "production" | "staging";
  model: RagEmbeddingModelRecord;
  sourceType: RagSourceType;
  sourceKey: string;
  contentText: string;
  vector: number[];
  evalScore?: number | null;
  ttftMs?: number | null;
  metadata?: Record<string, unknown>;
}): Promise<{ id: number; tableName: string; indexedNative: boolean }> {
  if (!pool) throw new Error("Database unavailable");
  const tenantId = input.tenantId || input.model.tenantId || FOUNDER_TENANT_ID;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  assertValidVector(input.vector, input.model.vectorDim);
  const tableName = tableForVectorDim(input.model.vectorDim);
  const env = input.environment === "staging" ? "staging" : "production";

  const caps = await getVectorCapabilities();
  const vecLit = `[${input.vector.join(",")}]`;
  const params = [
    tenantId,
    slug,
    env,
    input.model.id,
    input.sourceType,
    input.sourceKey.slice(0, 160),
    input.contentText.slice(0, 24_000),
    JSON.stringify(input.vector),
    input.evalScore ?? null,
    input.ttftMs !== undefined && input.ttftMs !== null ? Math.max(0, Math.round(input.ttftMs)) : null,
    JSON.stringify(input.metadata || {})
  ];

  const res = caps.pgvectorEnabled
    ? await pool.query<{ id: string }>(
        `INSERT INTO ${tableName}
           (tenant_id, system_slug, environment, model_id, source_type, source_key, content_text,
            embedding_json, embedding, eval_score, ttft_ms, metadata)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $12::vector, $9, $10, $11::jsonb)
         ON CONFLICT (tenant_id, model_id, source_type, source_key)
         DO UPDATE SET
           content_text = EXCLUDED.content_text,
           embedding_json = EXCLUDED.embedding_json,
           embedding = EXCLUDED.embedding,
           eval_score = EXCLUDED.eval_score,
           ttft_ms = EXCLUDED.ttft_ms,
           metadata = EXCLUDED.metadata,
           recorded_at = NOW()
         RETURNING id::text`,
        [...params, vecLit]
      )
    : await pool.query<{ id: string }>(
        `INSERT INTO ${tableName}
           (tenant_id, system_slug, environment, model_id, source_type, source_key, content_text,
            embedding_json, eval_score, ttft_ms, metadata)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb)
         ON CONFLICT (tenant_id, model_id, source_type, source_key)
         DO UPDATE SET
           content_text = EXCLUDED.content_text,
           embedding_json = EXCLUDED.embedding_json,
           eval_score = EXCLUDED.eval_score,
           ttft_ms = EXCLUDED.ttft_ms,
           metadata = EXCLUDED.metadata,
           recorded_at = NOW()
         RETURNING id::text`,
        params
      );

  return { id: Number(res.rows[0].id), tableName, indexedNative: caps.pgvectorEnabled };
}

/**
 * Gold-standard Hybrid Search:
 * 1. Candidate fetch via native ANN index (`DiskANN` on 768/1536, `halfvec(3072)` expression HNSW on 3072).
 * 2. Exact `float32` cosine re-ranking on the top-100 candidate window for full surgical precision.
 * 3. Lexical `tsvector` ranking combined via Reciprocal Rank Fusion (RRF).
 */
export async function hybridVectorSearch(input: {
  tenantId?: string;
  systemSlug: string;
  environment?: "production" | "staging";
  model: RagEmbeddingModelRecord;
  queryVector: number[];
  queryText?: string;
  limit?: number;
  candidateLimit?: number;
}): Promise<{ strategy: string; hits: HybridSearchHit[] }> {
  if (!pool) return { strategy: "unavailable", hits: [] };
  const tenantId = input.tenantId || input.model.tenantId || FOUNDER_TENANT_ID;
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const env = input.environment === "staging" ? "staging" : "production";
  assertValidVector(input.queryVector, input.model.vectorDim);

  const tableName = tableForVectorDim(input.model.vectorDim);
  const limit = Math.max(1, Math.min(50, input.limit ?? 10));
  const candidateLimit = Math.max(limit, Math.min(200, input.candidateLimit ?? 100));
  const caps = await getVectorCapabilities();
  const qText = (input.queryText || "").trim();

  type RawRow = {
    id: string;
    source_type: RagSourceType;
    source_key: string;
    content_text: string;
    embedding_json: number[];
    eval_score: string | null;
    metadata: Record<string, unknown>;
    recorded_at: string;
    lex_score?: number | null;
  };

  let denseRows: RawRow[] = [];
  if (caps.pgvectorEnabled) {
    const vecLit = `[${input.queryVector.join(",")}]`;
    const orderExpr =
      input.model.vectorDim === 3072
        ? `(embedding::halfvec(3072)) <=> $5::halfvec(3072)`
        : `embedding <=> $5::vector`;
    const res = await pool.query<RawRow>(
      `SELECT id::text, source_type, source_key, content_text, embedding_json, eval_score::text, metadata, recorded_at::text
       FROM ${tableName}
       WHERE tenant_id = $1::uuid AND system_slug = $2 AND environment = $3 AND model_id = $4 AND embedding IS NOT NULL
       ORDER BY ${orderExpr} ASC
       LIMIT $6`,
      [tenantId, slug, env, input.model.id, vecLit, candidateLimit]
    );
    denseRows = res.rows;
  } else {
    const res = await pool.query<RawRow>(
      `SELECT id::text, source_type, source_key, content_text, embedding_json, eval_score::text, metadata, recorded_at::text
       FROM ${tableName}
       WHERE tenant_id = $1::uuid AND system_slug = $2 AND environment = $3 AND model_id = $4
       ORDER BY recorded_at DESC
       LIMIT $5`,
      [tenantId, slug, env, input.model.id, candidateLimit]
    );
    denseRows = res.rows;
  }

  let lexRows: RawRow[] = [];
  if (qText.length > 0) {
    const lexRes = await pool.query<RawRow>(
      `SELECT id::text, source_type, source_key, content_text, embedding_json, eval_score::text, metadata, recorded_at::text,
              ts_rank_cd(search_tsv, plainto_tsquery('simple', $5))::float8 AS lex_score
       FROM ${tableName}
       WHERE tenant_id = $1::uuid AND system_slug = $2 AND environment = $3 AND model_id = $4
         AND search_tsv @@ plainto_tsquery('simple', $5)
       ORDER BY lex_score DESC
       LIMIT $6`,
      [tenantId, slug, env, input.model.id, qText, candidateLimit]
    );
    lexRows = lexRes.rows;
  }

  const toItem = (r: RawRow) => ({
    id: Number(r.id),
    sourceType: r.source_type,
    sourceKey: r.source_key,
    contentText: r.content_text,
    evalScore: r.eval_score !== null ? Number(r.eval_score) : null,
    metadata: r.metadata || {},
    recordedAtIso: new Date(r.recorded_at).toISOString(),
    embeddingJson: Array.isArray(r.embedding_json) ? r.embedding_json.map(Number) : []
  });

  // Exact float32 cosine re-ranking on retrieved candidates
  const denseRanked = denseRows
    .map((r) => {
      const item = toItem(r);
      const score = item.embeddingJson.length === input.model.vectorDim
        ? computeExactCosineSimilarity(input.queryVector, item.embeddingJson)
        : 0;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  const lexRanked = lexRows.map((r) => ({
    item: toItem(r),
    score: Number(r.lex_score ?? 0)
  }));

  const fused = computeReciprocalRankFusion(denseRanked, lexRanked, 60).slice(0, limit);
  return {
    strategy: caps.strategies[String(input.model.vectorDim)] || "json_exact_float32",
    hits: fused.map((f) => ({
      id: f.item.id,
      sourceType: f.item.sourceType,
      sourceKey: f.item.sourceKey,
      contentText: f.item.contentText,
      denseCosineScore: Number(f.denseScore.toFixed(6)),
      lexicalScore: Number(f.lexicalScore.toFixed(6)),
      rrfScore: Number(f.rrfScore.toFixed(6)),
      evalScore: f.item.evalScore,
      metadata: f.item.metadata,
      recordedAtIso: f.item.recordedAtIso
    }))
  };
}
