-- 008-users-rbac.sql
-- Enterprise Users, Roles, Granular Permissions, System Scopes, and Sessions (RBAC)

CREATE TABLE IF NOT EXISTS team_users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  job_title VARCHAR(80) NOT NULL DEFAULT '',
  password_hash TEXT,
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(48) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS permissions (
  id SERIAL PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  resource VARCHAR(48) NOT NULL,
  action VARCHAR(48) NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id BIGINT NOT NULL REFERENCES team_users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  granted_by BIGINT REFERENCES team_users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS user_system_scopes (
  user_id BIGINT NOT NULL REFERENCES team_users(id) ON DELETE CASCADE,
  system_slug VARCHAR(64) NOT NULL,
  access_level VARCHAR(24) NOT NULL DEFAULT 'viewer' CHECK (access_level IN ('admin', 'operator', 'viewer')),
  PRIMARY KEY (user_id, system_slug)
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES team_users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, created_at DESC);

-- Link existing operational tables to team_users
ALTER TABLE team_tasks ADD COLUMN IF NOT EXISTS assignee_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL;
ALTER TABLE ops_audit_log ADD COLUMN IF NOT EXISTS actor_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL;
ALTER TABLE user_activity_events ADD COLUMN IF NOT EXISTS actor_user_id BIGINT REFERENCES team_users(id) ON DELETE SET NULL;

-- Seed default RBAC roles
INSERT INTO roles (slug, name, description) VALUES
  ('super_admin', 'Super Admin (CEO / Root)', 'Acesso irrestrito a todos os sistemas, seguranca, infraestrutura e gestao de usuarios.'),
  ('cto_ops', 'CTO / Infra & Ops', 'Governanca completa de CPU/RAM/Rede, deploys, seguranca SOC, disco e equipe.'),
  ('cpo_product', 'CPO / Produto & SLA', 'Gestao de tarefas, SLA, observabilidade dos sistemas, auditoria e leitura executiva.'),
  ('dev', 'Desenvolvedor', 'Gestao de tarefas Dev, visualizacao de logs, metricas e sistemas atribuidos.'),
  ('support', 'Suporte N1/N2', 'Triagem de chamados, fila SLA, leitura de logs e diagnostico de sistemas atribuidos.'),
  ('viewer', 'Observador', 'Acesso somente leitura aos paineis e metricas autorizadas.')
ON CONFLICT (slug) DO NOTHING;

-- Seed granular permissions
INSERT INTO permissions (code, resource, action, description) VALUES
  ('tasks:read', 'tasks', 'read', 'Visualizar tarefas, Kanban, SLA e radar de equipe'),
  ('tasks:write', 'tasks', 'write', 'Criar, atribuir, mover e concluir tarefas'),
  ('infra:govern', 'infra', 'govern', 'Ajustar tetos de CPU, RAM, Swap e QoS de Rede'),
  ('disk:prune', 'disk', 'prune', 'Armar Guardiao de Disco e executar limpeza seletiva'),
  ('security:manage', 'security', 'manage', 'Gerir CrowdSec, Fail2ban, WireGuard e politicas SOC'),
  ('users:manage', 'users', 'manage', 'Cadastrar usuarios, atribuir papeis RBAC e revogar sessoes'),
  ('audit:read', 'audit', 'read', 'Consultar trilhas de auditoria e logs persistidos')
ON CONFLICT (code) DO NOTHING;

-- Map roles -> permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.slug IN ('super_admin', 'cto_ops')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('tasks:read', 'tasks:write', 'audit:read')
WHERE r.slug = 'cpo_product'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('tasks:read', 'tasks:write', 'audit:read')
WHERE r.slug = 'dev'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('tasks:read', 'tasks:write')
WHERE r.slug = 'support'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('tasks:read')
WHERE r.slug = 'viewer'
ON CONFLICT DO NOTHING;

-- Seed initial executive team
INSERT INTO team_users (name, email, job_title, status) VALUES
  ('Denis May', 'denismay@arsdatascience.com.br', 'CEO', 'active'),
  ('Mayara May', 'mayramay@arsdatascience.com.br', 'CTO', 'active'),
  ('Saturno Abreu', 'saturnoabreu@arsdatascience.com.br', 'CPO', 'active'),
  ('Ars Data Science', 'suporte@arsdatascience.com.br', 'Suporte / Operações', 'active')
ON CONFLICT (email) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM team_users u JOIN roles r ON r.slug = 'super_admin' WHERE u.email = 'denismay@arsdatascience.com.br'
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM team_users u JOIN roles r ON r.slug = 'cto_ops' WHERE u.email = 'mayramay@arsdatascience.com.br'
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM team_users u JOIN roles r ON r.slug = 'cpo_product' WHERE u.email = 'saturnoabreu@arsdatascience.com.br'
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM team_users u JOIN roles r ON r.slug = 'support' WHERE u.email = 'suporte@arsdatascience.com.br'
ON CONFLICT DO NOTHING;

INSERT INTO user_system_scopes (user_id, system_slug, access_level)
SELECT id, '*', CASE
  WHEN email IN ('denismay@arsdatascience.com.br', 'mayramay@arsdatascience.com.br') THEN 'admin'
  ELSE 'operator'
END
FROM team_users
WHERE email IN ('denismay@arsdatascience.com.br', 'mayramay@arsdatascience.com.br', 'saturnoabreu@arsdatascience.com.br', 'suporte@arsdatascience.com.br')
ON CONFLICT DO NOTHING;
