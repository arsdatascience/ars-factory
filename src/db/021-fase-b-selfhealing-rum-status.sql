-- 021-fase-b-selfhealing-rum-status.sql
-- Pillar 3: Autonomous Self-Healing Playbooks
-- Pillar 4: Real User Monitoring (RUM Core Web Vitals) & Queues
-- Pillar 5: Public Status Page (/status)

CREATE TABLE IF NOT EXISTS self_healing_policies (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(140) NOT NULL,
  trigger_condition VARCHAR(64) NOT NULL CHECK (trigger_condition IN ('container_unhealthy', 'memory_pressure_90', 'disk_above_88', 'slo_burn_fast')),
  action_type VARCHAR(48) NOT NULL CHECK (action_type IN ('graceful_restart', 'hermes_check', 'disk_prune_safe', 'log_snapshot')),
  autonomous_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  cooldown_minutes INTEGER NOT NULL DEFAULT 30 CHECK (cooldown_minutes >= 5 AND cooldown_minutes <= 1440),
  last_executed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS self_healing_executions (
  id BIGSERIAL PRIMARY KEY,
  policy_id INTEGER REFERENCES self_healing_policies(id) ON DELETE SET NULL,
  target_name VARCHAR(160) NOT NULL,
  mode VARCHAR(16) NOT NULL CHECK (mode IN ('dry_run', 'autonomous', 'manual')),
  outcome VARCHAR(24) NOT NULL CHECK (outcome IN ('executed', 'skipped_cooldown', 'blocked_safety', 'failed')),
  detail TEXT NOT NULL DEFAULT '',
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_self_healing_exec_time ON self_healing_executions(executed_at DESC);

CREATE TABLE IF NOT EXISTS rum_telemetry_events (
  id BIGSERIAL PRIMARY KEY,
  system_slug VARCHAR(64) NOT NULL,
  route_path VARCHAR(160) NOT NULL DEFAULT '/',
  lcp_ms INTEGER CHECK (lcp_ms IS NULL OR lcp_ms >= 0),
  inp_ms INTEGER CHECK (inp_ms IS NULL OR inp_ms >= 0),
  cls_score NUMERIC(6,4) CHECK (cls_score IS NULL OR cls_score >= 0),
  js_errors INTEGER NOT NULL DEFAULT 0 CHECK (js_errors >= 0),
  user_agent VARCHAR(160) NOT NULL DEFAULT '',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rum_sys_time ON rum_telemetry_events(system_slug, recorded_at DESC);

INSERT INTO self_healing_policies (slug, title, trigger_condition, action_type, autonomous_enabled, cooldown_minutes) VALUES
  ('auto-restart-unhealthy', 'Reinício Gracioso de Container Unhealthy (Não-DB)', 'container_unhealthy', 'graceful_restart', FALSE, 30),
  ('hermes-pressure-check', 'Diagnóstico Hermes em Pressão de Memória > 90%', 'memory_pressure_90', 'hermes_check', TRUE, 20),
  ('safe-disk-guard-check', 'Saneamento Seguro de Disco > 88%', 'disk_above_88', 'disk_prune_safe', FALSE, 60)
ON CONFLICT (slug) DO NOTHING;
