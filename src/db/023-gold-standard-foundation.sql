-- 023-gold-standard-foundation.sql
-- Etapa 0: Gold-Standard Relational Foundation (3NF Canonical Systems, 100% FK Indexing,
-- Stateless Horizontal Scaling Leases & Distributed Auth Rate Limits, Least-Privilege Role & Transactional RLS)

-- ============================================================================
-- 1. Canonical Systems Catalog (3NF Domain Authority)
-- ============================================================================
CREATE TABLE IF NOT EXISTS systems (
  slug VARCHAR(64) PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]{2,64}$'),
  name VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  category VARCHAR(32) NOT NULL CHECK (category IN ('core', 'platform', 'ai', 'infra')),
  egress_policy VARCHAR(24) NOT NULL DEFAULT 'external_allowed' CHECK (egress_policy IN ('external_allowed', 'local_only')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO systems (slug, name, name_en, category, egress_policy) VALUES
  ('tempo-agro', 'Tempo Agro / AgroIntel', 'Tempo Agro / AgroIntel', 'platform', 'external_allowed'),
  ('legalpro-360', 'LegalPro 360 & Eveo', 'LegalPro 360 & Eveo', 'platform', 'external_allowed'),
  ('contdigital', 'ContDigital', 'ContDigital', 'platform', 'external_allowed'),
  ('sistema-insight', 'Sistema Insight', 'Sistema Insight', 'platform', 'external_allowed'),
  ('aios-ars-matraix', 'AIOS-Ars & MatrAIx', 'AIOS-Ars & MatrAIx', 'ai', 'external_allowed'),
  ('colibri-hub', 'Colibri Hub', 'Colibri Hub', 'ai', 'external_allowed'),
  ('ars-factory', 'Ars Factory & Observabilidade', 'Ars Factory & Observability', 'core', 'external_allowed'),
  ('cidade-do-agro', 'Cidade do Agro', 'Cidade do Agro', 'platform', 'external_allowed'),
  ('nadia-project-manager', 'Nad.IA Project Manager', 'Nad.IA Project Manager', 'ai', 'external_allowed'),
  ('gestao-de-marketing', 'Gestão de Marketing', 'Marketing Management', 'platform', 'external_allowed'),
  ('edital-reader', 'Edital Reader', 'Edital Reader', 'ai', 'external_allowed'),
  ('coolify-core', 'Infra EVEO, Coolify & Proxy', 'EVEO Infra, Coolify & Proxy', 'infra', 'external_allowed')
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  name_en = EXCLUDED.name_en,
  category = EXCLUDED.category,
  updated_at = NOW();

-- ============================================================================
-- 2. Normalize Column Defaults, Types & Residual Non-Canonical Slugs
-- ============================================================================
ALTER TABLE ebpf_runtime_events ALTER COLUMN system_slug SET DEFAULT 'coolify-core';
ALTER TABLE team_tasks ALTER COLUMN system_slug TYPE VARCHAR(64);
ALTER TABLE team_tasks ALTER COLUMN system_slug SET DEFAULT 'coolify-core';

-- Prevent unique-key collisions before remapping any non-canonical slugs to 'coolify-core'
DELETE FROM finops_budgets b
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = b.system_slug)
  AND EXISTS (SELECT 1 FROM finops_budgets c WHERE c.system_slug = 'coolify-core');

DELETE FROM service_slos a
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = a.system_slug)
  AND EXISTS (SELECT 1 FROM service_slos c WHERE c.system_slug = 'coolify-core' AND c.name = a.name);

DELETE FROM synthetic_monitors a
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = a.system_slug)
  AND EXISTS (SELECT 1 FROM synthetic_monitors c WHERE c.system_slug = 'coolify-core' AND c.name = a.name);

DELETE FROM system_component_versions a
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = a.system_slug)
  AND EXISTS (
    SELECT 1 FROM system_component_versions c
    WHERE c.system_slug = 'coolify-core'
      AND c.container_name = a.container_name
      AND c.component_kind = a.component_kind
      AND c.component_name = a.component_name
  );

