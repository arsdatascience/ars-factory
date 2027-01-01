-- 033-systems-criticality-column.sql
-- Add criticality tier column to systems catalog (egress_policy already exists from 023)

ALTER TABLE systems
  ADD COLUMN IF NOT EXISTS criticality VARCHAR(16) NOT NULL DEFAULT 'tier1'
  CHECK (criticality IN ('tier0', 'tier1', 'tier2', 'tier3'));
