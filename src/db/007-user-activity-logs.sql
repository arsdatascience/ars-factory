-- Persistent audit trail of Coolify logins/changes, SSH/IDE/Agent sessions, and sudo commands
CREATE TABLE IF NOT EXISTS user_activity_events (
  id BIGSERIAL PRIMARY KEY,
  event_uid TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '—',
  origin_ip TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'system',
  target TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_activity_events_occurred
  ON user_activity_events(occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_activity_events_source_actor
  ON user_activity_events(source, actor, occurred_at DESC);
