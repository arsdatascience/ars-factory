-- 027-cold-archive-manifests.sql
-- Etapa 4: Verified Cold Archive Manifests (Cloudflare R2 / S3 SigV4) with Purge Safety Gate & Scope Isolation (E09)

CREATE TABLE IF NOT EXISTS cold_archive_manifests (
  id BIGSERIAL PRIMARY KEY,
  manifest_key VARCHAR(160) NOT NULL UNIQUE,
  source_table VARCHAR(64) NOT NULL CHECK (source_table IN (
    'slo_evaluations',
    'synthetic_runs',
    'rum_telemetry_events',
    'user_activity_events',
    'rum_error_events'
  )),
  system_slug VARCHAR(64) NOT NULL REFERENCES systems(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  row_count BIGINT NOT NULL CHECK (row_count >= 0),
  id_list_sha256 CHAR(64) NOT NULL CHECK (id_list_sha256 ~ '^[0-9a-f]{64}$'),
  raw_byte_size BIGINT NOT NULL CHECK (raw_byte_size >= 0),
  gzip_byte_size BIGINT NOT NULL CHECK (gzip_byte_size >= 0),
  payload_sha256 CHAR(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  storage_backend VARCHAR(24) NOT NULL CHECK (storage_backend IN ('r2_s3', 'memory_verified')),
  object_key VARCHAR(300) NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('staged', 'verified', 'purged', 'corrupted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  purged_at TIMESTAMPTZ,
  CONSTRAINT chk_cold_archive_window CHECK (window_end > window_start)
);

CREATE INDEX IF NOT EXISTS idx_cold_archive_sys_win ON cold_archive_manifests(system_slug, source_table, window_start DESC);
CREATE INDEX IF NOT EXISTS idx_cold_archive_status ON cold_archive_manifests(status);

DO $$
BEGIN
  ALTER TABLE cold_archive_manifests ENABLE ROW LEVEL SECURITY;
  ALTER TABLE cold_archive_manifests FORCE ROW LEVEL SECURITY;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = current_schema() AND tablename = 'cold_archive_manifests' AND policyname = 'rls_system_scope_isolation'
  ) THEN
    CREATE POLICY rls_system_scope_isolation ON cold_archive_manifests
      FOR ALL USING (app_scope_allows(system_slug)) WITH CHECK (app_scope_allows(system_slug));
  END IF;
END $$;
