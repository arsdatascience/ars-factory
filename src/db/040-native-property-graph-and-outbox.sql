-- 040-native-property-graph-and-outbox.sql
-- V2-3: Bitemporal Multi-Tenant Property Graph natively in PostgreSQL 16 (zero required Neo4j dependency!)
-- Includes optional `tenants.graph_backend = 'neo4j'` + Outbox CDC table for Enterprise Neo4j read-projection.
-- 100% indexed FKs and fail-closed FORCE ROW LEVEL SECURITY.

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS graph_backend VARCHAR(16) NOT NULL DEFAULT 'postgres'
  CHECK (graph_backend IN ('postgres', 'neo4j'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'ltree') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS ltree;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS graph_nodes (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  node_type VARCHAR(32) NOT NULL CHECK (node_type IN (
    'system', 'service', 'container', 'database', 'endpoint', 'deploy', 'incident', 'evidence', 'runbook', 'doc_chunk'
  )),
  canonical_key VARCHAR(200) NOT NULL,
  hierarchy_path TEXT NOT NULL DEFAULT '',
  label VARCHAR(240) NOT NULL,
  props JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(label, '') || ' ' || coalesce(canonical_key, '') || ' ' || coalesce(node_type, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_graph_nodes_tnt_key UNIQUE (tenant_id, canonical_key),
  CONSTRAINT fk_graph_nodes_tnt_sys
    FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_graph_nodes_tnt_sys ON graph_nodes(tenant_id, system_slug, node_type);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_sys ON graph_nodes(system_slug);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_tsv ON graph_nodes USING GIN(search_tsv);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_hier ON graph_nodes(tenant_id, hierarchy_path);

CREATE TABLE IF NOT EXISTS graph_edges (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
  edge_type VARCHAR(32) NOT NULL CHECK (edge_type IN (
    'DEPENDS_ON', 'HOSTS', 'RUNS_ON', 'DEPLOYED_IN', 'TRIGGERED', 'CAUSED_BY', 'MITIGATED_BY', 'EVIDENCE_FOR', 'DOCUMENTS', 'CALLS'
  )),
  weight NUMERIC(6, 4) NOT NULL DEFAULT 1.0000 CHECK (weight >= 0 AND weight <= 10),
  confidence NUMERIC(5, 4) NOT NULL DEFAULT 1.0000 CHECK (confidence >= 0 AND confidence <= 1),
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to TIMESTAMPTZ,
  props JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_graph_edges_bitemporal CHECK (valid_to IS NULL OR valid_to > valid_from),
  CONSTRAINT uq_graph_edges_active UNIQUE (tenant_id, source_id, target_id, edge_type, valid_from)
);

CREATE INDEX IF NOT EXISTS idx_graph_edges_tnt_src ON graph_edges(tenant_id, source_id, edge_type, valid_to);
CREATE INDEX IF NOT EXISTS idx_graph_edges_tnt_tgt ON graph_edges(tenant_id, target_id, edge_type, valid_to);
CREATE INDEX IF NOT EXISTS idx_graph_edges_src ON graph_edges(source_id);
CREATE INDEX IF NOT EXISTS idx_graph_edges_tgt ON graph_edges(target_id);

CREATE TABLE IF NOT EXISTS graph_outbox_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  event_type VARCHAR(24) NOT NULL CHECK (event_type IN ('node_upsert', 'node_delete', 'edge_upsert', 'edge_close')),
  entity_id UUID NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dispatched', 'skipped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dispatched_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_graph_outbox_tnt_status ON graph_outbox_events(tenant_id, status, created_at ASC);

-- Fail-closed FORCE ROW LEVEL SECURITY
ALTER TABLE graph_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_nodes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_system_scope_isolation ON graph_nodes;
CREATE POLICY rls_system_scope_isolation ON graph_nodes
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, system_slug))
  WITH CHECK (app_tenant_scope_allows(tenant_id, system_slug));

ALTER TABLE graph_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_edges FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON graph_edges;
CREATE POLICY rls_tenant_isolation ON graph_edges
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

ALTER TABLE graph_outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_outbox_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON graph_outbox_events;
CREATE POLICY rls_tenant_isolation ON graph_outbox_events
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