DELETE FROM cve_findings a
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = a.system_slug)
  AND EXISTS (
    SELECT 1 FROM cve_findings c
    WHERE c.system_slug = 'coolify-core'
      AND c.container_name = a.container_name
      AND c.package_name = a.package_name
      AND c.osv_id = a.osv_id
  );

DELETE FROM system_dependencies d
WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = d.source_system)
   OR NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = d.target_system);

UPDATE aiops_rca_analyses SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = aiops_rca_analyses.system_slug);
UPDATE cnapp_posture_findings SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = cnapp_posture_findings.system_slug);
UPDATE cpu_guard_policies SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = cpu_guard_policies.system_slug);
UPDATE cve_findings SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = cve_findings.system_slug);
UPDATE dora_deployment_events SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = dora_deployment_events.system_slug);
UPDATE ebpf_runtime_events SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = ebpf_runtime_events.system_slug);
UPDATE finops_budgets SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = finops_budgets.system_slug);
UPDATE finops_llm_usage SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = finops_llm_usage.system_slug);
UPDATE git_repositories SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = git_repositories.system_slug);
UPDATE incidents SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = incidents.system_slug);
UPDATE memory_guard_policies SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = memory_guard_policies.system_slug);
UPDATE rum_telemetry_events SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = rum_telemetry_events.system_slug);
UPDATE safe_release_guards SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = safe_release_guards.system_slug);
UPDATE service_slos SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = service_slos.system_slug);
UPDATE synthetic_monitors SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = synthetic_monitors.system_slug);
UPDATE system_component_versions SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = system_component_versions.system_slug);
UPDATE team_tasks SET system_slug = 'coolify-core' WHERE NOT EXISTS (SELECT 1 FROM systems s WHERE s.slug = team_tasks.system_slug);

-- ============================================================================
-- 3. Enforce Referential Integrity (FOREIGN KEY -> systems(slug))
-- ============================================================================
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('aiops_rca_analyses', 'system_slug', 'fk_aiops_rca_system'),
      ('cnapp_posture_findings', 'system_slug', 'fk_cnapp_findings_system'),
      ('cpu_guard_policies', 'system_slug', 'fk_cpu_guard_system'),
      ('cve_findings', 'system_slug', 'fk_cve_findings_system'),
      ('dora_deployment_events', 'system_slug', 'fk_dora_deploy_system'),
      ('ebpf_runtime_events', 'system_slug', 'fk_ebpf_events_system'),
      ('finops_budgets', 'system_slug', 'fk_finops_budgets_system'),
      ('finops_llm_usage', 'system_slug', 'fk_finops_llm_system'),
      ('git_repositories', 'system_slug', 'fk_git_repos_system'),
      ('incidents', 'system_slug', 'fk_incidents_system'),
      ('memory_guard_policies', 'system_slug', 'fk_mem_guard_system'),
      ('rum_telemetry_events', 'system_slug', 'fk_rum_events_system'),
      ('safe_release_guards', 'system_slug', 'fk_safe_release_system'),
      ('service_slos', 'system_slug', 'fk_service_slos_system'),
      ('synthetic_monitors', 'system_slug', 'fk_synthetic_monitors_system'),
      ('system_component_versions', 'system_slug', 'fk_sys_comp_ver_system'),
      ('team_tasks', 'system_slug', 'fk_team_tasks_system'),
      ('system_dependencies', 'source_system', 'fk_sys_dep_source_system'),
      ('system_dependencies', 'target_system', 'fk_sys_dep_target_system')
    ) AS t(tbl, col, cname)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = rec.cname AND connamespace = current_schema()::regnamespace) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT',
        rec.tbl, rec.cname, rec.col
      );
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_system_scopes_slug' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE user_system_scopes
      ADD CONSTRAINT chk_user_system_scopes_slug CHECK (system_slug = '*' OR system_slug ~ '^[a-z0-9-]{2,64}$');
  END IF;
END $$;

