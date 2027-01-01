-- 041-saas-plans-metering-billing.sql
-- SaaS-6: Commercial Plan Definitions, Hourly Usage Metering Ledger, Hard Quotas & Idempotent Stripe Webhooks
-- 100% indexed FKs (every FK column leading an index) and fail-closed FORCE ROW LEVEL SECURITY.

CREATE TABLE IF NOT EXISTS saas_plan_definitions (
  plan_tier VARCHAR(32) PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL,
  max_hosts INTEGER NOT NULL CHECK (max_hosts >= 1),
  max_containers INTEGER NOT NULL CHECK (max_containers >= 1),
  max_ingest_bytes_month BIGINT NOT NULL CHECK (max_ingest_bytes_month >= 0),
  max_graph_nodes INTEGER NOT NULL CHECK (max_graph_nodes >= 100),
  max_vector_embeddings INTEGER NOT NULL CHECK (max_vector_embeddings >= 100),
  max_llm_tokens_month BIGINT NOT NULL CHECK (max_llm_tokens_month >= 0),
  retention_hot_days INTEGER NOT NULL CHECK (retention_hot_days >= 1),
  retention_r2_days INTEGER NOT NULL CHECK (retention_r2_days >= 7),
  monthly_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_price_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO saas_plan_definitions
  (plan_tier, display_name, max_hosts, max_containers, max_ingest_bytes_month, max_graph_nodes, max_vector_embeddings, max_llm_tokens_month, retention_hot_days, retention_r2_days, monthly_price_cents)
VALUES
  ('starter', 'Starter', 2, 30, 26843545600, 10000, 50000, 500000, 7, 30, 29900),
  ('pro', 'Pro / Growth', 10, 200, 214748364800, 100000, 500000, 3000000, 15, 90, 99900),
  ('enterprise', 'Enterprise', 500, 10000, 10995116277760, 5000000, 20000000, 100000000, 30, 365, 0),
  ('enterprise_internal', 'Enterprise Internal (Founder)', 1000, 50000, 109951162777600, 50000000, 100000000, 1000000000, 90, 730, 0)
ON CONFLICT (plan_tier) DO NOTHING;

CREATE TABLE IF NOT EXISTS tenant_usage_hourly (
  tenant_id UUID NOT NULL DEFAULT app_active_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  hour_bucket TIMESTAMPTZ NOT NULL,
  active_containers_hwm INTEGER NOT NULL DEFAULT 0 CHECK (active_containers_hwm >= 0),
  ingested_bytes BIGINT NOT NULL DEFAULT 0 CHECK (ingested_bytes >= 0),
  rum_events_count INTEGER NOT NULL DEFAULT 0 CHECK (rum_events_count >= 0),
  synthetics_runs_count INTEGER NOT NULL DEFAULT 0 CHECK (synthetics_runs_count >= 0),
  llm_tokens_consumed BIGINT NOT NULL DEFAULT 0 CHECK (llm_tokens_consumed >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, hour_bucket)
);

CREATE INDEX IF NOT EXISTS idx_tnt_usage_hour ON tenant_usage_hourly(hour_bucket DESC);

CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'starter' REFERENCES saas_plan_definitions(plan_tier),
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled')),
  stripe_customer_id VARCHAR(120) NOT NULL DEFAULT '',
  stripe_subscription_id VARCHAR(120) NOT NULL DEFAULT '',
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tnt_sub_plan ON tenant_subscriptions(plan_tier);

CREATE TABLE IF NOT EXISTS billing_webhook_events (
  event_id VARCHAR(140) PRIMARY KEY,
  provider VARCHAR(24) NOT NULL DEFAULT 'stripe',
  event_type VARCHAR(80) NOT NULL,
  tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_wh_tnt ON billing_webhook_events(tenant_id, processed_at DESC);

-- Ensure Founder Tenant #1 has an active enterprise_internal subscription
INSERT INTO tenant_subscriptions (tenant_id, plan_tier, status)
VALUES ('00000000-0000-4000-a000-000000000001'::uuid, 'enterprise_internal', 'active')
ON CONFLICT (tenant_id) DO NOTHING;

-- Fail-closed FORCE ROW LEVEL SECURITY on tenant-scoped SaaS-6 tables
ALTER TABLE tenant_usage_hourly ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_usage_hourly FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON tenant_usage_hourly;
CREATE POLICY rls_tenant_isolation ON tenant_usage_hourly
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

ALTER TABLE tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON tenant_subscriptions;
CREATE POLICY rls_tenant_isolation ON tenant_subscriptions
  FOR ALL
  USING (app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (app_tenant_scope_allows(tenant_id, '*'));

ALTER TABLE billing_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_webhook_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_isolation ON billing_webhook_events;
CREATE POLICY rls_tenant_isolation ON billing_webhook_events
  FOR ALL
  USING (tenant_id IS NULL OR app_tenant_scope_allows(tenant_id, '*'))
  WITH CHECK (tenant_id IS NULL OR app_tenant_scope_allows(tenant_id, '*'));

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
