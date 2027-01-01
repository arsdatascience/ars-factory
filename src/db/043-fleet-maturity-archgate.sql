-- 043-fleet-maturity-archgate.sql
-- Unified 360° Fleet Maturity Assessments combining ArchGate v4 (Pillars A-G),
-- Runtime Topology/DR/Zero-Trust (Pillar H), and SRE/DORA indicators.

CREATE TABLE IF NOT EXISTS system_maturity_assessments (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(80) NOT NULL,
  archgate_target_id VARCHAR(80) NOT NULL DEFAULT '',
  archgate_scan_id VARCHAR(80) NOT NULL DEFAULT '',
  commit_or_version VARCHAR(80) NOT NULL DEFAULT '',
  maturity_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  maturity_grade VARCHAR(8) NOT NULL DEFAULT 'D',
  pillar_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  sub_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  blocker_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  info_count INTEGER NOT NULL DEFAULT 0,
  top_findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  runtime_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  release_gate_passed BOOLEAN NOT NULL DEFAULT FALSE,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sys_maturity_tenant_slug_time
  ON system_maturity_assessments (tenant_id, system_slug, assessed_at DESC);

ALTER TABLE system_maturity_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_maturity_assessments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON system_maturity_assessments;
CREATE POLICY rls_tenant_isolation ON system_maturity_assessments
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, system_slug))
  WITH CHECK (app_tenant_scope_allows(tenant_id, system_slug));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.system_maturity_assessments TO factory_app', current_schema());
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %I.system_maturity_assessments_id_seq TO factory_app', current_schema());
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
