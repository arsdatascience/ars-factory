-- 013-stack-release-guardian.sql
-- Per-system Stack Version Inventory & Cross-Monitored Safe Release Guardian

CREATE TABLE IF NOT EXISTS system_component_versions (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  container_name VARCHAR(160) NOT NULL,
  component_kind VARCHAR(32) NOT NULL CHECK (component_kind IN ('image', 'runtime', 'os', 'database', 'package')),
  component_name VARCHAR(160) NOT NULL,
  version VARCHAR(128) NOT NULL,
  image_digest VARCHAR(128) NOT NULL DEFAULT '',
  commit_sha VARCHAR(64) NOT NULL DEFAULT '',
  has_cve BOOLEAN NOT NULL DEFAULT FALSE,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sys_comp_ver UNIQUE (system_slug, container_name, component_kind, component_name)
);

CREATE INDEX IF NOT EXISTS idx_sys_comp_slug ON system_component_versions(system_slug, component_kind);

CREATE TABLE IF NOT EXISTS safe_release_guards (
  id BIGSERIAL PRIMARY KEY,
  release_key VARCHAR(48) NOT NULL UNIQUE,
  system_slug VARCHAR(64) NOT NULL,
  target_component VARCHAR(160) NOT NULL,
  from_version VARCHAR(128) NOT NULL DEFAULT '',
  to_version VARCHAR(128) NOT NULL DEFAULT '',
  change_type VARCHAR(24) NOT NULL DEFAULT 'deploy' CHECK (change_type IN ('major', 'minor', 'patch', 'deploy', 'config')),
  impacted_systems JSONB NOT NULL DEFAULT '[]'::jsonb,
  baseline_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  cross_check_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'preflight' CHECK (status IN ('preflight', 'watching', 'approved', 'conflict_detected', 'rolled_back')),
  conflict_reason TEXT NOT NULL DEFAULT '',
  initiated_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_safe_release_sys ON safe_release_guards(system_slug, created_at DESC);

INSERT INTO permissions (code, resource, action, description) VALUES
  ('releases:manage', 'releases', 'manage', 'Executar pre-voo, monitoramento cruzado e rollback seguro de atualizacoes')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug IN ('super_admin', 'cto_ops', 'cpo_product', 'dev') AND p.code = 'releases:manage'
ON CONFLICT DO NOTHING;
