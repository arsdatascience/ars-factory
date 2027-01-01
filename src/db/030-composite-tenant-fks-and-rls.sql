-- 030-composite-tenant-fks-and-rls.sql
-- SaaS-1 (Part 2): Expand-Backfill-Enforce `tenant_id`, Composite Keys `(tenant_id, slug)` & Fail-Closed Multi-Tenant RLS

-- 1. Drop all single-column Foreign Keys pointing to `systems(slug)` so `systems` can adopt composite PK `(tenant_id, slug)`
DO $$
DECLARE
  fk RECORD;
BEGIN
  FOR fk IN
    SELECT c.conrelid::regclass AS tbl, c.conname
    FROM pg_constraint c
    WHERE c.connamespace = current_schema()::regnamespace
      AND c.contype = 'f'
      AND c.confrelid = format('%I.systems', current_schema())::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.tbl, fk.conname);
  END LOOP;
END $$;

-- 2. Upgrade `systems` to composite PK `(tenant_id, slug)` so Tenant A and Tenant B can own identical slugs (e.g. `billing-api`)
ALTER TABLE systems
  ADD COLUMN IF NOT EXISTS tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE;

DO $$
DECLARE
  pk_name TEXT;
BEGIN
  SELECT c.conname INTO pk_name
  FROM pg_constraint c
  WHERE c.connamespace = current_schema()::regnamespace
    AND c.conrelid = format('%I.systems', current_schema())::regclass
    AND c.contype = 'p';

  IF pk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE systems DROP CONSTRAINT %I', pk_name);
  END IF;
  ALTER TABLE systems ADD CONSTRAINT pk_systems_tenant_slug PRIMARY KEY (tenant_id, slug);
END $$;

CREATE INDEX IF NOT EXISTS idx_systems_slug_lookup ON systems(slug);

-- 3. Add `tenant_id` + leading B-Tree index `(tenant_id, ...)` to all operational multi-system tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'aiops_rca_analyses',
    'cnapp_posture_findings',
    'cpu_guard_policies',
    'cve_findings',
    'dora_deployment_events',
    'ebpf_runtime_events',
    'finops_budgets',
    'finops_llm_usage',
    'git_repositories',
    'incidents',
    'memory_guard_policies',
    'rum_telemetry_events',
    'safe_release_guards',
    'service_slos',
    'synthetic_monitors',
    'system_component_versions',
    'team_tasks',
    'release_sourcemaps',
    'rum_error_events',
    'incident_evidence_artifacts',
    'llm_budget_accounts',
    'llm_budget_reservations',
    'genai_drift_evaluations',
    'cold_archive_manifests'
  ]
  LOOP
    EXECUTE format(
      'ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE',
      tbl
    );
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON %I(tenant_id, system_slug)',
      'idx_' || left(tbl, 42) || '_tnt_sys',
      tbl
    );
  END LOOP;
END $$;

ALTER TABLE system_dependencies
  ADD COLUMN IF NOT EXISTS tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_system_dependencies_tnt_src ON system_dependencies(tenant_id, source_system);

