-- 035-edge-agents-and-commands.sql
-- SaaS-4: 100% Outbound `ars-edge-agent` Registry, GZIP Inventory Snapshots & Signed Pull Command Queue

CREATE TABLE IF NOT EXISTS edge_agents (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_key_id UUID REFERENCES tenant_api_keys(id) ON DELETE SET NULL,
  hostname VARCHAR(140) NOT NULL,
  os_info VARCHAR(140) NOT NULL DEFAULT '',
  agent_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'stale', 'offline')),
  capabilities JSONB NOT NULL DEFAULT '["inventory","container_inspect","container_logs","host_df"]'::jsonb,
  host_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  containers_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  containers_count INTEGER NOT NULL DEFAULT 0 CHECK (containers_count >= 0),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_edge_agents_tenant_host UNIQUE (tenant_id, hostname)
);

CREATE INDEX IF NOT EXISTS idx_edge_agents_tenant ON edge_agents(tenant_id, last_heartbeat_at DESC);
CREATE INDEX IF NOT EXISTS idx_edge_agents_key ON edge_agents(agent_key_id);

CREATE TABLE IF NOT EXISTS edge_agent_commands (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES edge_agents(id) ON DELETE CASCADE,
  command_type VARCHAR(48) NOT NULL CHECK (command_type IN ('container_inspect', 'container_logs', 'container_restart', 'host_df', 'ping')),
  target_container VARCHAR(128) NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  signature_hmac CHAR(64) NOT NULL CHECK (signature_hmac ~ '^[0-9a-f]{64}$'),
  status VARCHAR(24) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'dispatched', 'completed', 'failed', 'expired')),
  result_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT NOT NULL DEFAULT '',
  requested_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  dispatched_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_edge_cmds_tenant ON edge_agent_commands(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_edge_cmds_agent_status ON edge_agent_commands(agent_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_edge_cmds_requester ON edge_agent_commands(requested_by);

-- Strict Multi-Tenant FORCE RLS on Edge Agent tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['edge_agents', 'edge_agent_commands']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS rls_tenant_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY rls_tenant_isolation ON %I FOR ALL USING (app_tenant_scope_allows(tenant_id, ''*'')) WITH CHECK (app_tenant_scope_allows(tenant_id, ''*''))',
      tbl
    );
  END LOOP;
END $$;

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
