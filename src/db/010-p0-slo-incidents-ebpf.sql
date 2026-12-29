-- 010-p0-slo-incidents-ebpf.sql
-- P0 Gold-Standard Enterprise Governance:
-- 1) SLOs & Error Budgets (service_slos, slo_evaluations)
-- 2) Incident Management, Timeline, On-Call & Runbooks (incidents, incident_events, on_call_schedules, incident_runbooks)
-- 3) eBPF Runtime Threat Detection (ebpf_runtime_events)

-- ============================================================================
-- 1. SLOs & Error Budgets
-- ============================================================================
CREATE TABLE IF NOT EXISTS service_slos (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  sli_type VARCHAR(32) NOT NULL CHECK (sli_type IN ('availability', 'latency_p95', 'error_rate')),
  target_percent NUMERIC(6,3) NOT NULL CHECK (target_percent > 0 AND target_percent <= 100),
  latency_threshold_ms INTEGER CHECK (latency_threshold_ms IS NULL OR latency_threshold_ms > 0),
  window_days INTEGER NOT NULL DEFAULT 30 CHECK (window_days IN (7, 14, 30, 90)),
  burn_rate_fast_threshold NUMERIC(6,2) NOT NULL DEFAULT 14.40 CHECK (burn_rate_fast_threshold > 0),
  burn_rate_slow_threshold NUMERIC(6,2) NOT NULL DEFAULT 6.00 CHECK (burn_rate_slow_threshold > 0),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_service_slos_sys_name UNIQUE (system_slug, name)
);

