-- 028-complete-rls-coverage.sql
-- Completes 100% Row-Level Security (RLS) coverage across all remaining operational `system_slug` tables

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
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
