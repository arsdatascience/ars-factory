-- 020-omnichannel-finops.sql
-- Pillar 1: Omnichannel Alert Router, Bidirectional Actions & Scheduled Reports
-- Pillar 2: FinOps 360 Cost Allocation & Budgets per System

-- ============================================================================
-- 1. Omnichannel Channels, Routing Rules, Deliveries & Scheduled Reports
-- ============================================================================
CREATE TABLE IF NOT EXISTS omnichannel_channels (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  channel_type VARCHAR(24) NOT NULL CHECK (channel_type IN ('telegram', 'whatsapp', 'slack', 'discord', 'webhook', 'email')),
  endpoint_target TEXT NOT NULL DEFAULT '',
  secret_token TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS omnichannel_routing_rules (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  event_category VARCHAR(32) NOT NULL CHECK (event_category IN ('incident_sev1', 'incident_sev2', 'slo_burn', 'security_cve', 'ebpf_alert', 'anomaly', 'budget_alert', 'all')),
  min_severity VARCHAR(16) NOT NULL DEFAULT 'warn' CHECK (min_severity IN ('critical', 'warn', 'info')),
  channel_id INTEGER NOT NULL REFERENCES omnichannel_channels(id) ON DELETE CASCADE,
  allow_bidirectional_ack BOOLEAN NOT NULL DEFAULT TRUE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS omnichannel_deliveries (
  id BIGSERIAL PRIMARY KEY,
  channel_id INTEGER REFERENCES omnichannel_channels(id) ON DELETE SET NULL,
  rule_id INTEGER REFERENCES omnichannel_routing_rules(id) ON DELETE SET NULL,
  event_category VARCHAR(32) NOT NULL,
  title VARCHAR(200) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL CHECK (status IN ('sent', 'failed', 'dry_run', 'action_received')),
  response_detail TEXT NOT NULL DEFAULT '',
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_omni_deliveries_time ON omnichannel_deliveries(delivered_at DESC);

CREATE TABLE IF NOT EXISTS scheduled_reports (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  format VARCHAR(12) NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf', 'xlsx', 'csv')),
  datasets JSONB NOT NULL DEFAULT '["overview_host","systems","slos","dora"]'::jsonb,
  cadence VARCHAR(24) NOT NULL DEFAULT 'daily' CHECK (cadence IN ('daily', 'weekly')),
  channel_id INTEGER REFERENCES omnichannel_channels(id) ON DELETE SET NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_sent_at TIMESTAMPTZ
);

-- ============================================================================
-- 2. FinOps 360 Cost Models & System Budgets
-- ============================================================================
CREATE TABLE IF NOT EXISTS finops_cost_models (
  id SERIAL PRIMARY KEY,
  model_name VARCHAR(80) NOT NULL UNIQUE,
  currency VARCHAR(8) NOT NULL DEFAULT 'BRL',
  vcpu_hour_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0450,
  ram_gb_hour_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0120,
  disk_gb_month_rate NUMERIC(10,4) NOT NULL DEFAULT 0.3500,
  r2_gb_month_rate NUMERIC(10,4) NOT NULL DEFAULT 0.0850,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finops_budgets (
  id SERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL UNIQUE,
  monthly_budget_amount NUMERIC(12,2) NOT NULL CHECK (monthly_budget_amount >= 0),
  alert_threshold_pct INTEGER NOT NULL DEFAULT 85 CHECK (alert_threshold_pct >= 10 AND alert_threshold_pct <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO finops_cost_models (model_name, currency, vcpu_hour_rate, ram_gb_hour_rate, disk_gb_month_rate, r2_gb_month_rate, active)
VALUES ('EVEO Dedicated Bare-Metal + R2 (BRL)', 'BRL', 0.0450, 0.0120, 0.3500, 0.0850, TRUE)
ON CONFLICT (model_name) DO NOTHING;

INSERT INTO finops_budgets (system_slug, monthly_budget_amount, alert_threshold_pct) VALUES
  ('tempo-agro', 1200.00, 85),
  ('legalpro-360', 1000.00, 85),
  ('sistema-insight', 1500.00, 85),
  ('contdigital', 900.00, 85),
  ('aios-ars-matraix', 600.00, 85),
  ('ars-factory', 450.00, 85),
  ('colibri-hub', 500.00, 85),
  ('cidade-do-agro', 400.00, 85),
  ('nadia-project-manager', 350.00, 85),
  ('gestao-de-marketing', 350.00, 85),
  ('edital-reader', 200.00, 85),
  ('coolify-core', 400.00, 85)
ON CONFLICT (system_slug) DO NOTHING;

INSERT INTO permissions (code, resource, action, description) VALUES
  ('omnichannel:manage', 'omnichannel', 'manage', 'Gerir canais, regras de roteamento omnichannel e relatorios agendados'),
  ('finops:manage', 'finops', 'manage', 'Visualizar e configurar modelos de custo e orcamentos FinOps 360')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug IN ('super_admin', 'cto_ops', 'cpo_product') AND p.code IN ('omnichannel:manage', 'finops:manage')
ON CONFLICT DO NOTHING;
