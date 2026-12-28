-- Team Operations, Dev & Support Tasks with SLA tracking
CREATE TABLE IF NOT EXISTS team_tasks (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system_slug TEXT NOT NULL DEFAULT 'coolify-core',
  task_type TEXT NOT NULL DEFAULT 'dev',
  priority TEXT NOT NULL DEFAULT 'P2',
  status TEXT NOT NULL DEFAULT 'triage',
  assignee TEXT NOT NULL DEFAULT 'Não atribuído',
  sla_hours INTEGER NOT NULL DEFAULT 24,
  due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  blocked_reason TEXT NOT NULL DEFAULT '',
  source_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_team_tasks_status_priority
  ON team_tasks(status, priority, due_at);

CREATE INDEX IF NOT EXISTS idx_team_tasks_system
  ON team_tasks(system_slug, updated_at DESC);
