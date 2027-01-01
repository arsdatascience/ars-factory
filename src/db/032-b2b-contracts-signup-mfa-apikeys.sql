-- 032-b2b-contracts-signup-mfa-apikeys.sql
-- SaaS-3: Managed B2B Contracts, Closed Invitation Onboarding (`/signup`), Native TOTP MFA, OIDC SSO & Scoped SHA-256 API Keys

-- 1. TOTP MFA Secret (AES-256-GCM encrypted via crypto-vault.ts) & Recovery Code Hashes on team_users
ALTER TABLE team_users
  ADD COLUMN IF NOT EXISTS mfa_totp_secret_enc TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mfa_recovery_hashes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Managed B2B Commercial Contracts (replaces open unmanaged checkout in initial SaaS phases)
CREATE TABLE IF NOT EXISTS tenant_b2b_contracts (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contract_code VARCHAR(64) NOT NULL UNIQUE,
  plan_tier VARCHAR(32) NOT NULL CHECK (plan_tier IN ('starter', 'pro', 'enterprise', 'enterprise_internal')),
  max_systems INTEGER NOT NULL DEFAULT 10 CHECK (max_systems > 0),
  max_containers INTEGER NOT NULL DEFAULT 100 CHECK (max_containers > 0),
  max_monthly_llm_tokens BIGINT NOT NULL DEFAULT 1000000 CHECK (max_monthly_llm_tokens >= 0),
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'suspended', 'expired')),
  valid_until TIMESTAMPTZ,
  notes VARCHAR(400) NOT NULL DEFAULT '',
  created_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_b2b_contracts_tenant ON tenant_b2b_contracts(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_b2b_contracts_creator ON tenant_b2b_contracts(created_by);

-- Seed Founder Tenant #1 internal enterprise contract
INSERT INTO tenant_b2b_contracts (
  tenant_id, contract_code, plan_tier, max_systems, max_containers, max_monthly_llm_tokens, status, notes
) VALUES (
  '00000000-0000-4000-a000-000000000001'::uuid,
  'CTR-ARS-FOUNDER-0001',
  'enterprise_internal',
  500,
  5000,
  50000000,
  'active',
  'Contrato interno permanente — Ars Data Science (EVEO Cloud)'
)
ON CONFLICT (contract_code) DO NOTHING;

-- 3. Closed B2B Onboarding Invitations (`ars_inv_...` hashed via SHA-256)
CREATE TABLE IF NOT EXISTS tenant_invitations (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contract_id BIGINT REFERENCES tenant_b2b_contracts(id) ON DELETE SET NULL,
  email VARCHAR(160) NOT NULL,
  invited_name VARCHAR(120) NOT NULL DEFAULT '',
  job_title VARCHAR(80) NOT NULL DEFAULT '',
  role_slug VARCHAR(48) NOT NULL DEFAULT 'cto_ops',
  token_sha256 CHAR(64) NOT NULL UNIQUE CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
  invited_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_invites_tenant ON tenant_invitations(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_invites_contract ON tenant_invitations(contract_id);
CREATE INDEX IF NOT EXISTS idx_tenant_invites_inviter ON tenant_invitations(invited_by);
CREATE INDEX IF NOT EXISTS idx_tenant_invites_accepter ON tenant_invitations(accepted_user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_invites_email ON tenant_invitations(LOWER(email));

-- 4. Per-Tenant Corporate OIDC / Cloudflare Access SSO Providers
CREATE TABLE IF NOT EXISTS tenant_sso_providers (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider_type VARCHAR(32) NOT NULL CHECK (provider_type IN ('cloudflare_access', 'oidc_google', 'oidc_entra', 'oidc_okta')),
  issuer_url VARCHAR(260) NOT NULL,
  audience_tag VARCHAR(160) NOT NULL,
  email_domain VARCHAR(120) NOT NULL,
  default_role_slug VARCHAR(48) NOT NULL DEFAULT 'viewer',
  jit_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tenant_sso_domain UNIQUE (tenant_id, provider_type, email_domain)
);

CREATE INDEX IF NOT EXISTS idx_tenant_sso_tenant ON tenant_sso_providers(tenant_id);

-- 5. Scoped SHA-256 Ingest & Automation API Keys (`ars_ing_...` / `ars_live_...`)
CREATE TABLE IF NOT EXISTS tenant_api_keys (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  key_prefix VARCHAR(20) NOT NULL,
  key_last4 CHAR(4) NOT NULL,
  key_sha256 CHAR(64) NOT NULL UNIQUE CHECK (key_sha256 ~ '^[0-9a-f]{64}$'),
  scopes JSONB NOT NULL DEFAULT '["ingest:otlp"]'::jsonb,
  created_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_api_keys_tenant ON tenant_api_keys(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_api_keys_creator ON tenant_api_keys(created_by);

-- 6. RBAC Permissions for SaaS B2B Governance
INSERT INTO permissions (code, resource, action, description) VALUES
  ('saas:manage', 'saas', 'manage', 'Gerir contratos B2B, tenants clientes e convites de onboarding'),
  ('tenant:catalog', 'tenant', 'catalog', 'Cadastrar sistemas dinamicos, chaves de API e politicas do workspace')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.slug = 'super_admin' AND p.code IN ('saas:manage', 'tenant:catalog')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'tenant:catalog'
WHERE r.slug IN ('cto_ops', 'cpo_product')
ON CONFLICT DO NOTHING;

-- Re-grant new tables/sequences to `factory_app`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO factory_app', current_schema());
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO factory_app', current_schema());
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
