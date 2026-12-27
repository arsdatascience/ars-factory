-- 003-persistence-suite.sql
-- Persists Disk Guard configuration, container memory/swap policies (Host/Compose/Coolify),
-- and UI workspace preferences in Ars Factory PostgreSQL.

CREATE TABLE IF NOT EXISTS guard_policies (
    policy_key VARCHAR(64) PRIMARY KEY,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_status VARCHAR(64),
    last_message TEXT,
    last_freed_bytes BIGINT NOT NULL DEFAULT 0,
    last_run_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memory_guard_policies (
    container_name VARCHAR(128) PRIMARY KEY,
    compose_project VARCHAR(128) NOT NULL DEFAULT '',
    compose_service VARCHAR(128) NOT NULL DEFAULT '',
    system_slug VARCHAR(64) NOT NULL DEFAULT 'coolify-core',
    coolify_kind VARCHAR(32),
    coolify_uuid VARCHAR(64),
    memory_mb INTEGER NOT NULL,
    reservation_mb INTEGER NOT NULL DEFAULT 0,
    swap_total_mb INTEGER NOT NULL,
    swappiness INTEGER,
    source VARCHAR(32) NOT NULL DEFAULT 'manual',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mem_guard_sys ON memory_guard_policies (system_slug);
CREATE INDEX IF NOT EXISTS idx_mem_guard_compose ON memory_guard_policies (compose_project, compose_service)
    WHERE compose_project <> '' AND compose_service <> '';

CREATE TABLE IF NOT EXISTS workspace_preferences (
    id VARCHAR(64) PRIMARY KEY,
    palette VARCHAR(64) NOT NULL DEFAULT 'slate-blue',
    theme VARCHAR(16) NOT NULL DEFAULT 'dark',
    language VARCHAR(8) NOT NULL DEFAULT 'pt',
    sidebar_side VARCHAR(8) NOT NULL DEFAULT 'left',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
