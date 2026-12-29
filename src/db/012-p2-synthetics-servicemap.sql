-- 012-p2-synthetics-servicemap.sql
-- P2: Synthetic Journeys & API Assertions

CREATE TABLE IF NOT EXISTS synthetic_monitors (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  method VARCHAR(12) NOT NULL DEFAULT 'GET' CHECK (method IN ('GET', 'POST', 'HEAD')),
  url TEXT NOT NULL,
  expected_status INTEGER NOT NULL DEFAULT 200 CHECK (expected_status >= 100 AND expected_status <= 599),
  max_latency_ms INTEGER NOT NULL DEFAULT 2000 CHECK (max_latency_ms >= 50 AND max_latency_ms <= 30000),
  json_key_assertion VARCHAR(120) NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_synthetic_monitors_sys_name UNIQUE (system_slug, name)
);

CREATE TABLE IF NOT EXISTS synthetic_runs (
  id BIGSERIAL PRIMARY KEY,
  monitor_id BIGINT NOT NULL REFERENCES synthetic_monitors(id) ON DELETE CASCADE,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  passed BOOLEAN NOT NULL,
  http_status INTEGER,
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  error_message TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_synthetic_runs_mon_time ON synthetic_runs(monitor_id, ran_at DESC);

INSERT INTO permissions (code, resource, action, description) VALUES
  ('synthetics:manage', 'synthetics', 'manage', 'Gerir e executar monitores sintéticos e Service Map')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug IN ('super_admin', 'cto_ops', 'cpo_product', 'dev') AND p.code = 'synthetics:manage'
ON CONFLICT DO NOTHING;

INSERT INTO synthetic_monitors (system_slug, name, method, url, expected_status, max_latency_ms, json_key_assertion) VALUES
  ('ars-factory', 'Factory Health API', 'GET', 'http://127.0.0.1:3000/health', 200, 500, 'status'),
  ('ars-factory', 'Factory Ready DB Check', 'GET', 'http://127.0.0.1:3000/ready', 200, 800, 'status'),
  ('insight-clinico', 'Insight Clínico Edge', 'GET', 'https://insight.arsdatascience.com.br', 200, 3000, ''),
  ('cont-digital', 'ContDigital API Edge', 'GET', 'https://contdigital.arsdatascience.com', 200, 3000, ''),
  ('legalpro', 'LegalPro 360 Edge', 'GET', 'https://legalpro360.arsdatascience.com', 200, 3000, ''),
  ('arsclaw', 'ARS AI Platform Edge', 'GET', 'https://aifactory.arsdatascience.com.br', 200, 3000, '')
ON CONFLICT (system_slug, name) DO NOTHING;
