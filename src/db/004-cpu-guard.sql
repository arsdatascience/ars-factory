-- 004-cpu-guard.sql
-- Persists container vCPU, CPU shares, and cpuset policies in Ars Factory PostgreSQL.

CREATE TABLE IF NOT EXISTS cpu_guard_policies (
    container_name VARCHAR(128) PRIMARY KEY,
    system_slug VARCHAR(64) NOT NULL DEFAULT 'coolify-core',
    coolify_kind VARCHAR(32),
    coolify_uuid VARCHAR(64),
    cpus NUMERIC(6, 2) NOT NULL,
    cpu_shares INTEGER NOT NULL DEFAULT 1024,
    cpuset_cpus VARCHAR(64),
    source VARCHAR(32) NOT NULL DEFAULT 'manual',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cpu_guard_sys ON cpu_guard_policies (system_slug);
