-- Persistent per-container network QoS policies
CREATE TABLE IF NOT EXISTS network_guard_policies (
  container_name TEXT PRIMARY KEY,
  tx_mbps INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_network_guard_policies_updated
  ON network_guard_policies(updated_at DESC);
