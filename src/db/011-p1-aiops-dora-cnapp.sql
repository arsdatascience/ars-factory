-- 011-p1-aiops-dora-cnapp.sql
-- P1 Enterprise Intelligence:
-- 1) DORA Metrics (dora_deployment_events)
-- 2) AIOps Causal Root-Cause Analysis (aiops_rca_analyses)
-- 3) CNAPP Docker CIS Benchmark & Posture (cnapp_posture_scans, cnapp_posture_findings)

CREATE TABLE IF NOT EXISTS dora_deployment_events (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  environment VARCHAR(32) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  commit_sha VARCHAR(64) NOT NULL DEFAULT '',
  deployment_uuid VARCHAR(64) NOT NULL UNIQUE,
  status VARCHAR(24) NOT NULL CHECK (status IN ('finished', 'failed', 'cancelled')),
  lead_time_seconds INTEGER CHECK (lead_time_seconds IS NULL OR lead_time_seconds >= 0),
  deployed_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dora_deploy_sys_time ON dora_deployment_events(system_slug, deployed_at DESC);

CREATE TABLE IF NOT EXISTS aiops_rca_analyses (
  id BIGSERIAL PRIMARY KEY,
  incident_id BIGINT REFERENCES incidents(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  confidence_score NUMERIC(5,2) NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 100),
  probable_cause VARCHAR(160) NOT NULL,
  correlated_signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendation TEXT NOT NULL,
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aiops_rca_sys_time ON aiops_rca_analyses(system_slug, analyzed_at DESC);

CREATE TABLE IF NOT EXISTS cnapp_posture_scans (
  id BIGSERIAL PRIMARY KEY,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  overall_score INTEGER NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  containers_checked INTEGER NOT NULL DEFAULT 0 CHECK (containers_checked >= 0),
  passed_checks INTEGER NOT NULL DEFAULT 0 CHECK (passed_checks >= 0),
  failed_checks INTEGER NOT NULL DEFAULT 0 CHECK (failed_checks >= 0)
);

CREATE TABLE IF NOT EXISTS cnapp_posture_findings (
  id BIGSERIAL PRIMARY KEY,
  scan_id BIGINT NOT NULL REFERENCES cnapp_posture_scans(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  container_name VARCHAR(160) NOT NULL,
  control_id VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  title VARCHAR(180) NOT NULL,
  remediation TEXT NOT NULL,
  passed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_cnapp_findings_scan ON cnapp_posture_findings(scan_id, severity, passed);

INSERT INTO permissions (code, resource, action, description) VALUES
  ('aiops:read', 'aiops', 'read', 'Visualizar analises causais AIOps RCA'),
  ('dora:read', 'dora', 'read', 'Visualizar metricas e scorecard DORA'),
  ('cnapp:manage', 'cnapp', 'manage', 'Executar scans de postura Docker CIS e CNAPP')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug IN ('super_admin', 'cto_ops') AND p.code IN ('aiops:read', 'dora:read', 'cnapp:manage')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('aiops:read', 'dora:read')
WHERE r.slug IN ('cpo_product', 'dev', 'support')
ON CONFLICT DO NOTHING;
