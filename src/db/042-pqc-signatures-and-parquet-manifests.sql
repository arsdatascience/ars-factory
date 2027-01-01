-- 042-pqc-signatures-and-parquet-manifests.sql
-- PQC at-rest (NIST FIPS 204 ML-DSA-65 signatures) + Apache Parquet format metadata on Cold Archive & Edge Commands.

ALTER TABLE cold_archive_manifests
  ADD COLUMN IF NOT EXISTS archive_format VARCHAR(16) NOT NULL DEFAULT 'ndjson_gz'
    CHECK (archive_format IN ('ndjson_gz', 'parquet')),
  ADD COLUMN IF NOT EXISTS manifest_pqc_signature TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pqc_key_id VARCHAR(64) NOT NULL DEFAULT '';

ALTER TABLE edge_agent_commands
  ADD COLUMN IF NOT EXISTS pqc_signature TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pqc_key_id VARCHAR(64) NOT NULL DEFAULT '';
