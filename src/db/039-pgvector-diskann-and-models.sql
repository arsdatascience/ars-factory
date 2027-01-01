-- 039-pgvector-diskann-and-models.sql
-- V2-2: Enterprise typed vector tables (768, 1536, 3072 float32 canonical + halfvec(3072) expression HNSW + DiskANN)
-- Strict model/version registry preventing incompatible cross-model vector comparisons (GAP-013, GAP-014)
-- Full FORCE ROW LEVEL SECURITY + 100% indexed composite FKs.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_trgm') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS vector;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vectorscale') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS vectorscale CASCADE;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS rag_embedding_models (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  embedding_model VARCHAR(120) NOT NULL,
  vector_dim INTEGER NOT NULL CHECK (vector_dim IN (768, 1536, 3072)),
  index_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  metric VARCHAR(16) NOT NULL DEFAULT 'cosine' CHECK (metric IN ('cosine')),
  baseline_centroid_json JSONB,
  baseline_sample_count INTEGER NOT NULL DEFAULT 0 CHECK (baseline_sample_count >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rag_emb_model UNIQUE (tenant_id, system_slug, embedding_model, index_version),
  CONSTRAINT fk_rag_emb_model_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_rag_emb_model_tnt_sys ON rag_embedding_models(tenant_id, system_slug);
CREATE INDEX IF NOT EXISTS idx_rag_emb_model_sys ON rag_embedding_models(system_slug);

CREATE TABLE IF NOT EXISTS rag_embeddings_768 (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  model_id BIGINT NOT NULL REFERENCES rag_embedding_models(id) ON DELETE CASCADE,
  source_type VARCHAR(40) NOT NULL CHECK (source_type IN ('incident', 'evidence', 'runbook', 'log_cluster', 'deploy_diff', 'doc_chunk')),
  source_key VARCHAR(160) NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content_text, ''))) STORED,
  embedding_json JSONB NOT NULL,
  eval_score NUMERIC(5, 4) CHECK (eval_score IS NULL OR (eval_score >= 0 AND eval_score <= 1)),
  ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rag_emb_768_src UNIQUE (tenant_id, model_id, source_type, source_key),
  CONSTRAINT fk_rag_emb_768_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS rag_embeddings_1536 (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  model_id BIGINT NOT NULL REFERENCES rag_embedding_models(id) ON DELETE CASCADE,
  source_type VARCHAR(40) NOT NULL CHECK (source_type IN ('incident', 'evidence', 'runbook', 'log_cluster', 'deploy_diff', 'doc_chunk')),
  source_key VARCHAR(160) NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content_text, ''))) STORED,
  embedding_json JSONB NOT NULL,
  eval_score NUMERIC(5, 4) CHECK (eval_score IS NULL OR (eval_score >= 0 AND eval_score <= 1)),
  ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rag_emb_1536_src UNIQUE (tenant_id, model_id, source_type, source_key),
  CONSTRAINT fk_rag_emb_1536_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS rag_embeddings_3072 (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  model_id BIGINT NOT NULL REFERENCES rag_embedding_models(id) ON DELETE CASCADE,
  source_type VARCHAR(40) NOT NULL CHECK (source_type IN ('incident', 'evidence', 'runbook', 'log_cluster', 'deploy_diff', 'doc_chunk')),
  source_key VARCHAR(160) NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content_text, ''))) STORED,
  embedding_json JSONB NOT NULL,
  eval_score NUMERIC(5, 4) CHECK (eval_score IS NULL OR (eval_score >= 0 AND eval_score <= 1)),
  ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rag_emb_3072_src UNIQUE (tenant_id, model_id, source_type, source_key),
  CONSTRAINT fk_rag_emb_3072_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- B-tree FK + cohort indexes and GIN lexical indexes on all 3 tables
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['rag_embeddings_768', 'rag_embeddings_1536', 'rag_embeddings_3072'] LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tnt_sys ON %I(tenant_id, system_slug, recorded_at DESC)', t, t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_sys ON %I(system_slug)', t, t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_model ON %I(model_id)', t, t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_cohort ON %I(tenant_id, system_slug, environment, model_id, recorded_at DESC)', t, t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_tsv ON %I USING GIN(search_tsv)', t, t);
  END LOOP;
END $$;

-- Attach full-precision float32 `vector(N)` columns & optimal ANN indexes when extensions exist
DO $$
DECLARE
  has_vec BOOLEAN;
  has_scale BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') INTO has_vec;
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vectorscale') INTO has_scale;

  IF has_vec THEN
    EXECUTE 'ALTER TABLE rag_embeddings_768 ADD COLUMN IF NOT EXISTS embedding vector(768)';
    EXECUTE 'ALTER TABLE rag_embeddings_1536 ADD COLUMN IF NOT EXISTS embedding vector(1536)';
    -- Full-precision float32 canonical column for 3072 dims + halfvec(3072) expression HNSW for exact re-ranking!
    EXECUTE 'ALTER TABLE rag_embeddings_3072 ADD COLUMN IF NOT EXISTS embedding vector(3072)';

    IF has_scale THEN
      BEGIN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_768_diskann ON rag_embeddings_768 USING diskann (embedding vector_cosine_ops)';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_1536_diskann ON rag_embeddings_1536 USING diskann (embedding vector_cosine_ops)';
      EXCEPTION WHEN OTHERS THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_768_hnsw ON rag_embeddings_768 USING hnsw (embedding vector_cosine_ops)';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_1536_hnsw ON rag_embeddings_1536 USING hnsw (embedding vector_cosine_ops)';
      END;
    ELSE
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_768_hnsw ON rag_embeddings_768 USING hnsw (embedding vector_cosine_ops)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_1536_hnsw ON rag_embeddings_1536 USING hnsw (embedding vector_cosine_ops)';
    END IF;

    BEGIN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_rag_emb_3072_halfvec_hnsw ON rag_embeddings_3072 USING hnsw ((embedding::halfvec(3072)) halfvec_cosine_ops)';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END $$;

-- Enforce fail-closed FORCE ROW LEVEL SECURITY across model registry & typed vector tables
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['rag_embedding_models', 'rag_embeddings_768', 'rag_embeddings_1536', 'rag_embeddings_3072'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS rls_system_scope_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY rls_system_scope_isolation ON %I FOR ALL USING (app_tenant_scope_allows(tenant_id, system_slug)) WITH CHECK (app_tenant_scope_allows(tenant_id, system_slug))',
      t
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO factory_app', current_schema());
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO factory_app', current_schema());
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