ALTER TABLE user_system_scopes
  ADD COLUMN IF NOT EXISTS tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_user_system_scopes_tnt_usr ON user_system_scopes(tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_user_system_scopes_user ON user_system_scopes(user_id);
CREATE INDEX IF NOT EXISTS idx_cve_findings_sys ON cve_findings(system_slug);
CREATE INDEX IF NOT EXISTS idx_finops_budgets_sys ON finops_budgets(system_slug);
CREATE INDEX IF NOT EXISTS idx_service_slos_sys ON service_slos(system_slug);
CREATE INDEX IF NOT EXISTS idx_synthetic_monitors_sys ON synthetic_monitors(system_slug);

-- Upgrade unique constraints from global-per-server to composite per-tenant
DO $$
BEGIN
  -- user_system_scopes PK -> (tenant_id, user_id, system_slug)
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
      AND conrelid = format('%I.user_system_scopes', current_schema())::regclass
      AND conname = 'user_system_scopes_pkey'
  ) THEN
    ALTER TABLE user_system_scopes DROP CONSTRAINT user_system_scopes_pkey;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace AND conname = 'pk_user_system_scopes_tnt'
  ) THEN
    ALTER TABLE user_system_scopes ADD CONSTRAINT pk_user_system_scopes_tnt PRIMARY KEY (tenant_id, user_id, system_slug);
  END IF;

  -- service_slos: UNIQUE (tenant_id, system_slug, name)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_service_slos_sys_name') THEN
    ALTER TABLE service_slos DROP CONSTRAINT uq_service_slos_sys_name;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_service_slos_tnt_sys_name') THEN
    ALTER TABLE service_slos ADD CONSTRAINT uq_service_slos_tnt_sys_name UNIQUE (tenant_id, system_slug, name);
  END IF;

  -- synthetic_monitors: UNIQUE (tenant_id, system_slug, name)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_synthetic_monitors_sys_name') THEN
    ALTER TABLE synthetic_monitors DROP CONSTRAINT uq_synthetic_monitors_sys_name;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_synthetic_monitors_tnt_sys_name') THEN
    ALTER TABLE synthetic_monitors ADD CONSTRAINT uq_synthetic_monitors_tnt_sys_name UNIQUE (tenant_id, system_slug, name);
  END IF;

  -- finops_budgets: UNIQUE (tenant_id, system_slug)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'finops_budgets_system_slug_key') THEN
    ALTER TABLE finops_budgets DROP CONSTRAINT finops_budgets_system_slug_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_finops_budgets_tnt_sys') THEN
    ALTER TABLE finops_budgets ADD CONSTRAINT uq_finops_budgets_tnt_sys UNIQUE (tenant_id, system_slug);
  END IF;

  -- incidents: UNIQUE (tenant_id, incident_key)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'incidents_incident_key_key') THEN
    ALTER TABLE incidents DROP CONSTRAINT incidents_incident_key_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_incidents_tnt_key') THEN
    ALTER TABLE incidents ADD CONSTRAINT uq_incidents_tnt_key UNIQUE (tenant_id, incident_key);
  END IF;

  -- release_sourcemaps: UNIQUE (tenant_id, system_slug, release_sha, artifact_path)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_release_sourcemap') THEN
    ALTER TABLE release_sourcemaps DROP CONSTRAINT uq_release_sourcemap;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_release_sourcemap_tnt') THEN
    ALTER TABLE release_sourcemaps ADD CONSTRAINT uq_release_sourcemap_tnt UNIQUE (tenant_id, system_slug, release_sha, artifact_path);
  END IF;

  -- rum_error_events: UNIQUE (tenant_id, system_slug, environment, release_sha, error_fingerprint)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_rum_error_fp') THEN
    ALTER TABLE rum_error_events DROP CONSTRAINT uq_rum_error_fp;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_rum_error_fp_tnt') THEN
    ALTER TABLE rum_error_events ADD CONSTRAINT uq_rum_error_fp_tnt UNIQUE (tenant_id, system_slug, environment, release_sha, error_fingerprint);
  END IF;

  -- cve_findings: UNIQUE (tenant_id, system_slug, container_name, package_name, osv_id)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'cve_findings_system_slug_container_name_package_name_osv_id_key') THEN
    ALTER TABLE cve_findings DROP CONSTRAINT cve_findings_system_slug_container_name_package_name_osv_id_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_cve_findings_tnt') THEN
    ALTER TABLE cve_findings ADD CONSTRAINT uq_cve_findings_tnt UNIQUE (tenant_id, system_slug, container_name, package_name, osv_id);
  END IF;

  -- system_component_versions: UNIQUE (tenant_id, system_slug, container_name, component_kind, component_name)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_sys_comp_ver') THEN
    ALTER TABLE system_component_versions DROP CONSTRAINT uq_sys_comp_ver;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_sys_comp_ver_tnt') THEN
    ALTER TABLE system_component_versions ADD CONSTRAINT uq_sys_comp_ver_tnt UNIQUE (tenant_id, system_slug, container_name, component_kind, component_name);
  END IF;

  -- system_dependencies: UNIQUE (tenant_id, source_system, target_system, dependency_type)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_sys_dep_pair') THEN
    ALTER TABLE system_dependencies DROP CONSTRAINT uq_sys_dep_pair;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'system_dependencies_source_system_target_system_dependency__key') THEN
    ALTER TABLE system_dependencies DROP CONSTRAINT system_dependencies_source_system_target_system_dependency__key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_sys_dep_pair_tnt') THEN
    ALTER TABLE system_dependencies ADD CONSTRAINT uq_sys_dep_pair_tnt UNIQUE (tenant_id, source_system, target_system, dependency_type);
  END IF;

  -- git_repositories: UNIQUE (tenant_id, repo_full_name)
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'git_repositories_repo_full_name_key') THEN
    ALTER TABLE git_repositories DROP CONSTRAINT git_repositories_repo_full_name_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'uq_git_repos_tnt_name') THEN
    ALTER TABLE git_repositories ADD CONSTRAINT uq_git_repos_tnt_name UNIQUE (tenant_id, repo_full_name);
  END IF;
