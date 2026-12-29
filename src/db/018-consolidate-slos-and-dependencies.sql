-- 018-consolidate-slos-and-dependencies.sql
-- 1) Consolidate redundant SLOs (1 clean availability SLO per real system) and add the 4 missing systems.
-- 2) Create system_dependencies table for declared + discovered cross-system dependencies.

DELETE FROM service_slos WHERE name IN (
  'Disponibilidade Hermes Agent (30d)',
  'Disponibilidade Stack LGTM (30d)',
  'Disponibilidade SOC & CrowdSec (30d)',
  'Disponibilidade Bancos & Backups (30d)'
);

INSERT INTO service_slos (system_slug, name, sli_type, target_percent, window_days, burn_rate_fast_threshold, burn_rate_slow_threshold) VALUES
  ('colibri-hub', 'Disponibilidade Colibri Hub (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('nadia-project-manager', 'Disponibilidade Nad.IA Project Manager (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('gestao-de-marketing', 'Disponibilidade Gestão de Marketing (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('edital-reader', 'Disponibilidade Edital Reader (30d)', 'availability', 99.500, 30, 14.40, 6.00)
ON CONFLICT (system_slug, name) DO NOTHING;

CREATE TABLE IF NOT EXISTS system_dependencies (
  id BIGSERIAL PRIMARY KEY,
  source_system VARCHAR(64) NOT NULL,
  target_system VARCHAR(64) NOT NULL,
  dependency_type VARCHAR(32) NOT NULL DEFAULT 'docker_network' CHECK (dependency_type IN ('docker_network', 'otel_trace', 'declared_api')),
  detail TEXT NOT NULL DEFAULT '',
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sys_dep_pair UNIQUE (source_system, target_system, dependency_type)
);

CREATE INDEX IF NOT EXISTS idx_sys_dep_src ON system_dependencies(source_system);
CREATE INDEX IF NOT EXISTS idx_sys_dep_tgt ON system_dependencies(target_system);
