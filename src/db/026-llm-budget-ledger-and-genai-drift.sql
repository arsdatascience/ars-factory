-- 026-llm-budget-ledger-and-genai-drift.sql
-- Etapa 3: Transactional LLM Token Budget Ledger, Multi-Provider Router Telemetry & GenAI/Qdrant Drift Detection

-- 1. Per-System / Per-Incident Token Budget Accounts with Hard Overcommit Constraint (E10 / GAP-001)
CREATE TABLE IF NOT EXISTS llm_budget_accounts (
  scope_key VARCHAR(96) PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  token_limit BIGINT NOT NULL DEFAULT 150000 CHECK (token_limit >= 0),
  tokens_reserved BIGINT NOT NULL DEFAULT 0 CHECK (tokens_reserved >= 0),
  tokens_consumed BIGINT NOT NULL DEFAULT 0 CHECK (tokens_consumed >= 0),
  usd_limit NUMERIC(12,4) NOT NULL DEFAULT 10.0000 CHECK (usd_limit >= 0),
  usd_consumed NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK (usd_consumed >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_llm_budget_no_overcommit CHECK (tokens_reserved + tokens_consumed <= token_limit)
);

CREATE INDEX IF NOT EXISTS idx_llm_budget_acc_sys ON llm_budget_accounts(system_slug);

-- Seed default budget accounts for all 12 canonical systems
INSERT INTO llm_budget_accounts (scope_key, system_slug, token_limit, usd_limit)
SELECT 'system:' || slug, slug, 250000, 15.0000
FROM systems
ON CONFLICT (scope_key) DO NOTHING;

-- 2. Idempotent Per-Attempt Budget Reservations & Latency/Price Audit Ledger (E10 / GAP-006)
CREATE TABLE IF NOT EXISTS llm_budget_reservations (
  idempotency_key VARCHAR(128) PRIMARY KEY,
  scope_key VARCHAR(96) NOT NULL REFERENCES llm_budget_accounts(scope_key) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  incident_id BIGINT REFERENCES incidents(id) ON DELETE SET NULL,
  tier VARCHAR(32) NOT NULL CHECK (tier IN ('tier_1_fast', 'tier_2_reasoning')),
  provider VARCHAR(48) NOT NULL,
  model VARCHAR(96) NOT NULL,
  price_version VARCHAR(32) NOT NULL DEFAULT '2026-12-v1',
  reserved_tokens INTEGER NOT NULL CHECK (reserved_tokens > 0),
  actual_prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (actual_prompt_tokens >= 0),
  actual_completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (actual_completion_tokens >= 0),
  reserved_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK (reserved_cost_usd >= 0),
  actual_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK (actual_cost_usd >= 0),
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  status VARCHAR(32) NOT NULL CHECK (status IN (
    'reserved',
    'reconciled',
    'reconciled_invalid_schema',
    'pending_timeout',
    'released'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reconciled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_llm_res_scope ON llm_budget_reservations(scope_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_llm_res_sys ON llm_budget_reservations(system_slug);
CREATE INDEX IF NOT EXISTS idx_llm_res_inc ON llm_budget_reservations(incident_id);

-- 3. GenAI & Qdrant Semantic Vector Drift Evaluations (E15 / GAP-013, GAP-014, GAP-027)
CREATE TABLE IF NOT EXISTS genai_drift_evaluations (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  environment VARCHAR(32) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  collection_name VARCHAR(120) NOT NULL,
  embedding_model VARCHAR(120) NOT NULL,
  vector_dim INTEGER NOT NULL CHECK (vector_dim > 0 AND vector_dim <= 8192),
  index_version VARCHAR(64) NOT NULL DEFAULT 'v1',
  sample_count INTEGER NOT NULL DEFAULT 0 CHECK (sample_count >= 0),
  p95_ttft_ms INTEGER CHECK (p95_ttft_ms IS NULL OR p95_ttft_ms >= 0),
  avg_eval_score NUMERIC(6,4) CHECK (avg_eval_score IS NULL OR (avg_eval_score >= 0 AND avg_eval_score <= 1)),
  cosine_drift_score NUMERIC(6,4) CHECK (cosine_drift_score IS NULL OR (cosine_drift_score >= 0 AND cosine_drift_score <= 2)),
  classification VARCHAR(32) NOT NULL CHECK (classification IN (
    'healthy',
    'low_eval',
    'vector_drift',
    'low_eval_and_drift',
    'incompatible_baseline',
    'insufficient_samples'
  )),
  detail VARCHAR(400) NOT NULL DEFAULT '',
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_genai_drift_sys_time ON genai_drift_evaluations(system_slug, evaluated_at DESC);

-- 4. Apply Fail-Closed RLS Policies
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['llm_budget_accounts', 'llm_budget_reservations', 'genai_drift_evaluations']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = current_schema() AND tablename = tbl AND policyname = 'rls_system_scope_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY rls_system_scope_isolation ON %I FOR ALL USING (app_scope_allows(system_slug)) WITH CHECK (app_scope_allows(system_slug))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