CREATE TABLE IF NOT EXISTS slo_evaluations (
  id BIGSERIAL PRIMARY KEY,
  slo_id BIGINT NOT NULL REFERENCES service_slos(id) ON DELETE CASCADE,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sli_current_percent NUMERIC(7,4) NOT NULL CHECK (sli_current_percent >= 0 AND sli_current_percent <= 100),
  error_budget_remaining_percent NUMERIC(8,4) NOT NULL,
  burn_rate_1h NUMERIC(8,3) NOT NULL DEFAULT 0,
  burn_rate_6h NUMERIC(8,3) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL CHECK (status IN ('healthy', 'warning', 'burning_fast', 'exhausted')),
  sample_count INTEGER NOT NULL DEFAULT 0 CHECK (sample_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_slo_eval_slo_time ON slo_evaluations(slo_id, evaluated_at DESC);

-- ============================================================================
-- 2. On-Call, Runbooks & Incidents (MTTA/MTTR State Machine)
-- ============================================================================
CREATE TABLE IF NOT EXISTS on_call_schedules (
  id SERIAL PRIMARY KEY,
  team_scope VARCHAR(64) NOT NULL UNIQUE,
  primary_user_id BIGINT NOT NULL REFERENCES team_users(id) ON DELETE RESTRICT,
  secondary_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  escalation_minutes INTEGER NOT NULL DEFAULT 15 CHECK (escalation_minutes >= 1 AND escalation_minutes <= 1440),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incident_runbooks (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(140) NOT NULL,
  category VARCHAR(32) NOT NULL CHECK (category IN ('availability', 'memory', 'cpu', 'security', 'disk', 'database')),
  ops_action VARCHAR(64),
  steps_markdown TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incidents (
  id BIGSERIAL PRIMARY KEY,
  incident_key VARCHAR(48) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system_slug VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('sev1', 'sev2', 'sev3', 'sev4')),
  status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'mitigated', 'resolved')),
  source VARCHAR(32) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'slo_burn', 'ebpf_falco', 'prometheus', 'blackbox', 'oom')),
  slo_id BIGINT REFERENCES service_slos(id) ON DELETE SET NULL,
  runbook_id INTEGER REFERENCES incident_runbooks(id) ON DELETE SET NULL,
  commander_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  opened_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ,
  mitigated_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  mtta_seconds INTEGER GENERATED ALWAYS AS (
    CASE WHEN acknowledged_at IS NOT NULL
      THEN GREATEST(0, EXTRACT(EPOCH FROM (acknowledged_at - opened_at))::INTEGER)
      ELSE NULL
    END
  ) STORED,
  mttr_seconds INTEGER GENERATED ALWAYS AS (
    CASE WHEN resolved_at IS NOT NULL
      THEN GREATEST(0, EXTRACT(EPOCH FROM (resolved_at - opened_at))::INTEGER)
      ELSE NULL
    END
  ) STORED,
  postmortem_summary TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_status_sev ON incidents(status, severity, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_system ON incidents(system_slug, opened_at DESC);

CREATE TABLE IF NOT EXISTS incident_events (
  id BIGSERIAL PRIMARY KEY,
  incident_id BIGINT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('opened', 'acknowledged', 'mitigated', 'resolved', 'reopened', 'comment', 'runbook_executed', 'escalated')),
  actor_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL DEFAULT 'system',
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_events_inc ON incident_events(incident_id, created_at ASC);

-- ============================================================================
-- 3. eBPF Runtime Threat Detection (Falco)
-- ============================================================================
CREATE TABLE IF NOT EXISTS ebpf_runtime_events (
  id BIGSERIAL PRIMARY KEY,
  event_hash VARCHAR(64) NOT NULL UNIQUE,
  rule_name VARCHAR(160) NOT NULL,
  priority VARCHAR(24) NOT NULL CHECK (priority IN ('Emergency', 'Alert', 'Critical', 'Error', 'Warning', 'Notice', 'Informational', 'Debug')),
  mitre_tactic VARCHAR(64) NOT NULL DEFAULT '',
  mitre_technique VARCHAR(32) NOT NULL DEFAULT '',
  system_slug VARCHAR(64) NOT NULL DEFAULT 'host',
  container_name VARCHAR(160) NOT NULL DEFAULT '',
  process_name VARCHAR(160) NOT NULL DEFAULT '',
  user_name VARCHAR(64) NOT NULL DEFAULT '',
  output TEXT NOT NULL,
  raw_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ebpf_events_time ON ebpf_runtime_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_ebpf_events_sys ON ebpf_runtime_events(system_slug, priority, acknowledged);

-- ============================================================================
-- 4. RBAC Permissions + Seeds
-- ============================================================================
INSERT INTO permissions (code, resource, action, description) VALUES
  ('slo:manage', 'slo', 'manage', 'Criar, editar e avaliar SLOs e Error Budgets'),
  ('incidents:manage', 'incidents', 'manage', 'Abrir, reconhecer, mitigar, resolver incidentes e gerenciar plantao On-Call'),
  ('ebpf:read', 'ebpf', 'read', 'Visualizar e reconhecer eventos de seguranca runtime eBPF (Falco)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug IN ('super_admin', 'cto_ops') AND p.code IN ('slo:manage', 'incidents:manage', 'ebpf:read')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('incidents:manage', 'ebpf:read')
WHERE r.slug IN ('cpo_product', 'dev', 'support')
ON CONFLICT DO NOTHING;

-- Seed default Runbooks
INSERT INTO incident_runbooks (slug, title, category, ops_action, steps_markdown) VALUES
  ('slo-burn-triage', 'Triagem de Queima Rápida de Error Budget (SLO)', 'availability', 'hermes_check', '1. Verificar probes Blackbox e status 5xx no Traefik.\n2. Checar últimos deploys no Coolify e logs no Loki.\n3. Se regressão confirmada, realizar rollback imediato.'),
  ('oom-remediation', 'Contenção de Pressão de Memória / OOM Kill', 'memory', 'hermes_check', '1. Inspecionar containers com maior uso de RAM em Memoria Server 1.\n2. Verificar PSI memory some/full e uso de swap.\n3. Ajustar teto cgroup ou reiniciar container anômalo com graceful SIGTERM.'),
  ('ebpf-container-escape', 'Resposta a Alerta Runtime eBPF (Shell / Privilege Escalation)', 'security', NULL, '1. Isolar container suspeito e inspecionar processos via docker top.\n2. Verificar sessões SSH/WireGuard e logs do Loki.\n3. Revogar credenciais expostas e reconstruir imagem.'),
  ('traefik-5xx-recovery', 'Recuperação de Erro 5xx / Upstream Unreachable no Edge', 'availability', 'hermes_check', '1. Validar saúde dos containers upstream no Docker.\n2. Checar certificados TLS e rotas do Traefik.\n3. Reiniciar serviço degradado se necessário.'),
  ('postgres-pool-saturation', 'Saturação de Conexões / Locks no PostgreSQL', 'database', NULL, '1. Consultar pg_stat_activity e locks ativos.\n2. Verificar PgBouncer e transações idle in transaction.\n3. Encerrar queries presas se autorizado.')
ON CONFLICT (slug) DO NOTHING;

-- Seed default Availability SLOs for core systems
INSERT INTO service_slos (system_slug, name, sli_type, target_percent, window_days, burn_rate_fast_threshold, burn_rate_slow_threshold) VALUES
  ('ars-factory', 'Disponibilidade Core (30d)', 'availability', 99.900, 30, 14.40, 6.00),
  ('insight-clinico', 'Disponibilidade Produção (30d)', 'availability', 99.900, 30, 14.40, 6.00),
  ('cont-digital', 'Disponibilidade API Gateway (30d)', 'availability', 99.900, 30, 14.40, 6.00),
  ('legalpro', 'Disponibilidade LegalPro 360 (30d)', 'availability', 99.900, 30, 14.40, 6.00),
  ('arsclaw', 'Disponibilidade ARS AI / OpenClaw (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('hermes', 'Disponibilidade Hermes Agent (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('aios-ars-matraix', 'Disponibilidade AIOS-Ars & MatrAIx (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('cidade-do-agro', 'Disponibilidade Cidade do Agro (30d)', 'availability', 99.900, 30, 14.40, 6.00),
  ('coolify-edge', 'Disponibilidade Edge Traefik & Coolify (30d)', 'availability', 99.950, 30, 14.40, 6.00),
  ('observability', 'Disponibilidade Stack LGTM (30d)', 'availability', 99.500, 30, 14.40, 6.00),
  ('security-edge', 'Disponibilidade SOC & CrowdSec (30d)', 'availability', 99.950, 30, 14.40, 6.00),
  ('databases', 'Disponibilidade Bancos & Backups (30d)', 'availability', 99.950, 30, 14.40, 6.00)
ON CONFLICT (system_slug, name) DO NOTHING;

-- Seed initial global on-call schedule using first active user if present
INSERT INTO on_call_schedules (team_scope, primary_user_id, escalation_minutes)
SELECT 'global', id, 15 FROM team_users WHERE status = 'active' ORDER BY id ASC LIMIT 1
ON CONFLICT (team_scope) DO NOTHING;
