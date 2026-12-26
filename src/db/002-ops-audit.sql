CREATE TABLE IF NOT EXISTS ops_audit_log (
    id BIGSERIAL PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    category TEXT NOT NULL CHECK (category IN ('security', 'ops')),
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    actor_ip TEXT NOT NULL DEFAULT 'unknown',
    confirm_provided BOOLEAN NOT NULL DEFAULT FALSE,
    ok BOOLEAN NOT NULL,
    status_code INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    params JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_excerpt TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_ops_audit_log_ts ON ops_audit_log (created_at DESC, id DESC);
