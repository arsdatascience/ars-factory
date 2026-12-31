-- 025-bubbleup-and-evidence-dag.sql
-- Etapa 2: Statistical BubbleUp Cohort Engine, Verifiable Evidence Artifacts & Checkpointed Causal RCA DAG

-- 1. Verifiable Evidence Store per Incident (E13 / GAP-009, GAP-010)
CREATE TABLE IF NOT EXISTS incident_evidence_artifacts (
  evidence_id UUID PRIMARY KEY,
  incident_id BIGINT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  kind VARCHAR(40) NOT NULL CHECK (kind IN (
    'prometheus_probe',
    'loki_logs',
    'deploy_marker',
    'git_diff',
    'rum_error',
    'bubbleup_cohort',
    'ebpf_alert',
    'qdrant_drift',
    'llm_telemetry'
  )),
  source_agent VARCHAR(64) NOT NULL,
  origin_key VARCHAR(160) NOT NULL,
  summary VARCHAR(400) NOT NULL,
  payload_hash CHAR(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  raw_reference JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_incident_evidence_origin UNIQUE (incident_id, origin_key, payload_hash)
);

CREATE INDEX IF NOT EXISTS idx_inc_evidence_incident ON incident_evidence_artifacts(incident_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_inc_evidence_sys ON incident_evidence_artifacts(system_slug);

-- 2. Persistent DAG Step Checkpoints (resume without re-billing completed steps — E13)
CREATE TABLE IF NOT EXISTS incident_dag_checkpoints (
  id BIGSERIAL PRIMARY KEY,
  incident_id BIGINT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  step_name VARCHAR(64) NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('completed', 'skipped', 'failed')),
  evidence_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  output_hash CHAR(64) NOT NULL CHECK (output_hash ~ '^[0-9a-f]{64}$'),
  tokens_used INTEGER NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_inc_dag_step UNIQUE (incident_id, step_name)
);

CREATE INDEX IF NOT EXISTS idx_inc_dag_ckpt_incident ON incident_dag_checkpoints(incident_id);

-- 3. Enrich aiops_rca_analyses with Calibrated Verdicts, Cited Evidence IDs, BubbleUp & Alternative Hypotheses
ALTER TABLE aiops_rca_analyses
  ADD COLUMN IF NOT EXISTS verdict_status VARCHAR(24) NOT NULL DEFAULT 'probable'
    CHECK (verdict_status IN ('confirmed', 'probable', 'inconclusive')),
  ADD COLUMN IF NOT EXISTS cited_evidence_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS independent_sources_count INTEGER NOT NULL DEFAULT 0
    CHECK (independent_sources_count >= 0),
  ADD COLUMN IF NOT EXISTS bubbleup_ranking JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 4. Apply Fail-Closed RLS Policy to incident_evidence_artifacts
DO $$
BEGIN
  ALTER TABLE incident_evidence_artifacts ENABLE ROW LEVEL SECURITY;
  ALTER TABLE incident_evidence_artifacts FORCE ROW LEVEL SECURITY;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = current_schema() AND tablename = 'incident_evidence_artifacts' AND policyname = 'rls_system_scope_isolation'
  ) THEN
    CREATE POLICY rls_system_scope_isolation ON incident_evidence_artifacts
      FOR ALL USING (app_scope_allows(system_slug)) WITH CHECK (app_scope_allows(system_slug));
  END IF;
END $$;