END $$;

-- 4. Recreate Composite Foreign Keys `(tenant_id, system_slug) -> systems(tenant_id, slug)`
DO $$
DECLARE
  tbl TEXT;
  cname TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'aiops_rca_analyses',
    'cnapp_posture_findings',
    'cpu_guard_policies',
    'cve_findings',
    'dora_deployment_events',
    'ebpf_runtime_events',
    'finops_budgets',
    'finops_llm_usage',
    'git_repositories',
    'incidents',
    'memory_guard_policies',
    'rum_telemetry_events',
    'safe_release_guards',
    'service_slos',
    'synthetic_monitors',
    'system_component_versions',
    'team_tasks',
    'release_sourcemaps',
    'rum_error_events',
    'incident_evidence_artifacts',
    'llm_budget_accounts',
    'llm_budget_reservations',
    'genai_drift_evaluations',
    'cold_archive_manifests'
  ]
  LOOP
    cname := 'fk_' || left(tbl, 44) || '_tnt_sys';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = cname) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT',
        tbl, cname
      );
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'fk_sys_dep_tnt_source') THEN
    ALTER TABLE system_dependencies
      ADD CONSTRAINT fk_sys_dep_tnt_source FOREIGN KEY (tenant_id, source_system) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'fk_sys_dep_tnt_target') THEN
    ALTER TABLE system_dependencies
      ADD CONSTRAINT fk_sys_dep_tnt_target FOREIGN KEY (tenant_id, target_system) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

-- 5. Fail-Closed Multi-Tenant + System-Scope RLS Evaluator & Policies
CREATE OR REPLACE FUNCTION app_tenant_scope_allows(target_tenant_id UUID, target_slug TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  enforced TEXT := COALESCE(current_setting('app.enforce_rls', true), 'off');
  req_tenant TEXT := COALESCE(current_setting('app.current_tenant_id', true), '');
  scopes_raw TEXT := COALESCE(current_setting('app.system_scopes', true), '');
  effective_tenant UUID;
  scope_arr TEXT[];
BEGIN
  IF enforced <> 'on' THEN
    RETURN TRUE;
  END IF;
  IF req_tenant = 'NONE' OR scopes_raw = '' THEN
    RETURN FALSE;
  END IF;
  IF req_tenant = '' THEN
    effective_tenant := '00000000-0000-4000-a000-000000000001'::uuid;
  ELSE
    BEGIN
      effective_tenant := req_tenant::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN FALSE;
    END;
  END IF;

  IF target_tenant_id <> effective_tenant THEN
    RETURN FALSE;
  END IF;

  scope_arr := string_to_array(scopes_raw, ',');
  RETURN '*' = ANY(scope_arr) OR target_slug = ANY(scope_arr);
END;
$$;

-- Enforce Multi-Tenant RLS on `systems` itself + all 24 operational `system_slug` tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  ALTER TABLE systems ENABLE ROW LEVEL SECURITY;
  ALTER TABLE systems FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS rls_system_scope_isolation ON systems;
  CREATE POLICY rls_system_scope_isolation ON systems
    FOR ALL
    USING (app_tenant_scope_allows(tenant_id, slug))
    WITH CHECK (app_tenant_scope_allows(tenant_id, slug));

  FOREACH tbl IN ARRAY ARRAY[
    'incidents',
    'service_slos',
    'dora_deployment_events',
    'aiops_rca_analyses',
    'synthetic_monitors',
    'team_tasks',
    'rum_telemetry_events',
    'finops_budgets',
    'finops_llm_usage',
    'release_sourcemaps',
    'rum_error_events',
    'incident_evidence_artifacts',
    'llm_budget_accounts',
    'llm_budget_reservations',
    'genai_drift_evaluations',
    'cold_archive_manifests',
    'ebpf_runtime_events',
    'system_component_versions',
    'cpu_guard_policies',
    'cnapp_posture_findings',
    'safe_release_guards',
    'git_repositories',
    'cve_findings',
    'memory_guard_policies'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_system_scope_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY rls_system_scope_isolation ON %I FOR ALL USING (app_tenant_scope_allows(tenant_id, system_slug)) WITH CHECK (app_tenant_scope_allows(tenant_id, system_slug))',
      tbl
    );
  END LOOP;
END $$;

-- Re-grant privileges on new tables/sequences to `factory_app`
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