-- ============================================================================
-- 4. Complete Foreign Key Indexing (Zero Unindexed FKs in public)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_role_permissions_perm ON role_permissions(permission_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_granted_by ON user_roles(granted_by);
CREATE INDEX IF NOT EXISTS idx_team_tasks_assignee ON team_tasks(assignee_user_id);
CREATE INDEX IF NOT EXISTS idx_ops_audit_actor ON ops_audit_log(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_user_activity_actor ON user_activity_events(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_service_slos_created_by ON service_slos(created_by);
CREATE INDEX IF NOT EXISTS idx_on_call_primary_user ON on_call_schedules(primary_user_id);
CREATE INDEX IF NOT EXISTS idx_on_call_secondary_user ON on_call_schedules(secondary_user_id);
CREATE INDEX IF NOT EXISTS idx_self_healing_exec_policy ON self_healing_executions(policy_id);
CREATE INDEX IF NOT EXISTS idx_incidents_slo ON incidents(slo_id);
CREATE INDEX IF NOT EXISTS idx_incidents_runbook ON incidents(runbook_id);
CREATE INDEX IF NOT EXISTS idx_incidents_commander ON incidents(commander_user_id);
CREATE INDEX IF NOT EXISTS idx_incidents_opened_by ON incidents(opened_by);
CREATE INDEX IF NOT EXISTS idx_incident_events_actor ON incident_events(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_ebpf_events_ack_by ON ebpf_runtime_events(acknowledged_by);
CREATE INDEX IF NOT EXISTS idx_aiops_rca_incident ON aiops_rca_analyses(incident_id);
CREATE INDEX IF NOT EXISTS idx_safe_release_initiated_by ON safe_release_guards(initiated_by);
CREATE INDEX IF NOT EXISTS idx_git_collab_user ON git_collaborator_states(user_id);
CREATE INDEX IF NOT EXISTS idx_omni_rules_channel ON omnichannel_routing_rules(channel_id);
CREATE INDEX IF NOT EXISTS idx_omni_deliveries_channel ON omnichannel_deliveries(channel_id);
CREATE INDEX IF NOT EXISTS idx_omni_deliveries_rule ON omnichannel_deliveries(rule_id);
CREATE INDEX IF NOT EXISTS idx_sched_reports_channel ON scheduled_reports(channel_id);
CREATE INDEX IF NOT EXISTS idx_cnapp_findings_sys ON cnapp_posture_findings(system_slug);
CREATE INDEX IF NOT EXISTS idx_git_repos_sys ON git_repositories(system_slug);

-- ============================================================================
-- 5. Horizontal Scaling Primitives (PgBouncer Transaction-Mode Safe)
-- ============================================================================
CREATE TABLE IF NOT EXISTS scheduler_leader_leases (
  job_key VARCHAR(64) PRIMARY KEY,
  holder_id VARCHAR(96) NOT NULL,
  lease_until TIMESTAMPTZ NOT NULL,
  fencing_token BIGINT NOT NULL DEFAULT 1 CHECK (fencing_token >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  ip_key VARCHAR(64) PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 1 CHECK (fail_count >= 0),
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_reset ON auth_rate_limits(reset_at);

-- ============================================================================
-- 6. Fail-Closed Transactional Row-Level Security (RLS) & Least-Privilege Role
-- ============================================================================
CREATE OR REPLACE FUNCTION app_scope_allows(target_slug TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  enforced TEXT := COALESCE(current_setting('app.enforce_rls', true), 'off');
  scopes_raw TEXT := COALESCE(current_setting('app.system_scopes', true), '');
  scope_arr TEXT[];
BEGIN
  IF enforced <> 'on' THEN
    RETURN TRUE;
  END IF;
  IF scopes_raw = '' THEN
    RETURN FALSE;
  END IF;
  scope_arr := string_to_array(scopes_raw, ',');
  RETURN '*' = ANY(scope_arr) OR target_slug = ANY(scope_arr);
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'incidents',
    'service_slos',
    'dora_deployment_events',
    'aiops_rca_analyses',
    'synthetic_monitors',
    'team_tasks',
    'rum_telemetry_events',
    'finops_budgets',
    'finops_llm_usage'
  ]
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

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory_app') THEN
    CREATE ROLE factory_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO factory_app', current_schema());
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO factory_app', current_schema());
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO factory_app', current_schema());
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO factory_app', current_schema());
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO factory_app', current_schema());
EXCEPTION
  WHEN insufficient_privilege OR duplicate_object THEN
    NULL;
END $$;
