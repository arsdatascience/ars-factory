-- 024-releases-sourcemaps-rum-errors.sql
-- Etapa 1: Consolidate Deploy Markers into dora_deployment_events, Private Source Maps Storage & Symbolicated RUM Errors

-- 1. Enrich dora_deployment_events with Git metadata & changed_files (consolidates Observability-V2 deploy-marker)
ALTER TABLE dora_deployment_events
  ADD COLUMN IF NOT EXISTS branch VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS author VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS repo_url VARCHAR(300) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS changed_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shallow_history BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_dora_deploy_sha ON dora_deployment_events(system_slug, commit_sha);

-- 2. Private Source Maps Vault for Frontend Stack Symbolication (E16 / GAP-040)
CREATE TABLE IF NOT EXISTS release_sourcemaps (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  release_sha VARCHAR(64) NOT NULL CHECK (char_length(release_sha) >= 4),
  artifact_path VARCHAR(260) NOT NULL,
  sha256_hex CHAR(64) NOT NULL CHECK (sha256_hex ~ '^[0-9a-f]{64}$'),
  raw_byte_size INTEGER NOT NULL CHECK (raw_byte_size > 0 AND raw_byte_size <= 20971520),
  gzip_byte_size INTEGER NOT NULL CHECK (gzip_byte_size > 0 AND gzip_byte_size <= 10485760),
  gzip_payload BYTEA NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_release_sourcemap UNIQUE (system_slug, release_sha, artifact_path)
);

CREATE INDEX IF NOT EXISTS idx_release_sourcemaps_sys_rel ON release_sourcemaps(system_slug, release_sha);

-- 3. Scrubbed & Symbolicated RUM / OTLP Error Events (E05 / E16)
CREATE TABLE IF NOT EXISTS rum_error_events (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  environment VARCHAR(32) NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging')),
  release_sha VARCHAR(64) NOT NULL DEFAULT '',
  error_fingerprint CHAR(32) NOT NULL,
  error_type VARCHAR(120) NOT NULL DEFAULT 'Error',
  message_scrubbed VARCHAR(500) NOT NULL,
  route_path VARCHAR(160) NOT NULL DEFAULT '/',
  stack_scrubbed TEXT NOT NULL DEFAULT '',
  symbolicated_frames JSONB NOT NULL DEFAULT '[]'::jsonb,
  occurrences BIGINT NOT NULL DEFAULT 1 CHECK (occurrences >= 1),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rum_error_fp UNIQUE (system_slug, environment, release_sha, error_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_rum_errors_sys_last ON rum_error_events(system_slug, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_rum_errors_fp ON rum_error_events(error_fingerprint);

-- 4. Apply Fail-Closed RLS Policies to New Multi-System Tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['release_sourcemaps', 'rum_error_events']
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
