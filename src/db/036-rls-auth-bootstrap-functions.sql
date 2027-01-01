-- 036-rls-auth-bootstrap-functions.sql
-- P0 Security Hardening: Narrow SECURITY DEFINER lookup functions allowing runtime role `factory_app`
-- (NOSUPERUSER NOBYPASSRLS) to run with `FACTORY_ENFORCE_RLS=true` without bypassing tenant isolation.
-- Uses `current_schema()` dynamically so both production (`public`) and isolated test schemas pass cleanly.

DO $$
DECLARE
  cur_schema TEXT := current_schema();
  fn_sig TEXT;
BEGIN
  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_lookup_api_key(p_sha256 TEXT)
    RETURNS TABLE (
      key_id TEXT,
      tenant_id TEXT,
      scopes JSONB,
      tenant_slug TEXT,
      tenant_name TEXT
    )
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
    BEGIN
      RETURN QUERY
      UPDATE tenant_api_keys k
      SET last_used_at = NOW()
      FROM tenants t
      WHERE k.key_sha256 = p_sha256
        AND k.tenant_id = t.id
        AND t.status IN ('active', 'trialing')
        AND k.revoked_at IS NULL
        AND (k.expires_at IS NULL OR k.expires_at > NOW())
      RETURNING k.id::text, k.tenant_id::text, k.scopes, t.slug::text, t.name::text;
    END;
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_lookup_invitation(p_sha256 TEXT)
    RETURNS TABLE (
      id TEXT,
      tenant_id TEXT,
      tenant_slug TEXT,
      tenant_name TEXT,
      tenant_status TEXT,
      plan_tier TEXT,
      contract_code TEXT,
      contract_status TEXT,
      email TEXT,
      invited_name TEXT,
      job_title TEXT,
      role_slug TEXT,
      expires_at TEXT,
      is_expired BOOLEAN,
      accepted_at TEXT
    )
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
    BEGIN
      RETURN QUERY
      SELECT
        i.id::text, i.tenant_id::text, t.slug::text, t.name::text,
        t.status::text, t.plan_tier::text,
        c.contract_code::text, c.status::text,
        i.email::text, i.invited_name::text, i.job_title::text, i.role_slug::text,
        i.expires_at::text, (i.expires_at <= NOW()),
        i.accepted_at::text
      FROM tenant_invitations i
      JOIN tenants t ON t.id = i.tenant_id
      LEFT JOIN tenant_b2b_contracts c ON c.id = i.contract_id
      WHERE i.token_sha256 = p_sha256
      LIMIT 1;
    END;
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_list_active_cf_auds()
    RETURNS TABLE (audience_tag TEXT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
      SELECT p.audience_tag::text
      FROM tenant_sso_providers p
      WHERE p.provider_type = 'cloudflare_access' AND p.enabled = TRUE;
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_list_user_memberships(p_user_id BIGINT)
    RETURNS TABLE (
      tenant_id TEXT,
      slug TEXT,
      name TEXT,
      plan_tier TEXT,
      status TEXT,
      role_slug TEXT,
      is_owner BOOLEAN
    )
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
      SELECT
        t.id::text, t.slug::text, t.name::text, t.plan_tier::text, t.status::text,
        r.slug::text, tm.is_owner
      FROM tenant_memberships tm
      JOIN tenants t ON t.id = tm.tenant_id
      JOIN roles r ON r.id = tm.role_id
      WHERE tm.user_id = p_user_id
        AND t.status IN ('active', 'trialing')
      ORDER BY (t.id = '00000000-0000-4000-a000-000000000001'::uuid) DESC, tm.joined_at ASC;
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_list_user_permissions(p_user_id BIGINT, p_tenant_id UUID)
    RETURNS TABLE (code TEXT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
      WITH mem_perms AS (
        SELECT DISTINCT p.code::text AS code
        FROM tenant_memberships tm
        JOIN role_permissions rp ON rp.role_id = tm.role_id
        JOIN permissions p ON p.id = rp.permission_id
        WHERE tm.user_id = p_user_id AND tm.tenant_id = p_tenant_id
      )
      SELECT code FROM mem_perms
      UNION
      SELECT DISTINCT p.code::text
      FROM user_roles ur
      JOIN role_permissions rp ON rp.role_id = ur.role_id
      JOIN permissions p ON p.id = rp.permission_id
      WHERE ur.user_id = p_user_id
        AND p_tenant_id = '00000000-0000-4000-a000-000000000001'::uuid
        AND NOT EXISTS (SELECT 1 FROM mem_perms);
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_admin_list_tenants()
    RETURNS TABLE (
      id TEXT,
      slug TEXT,
      name TEXT,
      plan_tier TEXT,
      status TEXT,
      allowed_email_domains JSONB,
      contract_code TEXT,
      contract_status TEXT,
      max_systems INTEGER,
      max_containers INTEGER,
      max_monthly_llm_tokens TEXT,
      valid_until TEXT,
      systems_count INTEGER,
      members_count INTEGER,
      active_keys_count INTEGER,
      created_at TEXT
    )
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
      SELECT
        t.id::text, t.slug::text, t.name::text, t.plan_tier::text, t.status::text, t.allowed_email_domains,
        c.contract_code::text, c.status::text,
        c.max_systems, c.max_containers, c.max_monthly_llm_tokens::text,
        c.valid_until::text,
        (SELECT COUNT(*)::int FROM systems s WHERE s.tenant_id = t.id AND s.is_active = TRUE),
        (SELECT COUNT(*)::int FROM tenant_memberships tm WHERE tm.tenant_id = t.id),
        (SELECT COUNT(*)::int FROM tenant_api_keys k WHERE k.tenant_id = t.id AND k.revoked_at IS NULL),
        t.created_at::text
      FROM tenants t
      LEFT JOIN LATERAL (
        SELECT bc.contract_code, bc.status, bc.max_systems, bc.max_containers, bc.max_monthly_llm_tokens, bc.valid_until
        FROM tenant_b2b_contracts bc
        WHERE bc.tenant_id = t.id
        ORDER BY bc.id DESC
        LIMIT 1
      ) c ON TRUE
      ORDER BY (t.id = '00000000-0000-4000-a000-000000000001'::uuid) DESC, t.created_at DESC;
    $b$;
  $fn$, cur_schema, cur_schema);

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION %I.rls_admin_list_invitations()
    RETURNS TABLE (
      id TEXT,
      tenant_id TEXT,
      tenant_name TEXT,
      contract_code TEXT,
      email TEXT,
      invited_name TEXT,
      role_slug TEXT,
      expires_at TEXT,
      accepted_at TEXT,
      created_at TEXT
    )
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = %I, pg_temp
    AS $b$
      SELECT
        i.id::text, i.tenant_id::text, t.name::text, c.contract_code::text,
        i.email::text, i.invited_name::text, i.role_slug::text,
        i.expires_at::text, i.accepted_at::text, i.created_at::text
      FROM tenant_invitations i
      JOIN tenants t ON t.id = i.tenant_id
      LEFT JOIN tenant_b2b_contracts c ON c.id = i.contract_id
      ORDER BY i.created_at DESC
      LIMIT 60;
    $b$;
  $fn$, cur_schema, cur_schema);

  FOREACH fn_sig IN ARRAY ARRAY[
    'rls_lookup_api_key(text)',
    'rls_lookup_invitation(text)',
    'rls_list_active_cf_auds()',
    'rls_list_user_memberships(bigint)',
    'rls_list_user_permissions(bigint, uuid)',
    'rls_admin_list_tenants()',
    'rls_admin_list_invitations()'
  ]
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory_app') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO factory_app', cur_schema, fn_sig);
    END IF;
  END LOOP;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;
