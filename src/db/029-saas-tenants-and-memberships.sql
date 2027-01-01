-- 029-saas-tenants-and-memberships.sql
-- SaaS-1 (Part 1): Founder Tenant #1, Organizations (`tenants`), Multi-Org Memberships, and Active Tenant Helper

CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,64}$'),
  name VARCHAR(140) NOT NULL,
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'pro' CHECK (plan_tier IN ('starter', 'pro', 'enterprise', 'enterprise_internal')),
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'suspended', 'archived')),
  encrypted_dek TEXT NOT NULL DEFAULT '',
  allowed_email_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  hermes_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  safe_services JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed Founder Tenant #1: Ars Data Science (EVEO Cloud)
INSERT INTO tenants (
  id, slug, name, plan_tier, status, allowed_email_domains, hermes_projects, safe_services
) VALUES (
  '00000000-0000-4000-a000-000000000001'::uuid,
  'ars-data-science',
  'Ars Data Science (EVEO Cloud)',
  'enterprise_internal',
  'active',
  '["arsdatascience.com.br", "arsdatascience.com"]'::jsonb,
  '["ars-factory","tempo-agro","contdigital","sistema-insight","cidade-do-agro","legalpro","colibri","edital-reader","aios-matraix","marketing"]'::jsonb,
  '["pqc-ipset","earlyoom","coletor-seguranca","coletor-saude","coletor-dados","hermes-projects-gate","hermes-wake-gate","fail2ban","crowdsec-firewall-bouncer","cloudflared","contdigital-proxy-network"]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  updated_at = NOW();

-- Helper returning transaction-local active tenant UUID (defaults to Founder Tenant #1 for legacy background workers)
CREATE OR REPLACE FUNCTION app_active_tenant_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  raw_tid TEXT := COALESCE(current_setting('app.current_tenant_id', true), '');
BEGIN
  IF raw_tid = '' OR raw_tid = 'NONE' THEN
    RETURN '00000000-0000-4000-a000-000000000001'::uuid;
  END IF;
  RETURN raw_tid::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN '00000000-0000-4000-a000-000000000001'::uuid;
END;
$$;

-- Multi-Organization User Memberships (RBAC per Tenant)
CREATE TABLE IF NOT EXISTS tenant_memberships (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES team_users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user ON tenant_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_role ON tenant_memberships(role_id);

-- Backfill existing team_users into Founder Tenant #1 preserving their highest RBAC role
INSERT INTO tenant_memberships (tenant_id, user_id, role_id, is_owner)
SELECT
  '00000000-0000-4000-a000-000000000001'::uuid,
  u.id,
  COALESCE(
    (SELECT ur.role_id FROM user_roles ur WHERE ur.user_id = u.id ORDER BY ur.role_id ASC LIMIT 1),
    (SELECT r.id FROM roles r WHERE r.slug = 'viewer' LIMIT 1)
  ),
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = u.id AND r.slug = 'super_admin'
  )
FROM team_users u
WHERE EXISTS (SELECT 1 FROM roles)
ON CONFLICT (tenant_id, user_id) DO NOTHING;

-- Bind active_tenant_id onto user_sessions for instant workspace switching
ALTER TABLE user_sessions
  ADD COLUMN IF NOT EXISTS active_tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL;

UPDATE user_sessions
SET active_tenant_id = '00000000-0000-4000-a000-000000000001'::uuid
WHERE active_tenant_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_sessions_tenant ON user_sessions(active_tenant_id);
