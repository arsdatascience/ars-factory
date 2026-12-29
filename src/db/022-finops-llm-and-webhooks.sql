-- 022-finops-llm-and-webhooks.sql
-- LLM Token Cost Tracking for FinOps 360°

CREATE TABLE IF NOT EXISTS finops_llm_usage (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  provider VARCHAR(48) NOT NULL,
  model VARCHAR(80) NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  cost_brl NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (cost_brl >= 0),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finops_llm_sys_time ON finops_llm_usage(system_slug, recorded_at DESC);
