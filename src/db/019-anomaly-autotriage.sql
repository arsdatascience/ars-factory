-- 019-anomaly-autotriage.sql
-- Automated Anomaly Verification & Lifecycle (open, confirmed, auto_corrected, false_positive, suppressed)

CREATE TABLE IF NOT EXISTS anomaly_triage_records (
  id BIGSERIAL PRIMARY KEY,
  fingerprint VARCHAR(128) NOT NULL UNIQUE,
  source VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('critical', 'warn', 'info')),
  title VARCHAR(220) NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'confirmed', 'auto_corrected', 'false_positive', 'suppressed')),
  verification_note TEXT NOT NULL DEFAULT '',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_anomaly_triage_status ON anomaly_triage_records(status, last_seen_at DESC);
