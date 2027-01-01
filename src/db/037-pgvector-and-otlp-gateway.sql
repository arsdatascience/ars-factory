-- 037-pgvector-and-otlp-gateway.sql
-- SaaS-5: Enable native `pgvector` (replacing Qdrant), create `rag_vector_samples` & `otlp_ingest_batches`
-- with strict composite FKs `(tenant_id, system_slug)`, 100% B-tree indexed FKs, and FORCE ROW LEVEL SECURITY.

DO $$
DECLARE
  has_pgvector BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_available_extensions WHERE name = 'vector'
  ) INTO has_pgvector;

  IF has_pgvector THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS vector;
    EXCEPTION
      WHEN insufficient_privilege THEN
        NULL;
    END;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS rag_vector_samples (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  environment VARCHAR(16) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  collection_name VARCHAR(120) NOT NULL,
  embedding_model VARCHAR(120) NOT NULL,
  vector_dim INTEGER NOT NULL CHECK (vector_dim > 0 AND vector_dim <= 4096),
  index_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  embedding_json JSONB NOT NULL,
  eval_score NUMERIC(5, 4) CHECK (eval_score IS NULL OR (eval_score >= 0 AND eval_score <= 1)),
  ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_rag_vector_samples_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- Attach native pgvector column when extension `vector` is installed (EVEO PostgreSQL 16 has pgvector 0.8.7)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
    EXECUTE 'ALTER TABLE rag_vector_samples ADD COLUMN IF NOT EXISTS embedding vector';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rag_vec_tnt_sys ON rag_vector_samples(tenant_id, system_slug, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_rag_vec_sys ON rag_vector_samples(system_slug);
CREATE INDEX IF NOT EXISTS idx_rag_vec_cohort ON rag_vector_samples(tenant_id, system_slug, environment, collection_name, recorded_at DESC);

CREATE TABLE IF NOT EXISTS otlp_ingest_batches (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  signal_type VARCHAR(16) NOT NULL CHECK (signal_type IN ('traces', 'logs', 'metrics')),
  accepted_items INTEGER NOT NULL DEFAULT 0 CHECK (accepted_items >= 0),
  scrubbed_pii_count INTEGER NOT NULL DEFAULT 0 CHECK (scrubbed_pii_count >= 0),
  byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  forwarded BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otlp_batches_tnt_time ON otlp_ingest_batches(tenant_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_otlp_batches_signal ON otlp_ingest_batches(tenant_id, signal_type, received_at DESC);

-- Fail-closed FORCE ROW LEVEL SECURITY on SaaS-5 tables
ALTER TABLE rag_vector_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag_vector_samples FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_system_scope_isolation ON rag_vector_samples;
CREATE POLICY rls_system_scope_isolation ON rag_vector_samples
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, system_slug))
  WITH CHECK (app_tenant_scope_allows(tenant_id, system_slug));

ALTER TABLE otlp_ingest_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE otlp_ingest_batches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON otlp_ingest_batches;
CREATE POLICY rls_tenant_isolation ON otlp_ingest_batches
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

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
