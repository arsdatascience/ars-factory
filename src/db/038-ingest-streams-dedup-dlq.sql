-- 038-ingest-streams-dedup-dlq.sql
-- V2-1: Fix composite FK index on system_dependencies + durable ingest deduplication & DLQ tables (FORCE RLS)

-- 1. Restore 0 unindexed FKs in production (fixes fk_sys_dep_tnt_target on (tenant_id, target_system))
CREATE INDEX IF NOT EXISTS idx_system_dependencies_tnt_tgt
  ON system_dependencies(tenant_id, target_system);

-- 2. Durable idempotent deduplication ledger for Redis Streams replay safety (E06 / GAP-028)
CREATE TABLE IF NOT EXISTS ingest_dedup_events (
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  signal_type VARCHAR(24) NOT NULL CHECK (signal_type IN ('traces', 'logs', 'metrics', 'sentry', 'graph')),
  event_id VARCHAR(128) NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, signal_type, event_id)
);

CREATE INDEX IF NOT EXISTS idx_ingest_dedup_seen ON ingest_dedup_events(tenant_id, first_seen_at DESC);

-- 3. Protected Dead-Letter Queue (DLQ) for exhausted ingestion retries (scrubbed payload only!)
CREATE TABLE IF NOT EXISTS ingest_dlq_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  signal_type VARCHAR(24) NOT NULL CHECK (signal_type IN ('traces', 'logs', 'metrics', 'sentry', 'graph')),
  stream_key VARCHAR(120) NOT NULL,
  stream_id VARCHAR(64) NOT NULL,
  event_id VARCHAR(128) NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  error_reason VARCHAR(400) NOT NULL,
  scrubbed_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingest_dlq_tnt_time ON ingest_dlq_events(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ingest_dlq_signal ON ingest_dlq_events(tenant_id, signal_type, created_at DESC);

-- 4. Fail-closed FORCE ROW LEVEL SECURITY
ALTER TABLE ingest_dedup_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingest_dedup_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON ingest_dedup_events;
CREATE POLICY rls_tenant_isolation ON ingest_dedup_events
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

ALTER TABLE ingest_dlq_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingest_dlq_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON ingest_dlq_events;
CREATE POLICY rls_tenant_isolation ON ingest_dlq_events
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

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
