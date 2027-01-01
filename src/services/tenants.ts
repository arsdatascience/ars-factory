import { createHash, randomBytes, randomUUID } from "node:crypto";
import { config } from "../config.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { encryptSecret } from "./crypto-vault.js";
import { generateRecoveryCodes, verifyTotpCode } from "./mfa-totp.js";
import { hashPassword } from "./users.js";

export interface WorkspaceSummary {
  tenantId: string;
  slug: string;
  name: string;
  planTier: string;
  status: string;
  roleSlug: string;
  isOwner: boolean;
}

export interface B2bTenantContractView {
  tenantId: string;
  slug: string;
  name: string;
  planTier: string;
  status: string;
  allowedEmailDomains: string[];
  contractCode: string | null;
  contractStatus: string | null;
  maxSystems: number;
  maxContainers: number;
  maxMonthlyLlmTokens: number;
  validUntil: string | null;
  systemsCount: number;
  membersCount: number;
  activeApiKeysCount: number;
  createdAt: string;
}

export interface InvitationInspection {
  valid: boolean;
  reason?: string;
  invitation?: {
    id: string;
    tenantId: string;
    tenantSlug: string;
    tenantName: string;
    planTier: string;
    contractCode: string | null;
    email: string;
    invitedName: string;
    jobTitle: string;
    roleSlug: string;
    expiresAt: string;
  };
}

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

export function generateRawInvitationToken(): { rawToken: string; tokenSha256: string } {
  const rawToken = `ars_inv_${randomBytes(24).toString("base64url")}`;
  return {
    rawToken,
    tokenSha256: hashInvitationToken(rawToken)
  };
}

export async function listUserWorkspaces(userId: number | null, isRootToken: boolean): Promise<WorkspaceSummary[]> {
  if (!pool) {
    return [{
      tenantId: FOUNDER_TENANT_ID,
      slug: "ars-data-science",
      name: "Ars Data Science (EVEO Cloud)",
      planTier: "enterprise_internal",
      status: "active",
      roleSlug: "super_admin",
      isOwner: true
    }];
  }

  if (isRootToken) {
    const allRes = await pool.query<{
      id: string;
      slug: string;
      name: string;
      plan_tier: string;
      status: string;
    }>(
      `SELECT id::text, slug, name, plan_tier, status
       FROM tenants
       WHERE status IN ('active', 'trialing')
       ORDER BY (id = $1::uuid) DESC, created_at ASC`,
      [FOUNDER_TENANT_ID]
    );
    return allRes.rows.map((r) => ({
      tenantId: r.id,
      slug: r.slug,
      name: r.name,
      planTier: r.plan_tier,
      status: r.status,
      roleSlug: "super_admin",
      isOwner: true
    }));
  }

  if (!userId) return [];

  const isSuperOnFounder = await pool.query(
    `SELECT 1
     FROM tenant_memberships tm
     JOIN roles r ON r.id = tm.role_id
     WHERE tm.user_id = $1 AND tm.tenant_id = $2::uuid AND r.slug = 'super_admin'
     LIMIT 1`,
    [userId, FOUNDER_TENANT_ID]
  );

  if (isSuperOnFounder.rowCount) {
    const allRes = await pool.query<{
      id: string;
      slug: string;
      name: string;
      plan_tier: string;
      status: string;
      role_slug: string | null;
      is_owner: boolean | null;
    }>(
      `SELECT t.id::text, t.slug, t.name, t.plan_tier, t.status,
              r.slug AS role_slug, tm.is_owner
       FROM tenants t
       LEFT JOIN tenant_memberships tm ON tm.tenant_id = t.id AND tm.user_id = $1
       LEFT JOIN roles r ON r.id = tm.role_id
       WHERE t.status IN ('active', 'trialing')
       ORDER BY (t.id = $2::uuid) DESC, t.created_at ASC`,
      [userId, FOUNDER_TENANT_ID]
    );
    return allRes.rows.map((r) => ({
      tenantId: r.id,
      slug: r.slug,
      name: r.name,
      planTier: r.plan_tier,
      status: r.status,
      roleSlug: r.role_slug || "super_admin",
      isOwner: Boolean(r.is_owner ?? true)
    }));
  }

  const memRes = await pool.query<{
    id: string;
    slug: string;
    name: string;
    plan_tier: string;
    status: string;
    role_slug: string;
    is_owner: boolean;
  }>(
    `SELECT t.id::text, t.slug, t.name, t.plan_tier, t.status,
            r.slug AS role_slug, tm.is_owner
     FROM tenant_memberships tm
     JOIN tenants t ON t.id = tm.tenant_id
     JOIN roles r ON r.id = tm.role_id
     WHERE tm.user_id = $1 AND t.status IN ('active', 'trialing')
     ORDER BY (t.id = $2::uuid) DESC, tm.joined_at ASC`,
    [userId, FOUNDER_TENANT_ID]
  );

  return memRes.rows.map((r) => ({
    tenantId: r.id,
    slug: r.slug,
    name: r.name,
    planTier: r.plan_tier,
    status: r.status,
    roleSlug: r.role_slug,
    isOwner: r.is_owner
  }));
}

export async function switchUserActiveTenant(opts: {
  userId: number | null;
  isRootToken: boolean;
  targetTenantId: string;
}): Promise<WorkspaceSummary> {
  if (!pool) throw new Error("Database unavailable");
  const workspaces = await listUserWorkspaces(opts.userId, opts.isRootToken);
  const target = workspaces.find((w) => w.tenantId === opts.targetTenantId);
  if (!target) {
    throw new Error("Acesso negado ao workspace solicitado.");
  }
  if (opts.userId) {
    await pool.query(
      `UPDATE user_sessions
       SET active_tenant_id = $2::uuid
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()`,
      [opts.userId, target.tenantId]
    );
  }
  return target;
}

export async function listAllTenantsAndContracts(): Promise<B2bTenantContractView[]> {
  if (!pool) return [];
  const res = await pool.query<{
    id: string;
    slug: string;
    name: string;
    plan_tier: string;
    status: string;
    allowed_email_domains: string[];
    contract_code: string | null;
    contract_status: string | null;
    max_systems: number | null;
    max_containers: number | null;
    max_monthly_llm_tokens: string | null;
    valid_until: string | null;
    systems_count: number;
    members_count: number;
    active_keys_count: number;
    created_at: string;
  }>(
    `SELECT
       t.id::text, t.slug, t.name, t.plan_tier, t.status, t.allowed_email_domains,
       c.contract_code, c.status AS contract_status,
       c.max_systems, c.max_containers, c.max_monthly_llm_tokens::text,
       c.valid_until::text,
       (SELECT COUNT(*)::int FROM systems s WHERE s.tenant_id = t.id AND s.is_active = TRUE) AS systems_count,
       (SELECT COUNT(*)::int FROM tenant_memberships tm WHERE tm.tenant_id = t.id) AS members_count,
       (SELECT COUNT(*)::int FROM tenant_api_keys k WHERE k.tenant_id = t.id AND k.revoked_at IS NULL) AS active_keys_count,
       t.created_at::text
     FROM tenants t
     LEFT JOIN LATERAL (
       SELECT contract_code, status, max_systems, max_containers, max_monthly_llm_tokens, valid_until
       FROM tenant_b2b_contracts bc
       WHERE bc.tenant_id = t.id
       ORDER BY bc.id DESC
       LIMIT 1
     ) c ON TRUE
     ORDER BY (t.id = $1::uuid) DESC, t.created_at DESC`,
    [FOUNDER_TENANT_ID]
  );

  return res.rows.map((r) => ({
    tenantId: r.id,
    slug: r.slug,
    name: r.name,
    planTier: r.plan_tier,
    status: r.status,
    allowedEmailDomains: Array.isArray(r.allowed_email_domains) ? r.allowed_email_domains.map(String) : [],
    contractCode: r.contract_code,
    contractStatus: r.contract_status,
    maxSystems: Number(r.max_systems ?? 10),
    maxContainers: Number(r.max_containers ?? 100),
    maxMonthlyLlmTokens: Number(r.max_monthly_llm_tokens ?? 1_000_000),
    validUntil: r.valid_until,
    systemsCount: Number(r.systems_count ?? 0),
    membersCount: Number(r.members_count ?? 0),
    activeApiKeysCount: Number(r.active_keys_count ?? 0),
    createdAt: r.created_at
  }));
}

export async function createB2bTenantWithContract(input: {
  slug: string;
  name: string;
  planTier?: "starter" | "pro" | "enterprise";
  contractCode?: string;
  maxSystems?: number;
  maxContainers?: number;
  maxMonthlyLlmTokens?: number;
  allowedEmailDomains?: string[];
  validDays?: number | null;
  notes?: string;
  createdByUserId?: number | null;
}): Promise<{ tenantId: string; slug: string; contractCode: string }> {
  if (!pool) throw new Error("Database unavailable");
  const slug = String(input.slug || "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) {
    throw new Error("Slug inválido para organização: use 2-64 letras minúsculas, números ou hífens.");
  }
  const name = String(input.name || "").trim().slice(0, 140);
  if (name.length < 2) throw new Error("Informe a razão social / nome da organização B2B.");

  const planTier = (["starter", "pro", "enterprise"].includes(String(input.planTier))
    ? input.planTier
    : "enterprise") as "starter" | "pro" | "enterprise";
  const maxSystems = Math.max(1, Math.min(500, Number(input.maxSystems || (planTier === "enterprise" ? 50 : planTier === "pro" ? 15 : 5))));
  const maxContainers = Math.max(1, Math.min(10000, Number(input.maxContainers || maxSystems * 20)));
  const maxMonthlyLlmTokens = Math.max(0, Number(input.maxMonthlyLlmTokens ?? 5_000_000));
  const domains = Array.isArray(input.allowedEmailDomains)
    ? input.allowedEmailDomains.map((d) => String(d).trim().toLowerCase().replace(/^@/, "")).filter(Boolean)
    : [];
  const contractCode = (input.contractCode || `CTR-B2B-${slug.toUpperCase().slice(0, 16)}-${randomBytes(2).toString("hex").toUpperCase()}`).trim().slice(0, 64);
  const validDays = input.validDays && Number(input.validDays) > 0 ? Math.min(3650, Math.floor(Number(input.validDays))) : 365;
  const tenantId = randomUUID();
  const encryptedDek = encryptSecret(randomBytes(32).toString("hex"));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO tenants (id, slug, name, plan_tier, status, encrypted_dek, allowed_email_domains)
       VALUES ($1::uuid, $2, $3, $4, 'active', $5, $6::jsonb)`,
      [tenantId, slug, name, planTier, encryptedDek, JSON.stringify(domains)]
    );

    await client.query(
      `INSERT INTO tenant_b2b_contracts
         (tenant_id, contract_code, plan_tier, max_systems, max_containers, max_monthly_llm_tokens, status, valid_until, notes, created_by)
       VALUES (
         $1::uuid, $2, $3, $4, $5, $6, 'active',
         NOW() + ($7::int || ' days')::interval,
         $8, $9
       )`,
      [
        tenantId,
        contractCode,
        planTier,
        maxSystems,
        maxContainers,
        maxMonthlyLlmTokens,
        validDays,
        String(input.notes || "").trim().slice(0, 400),
        input.createdByUserId ?? null
      ]
    );

    if (input.createdByUserId) {
      await client.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, role_id, is_owner)
         SELECT $1::uuid, $2, r.id, TRUE
         FROM roles r WHERE r.slug = 'super_admin'
         ON CONFLICT (tenant_id, user_id) DO NOTHING`,
        [tenantId, input.createdByUserId]
      );
    }

    await client.query("COMMIT");
    return { tenantId, slug, contractCode };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function createTenantInvitation(input: {
  tenantId: string;
  email: string;
  invitedName?: string;
  jobTitle?: string;
  roleSlug?: string;
  expiresInHours?: number;
  invitedByUserId?: number | null;
}): Promise<{
  invitationId: string;
  rawToken: string;
  signupUrl: string;
  email: string;
  tenantName: string;
  contractCode: string;
  roleSlug: string;
  expiresAt: string;
}> {
  if (!pool) throw new Error("Database unavailable");
  const email = String(input.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error("Informe um e-mail corporativo válido para o convite.");
  }

  const contractRes = await pool.query<{
    tenant_name: string;
    tenant_status: string;
    contract_id: number;
    contract_code: string;
  }>(
    `SELECT t.name AS tenant_name, t.status AS tenant_status,
            c.id AS contract_id, c.contract_code
     FROM tenants t
     JOIN tenant_b2b_contracts c ON c.tenant_id = t.id
     WHERE t.id = $1::uuid
       AND t.status IN ('active', 'trialing')
       AND c.status = 'active'
       AND (c.valid_until IS NULL OR c.valid_until > NOW())
     ORDER BY c.id DESC
     LIMIT 1`,
    [input.tenantId]
  );

  const contract = contractRes.rows[0];
  if (!contract) {
    throw new Error("Convite bloqueado: o tenant precisa ter um Contrato B2B ativo e vigente.");
  }

  const roleSlug = ["super_admin", "cto_ops", "cpo_product", "dev", "support", "viewer"].includes(String(input.roleSlug))
    ? String(input.roleSlug)
    : "cto_ops";
  const hours = Math.max(1, Math.min(720, Math.floor(Number(input.expiresInHours || 168))));
  const { rawToken, tokenSha256 } = generateRawInvitationToken();
  const invitationId = randomUUID();

  const ins = await pool.query<{ expires_at: string }>(
    `INSERT INTO tenant_invitations
       (id, tenant_id, contract_id, email, invited_name, job_title, role_slug, token_sha256, invited_by, expires_at)
     VALUES (
       $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9,
       NOW() + ($10::int || ' hours')::interval
     )
     RETURNING expires_at::text`,
    [
      invitationId,
      input.tenantId,
      contract.contract_id,
      email,
      String(input.invitedName || "").trim().slice(0, 120),
      String(input.jobTitle || "").trim().slice(0, 80),
      roleSlug,
      tokenSha256,
      input.invitedByUserId ?? null,
      hours
    ]
  );

  return {
    invitationId,
    rawToken,
    signupUrl: `${config.saasPublicBaseUrl}/signup?invite=${encodeURIComponent(rawToken)}`,
    email,
    tenantName: contract.tenant_name,
    contractCode: contract.contract_code,
    roleSlug,
    expiresAt: ins.rows[0].expires_at
  };
}

export async function listTenantInvitations(tenantId?: string): Promise<Array<{
  id: string;
  tenantId: string;
  tenantName: string;
  contractCode: string | null;
  email: string;
  invitedName: string;
  roleSlug: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}>> {
  if (!pool) return [];
  const params: unknown[] = [];
  let where = "";
  if (tenantId) {
    params.push(tenantId);
    where = "WHERE i.tenant_id = $1::uuid";
  }
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    contract_code: string | null;
    email: string;
    invited_name: string;
    role_slug: string;
    expires_at: string;
    accepted_at: string | null;
    created_at: string;
  }>(
    `SELECT i.id::text, i.tenant_id::text, t.name AS tenant_name, c.contract_code,
            i.email, i.invited_name, i.role_slug,
            i.expires_at::text, i.accepted_at::text, i.created_at::text
     FROM tenant_invitations i
     JOIN tenants t ON t.id = i.tenant_id
     LEFT JOIN tenant_b2b_contracts c ON c.id = i.contract_id
     ${where}
     ORDER BY i.created_at DESC
     LIMIT 60`,
    params
  );
  return res.rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    tenantName: r.tenant_name,
    contractCode: r.contract_code,
    email: r.email,
    invitedName: r.invited_name,
    roleSlug: r.role_slug,
    expiresAt: r.expires_at,
    acceptedAt: r.accepted_at,
    createdAt: r.created_at
  }));
}

export async function inspectInvitationToken(rawToken: string): Promise<InvitationInspection> {
  const clean = String(rawToken || "").trim();
  if (!/^ars_inv_[A-Za-z0-9_-]{20,80}$/.test(clean)) {
    return { valid: false, reason: "Token de convite ausente ou em formato inválido." };
  }
  if (!pool) {
    return { valid: false, reason: "Banco de dados indisponível no momento." };
  }

  const sha = hashInvitationToken(clean);
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    tenant_slug: string;
    tenant_name: string;
    tenant_status: string;
    plan_tier: string;
    contract_code: string | null;
    contract_status: string | null;
    email: string;
    invited_name: string;
    job_title: string;
    role_slug: string;
    expires_at: string;
    is_expired: boolean;
    accepted_at: string | null;
  }>(
    `SELECT i.id::text, i.tenant_id::text, t.slug AS tenant_slug, t.name AS tenant_name,
            t.status AS tenant_status, t.plan_tier,
            c.contract_code, c.status AS contract_status,
            i.email, i.invited_name, i.job_title, i.role_slug,
            i.expires_at::text, (i.expires_at <= NOW()) AS is_expired,
            i.accepted_at::text
     FROM tenant_invitations i
     JOIN tenants t ON t.id = i.tenant_id
     LEFT JOIN tenant_b2b_contracts c ON c.id = i.contract_id
     WHERE i.token_sha256 = $1
     LIMIT 1`,
    [sha]
  );

  const row = res.rows[0];
  if (!row) return { valid: false, reason: "Convite B2B não encontrado." };
  if (row.accepted_at) return { valid: false, reason: "Este convite B2B já foi utilizado." };
  if (row.is_expired) return { valid: false, reason: "Este convite B2B expirou. Solicite um novo link ao administrador." };
  if (!["active", "trialing"].includes(row.tenant_status)) {
    return { valid: false, reason: "A organização vinculada a este convite está suspensa." };
  }
  if (row.contract_status && row.contract_status !== "active") {
    return { valid: false, reason: "O contrato B2B desta organização não está ativo." };
  }

  return {
    valid: true,
    invitation: {
      id: row.id,
      tenantId: row.tenant_id,
      tenantSlug: row.tenant_slug,
      tenantName: row.tenant_name,
      planTier: row.plan_tier,
      contractCode: row.contract_code,
      email: row.email,
      invitedName: row.invited_name,
      jobTitle: row.job_title,
      roleSlug: row.role_slug,
      expiresAt: row.expires_at
    }
  };
}

export async function acceptInvitationAndOnboardUser(input: {
  rawToken: string;
  name: string;
  jobTitle?: string;
  password?: string;
  cfVerifiedEmail?: string | null;
  mfaSecretBase32?: string;
  mfaTotpCode?: string;
  ipAddress: string;
  userAgent: string;
  sessionTtlSeconds: number;
}): Promise<{
  userId: number;
  email: string;
  name: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  mfaEnabled: boolean;
  recoveryCodes: string[];
}> {
  if (!pool) throw new Error("Database unavailable");
  const check = await inspectInvitationToken(input.rawToken);
  if (!check.valid || !check.invitation) {
    throw new Error(check.reason || "Convite B2B inválido.");
  }
  const inv = check.invitation;

  if (input.cfVerifiedEmail && input.cfVerifiedEmail.toLowerCase() !== inv.email.toLowerCase()) {
    throw new Error(`A identidade SSO Cloudflare (${input.cfVerifiedEmail}) difere do e-mail convidado (${inv.email}).`);
  }

  const cleanName = String(input.name || inv.invitedName || "").trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error("Informe seu nome completo.");

  const rawPw = typeof input.password === "string" ? input.password : "";
  const hasCfSso = Boolean(input.cfVerifiedEmail && input.cfVerifiedEmail.toLowerCase() === inv.email.toLowerCase());
  if (!rawPw && !hasCfSso) {
    throw new Error("Defina uma senha com ao menos 10 caracteres para ativar sua conta.");
  }
  if (rawPw && rawPw.length < 10) {
    throw new Error("A senha deve ter no mínimo 10 caracteres.");
  }

  let mfaSecretEnc = "";
  let recoveryCodes: string[] = [];
  let recoveryHashes: string[] = [];
  if (input.mfaSecretBase32 && input.mfaTotpCode) {
    if (!verifyTotpCode(input.mfaSecretBase32, input.mfaTotpCode)) {
      throw new Error("Código autenticador TOTP (6 dígitos) inválido.");
    }
    mfaSecretEnc = encryptSecret(input.mfaSecretBase32.trim().toUpperCase());
    const gen = generateRecoveryCodes(8);
    recoveryCodes = gen.rawCodes;
    recoveryHashes = gen.sha256Hashes;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const pwHash = rawPw ? hashPassword(rawPw) : null;
    const jobTitle = String(input.jobTitle || inv.jobTitle || "B2B Partner").trim().slice(0, 80);

    const existingUser = await client.query<{ id: number }>(
      `SELECT id FROM team_users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [inv.email]
    );

    let userId: number;
    if (existingUser.rowCount) {
      userId = Number(existingUser.rows[0].id);
      await client.query(
        `UPDATE team_users
         SET name = $2,
             job_title = CASE WHEN job_title = '' THEN $3 ELSE job_title END,
             password_hash = COALESCE($4, password_hash),
             mfa_enabled = CASE WHEN $5 <> '' THEN TRUE ELSE mfa_enabled END,
             mfa_totp_secret_enc = CASE WHEN $5 <> '' THEN $5 ELSE mfa_totp_secret_enc END,
             mfa_recovery_hashes = CASE WHEN $5 <> '' THEN $6::jsonb ELSE mfa_recovery_hashes END,
             status = 'active',
             last_login_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [userId, cleanName, jobTitle, pwHash, mfaSecretEnc, JSON.stringify(recoveryHashes)]
      );
    } else {
      const insUser = await client.query<{ id: number }>(
        `INSERT INTO team_users
           (name, email, job_title, password_hash, status, mfa_enabled, mfa_totp_secret_enc, mfa_recovery_hashes, last_login_at)
         VALUES ($1, LOWER($2), $3, $4, 'active', $5, $6, $7::jsonb, NOW())
         RETURNING id`,
        [cleanName, inv.email, jobTitle, pwHash, Boolean(mfaSecretEnc), mfaSecretEnc, JSON.stringify(recoveryHashes)]
      );
      userId = Number(insUser.rows[0].id);
    }

    const roleRes = await client.query<{ id: number }>(
      `SELECT id FROM roles WHERE slug = $1 LIMIT 1`,
      [inv.roleSlug]
    );
    const roleId = roleRes.rows[0]?.id;
    if (!roleId) throw new Error(`Papel RBAC '${inv.roleSlug}' não encontrado.`);

    await client.query(
      `INSERT INTO tenant_memberships (tenant_id, user_id, role_id, is_owner)
       VALUES ($1::uuid, $2, $3, $4)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET role_id = EXCLUDED.role_id`,
      [inv.tenantId, userId, roleId, inv.roleSlug === "cto_ops" || inv.roleSlug === "super_admin"]
    );

    await client.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userId, roleId]
    );

    await client.query(
      `INSERT INTO user_system_scopes (tenant_id, user_id, system_slug, access_level)
       VALUES ($1::uuid, $2, '*', $3)
       ON CONFLICT (tenant_id, user_id, system_slug) DO UPDATE SET access_level = EXCLUDED.access_level`,
      [inv.tenantId, userId, inv.roleSlug === "viewer" ? "viewer" : "admin"]
    );

    const updInvite = await client.query(
      `UPDATE tenant_invitations
       SET accepted_at = NOW(), accepted_user_id = $2
       WHERE id = $1::uuid AND accepted_at IS NULL`,
      [inv.id, userId]
    );
    if (!updInvite.rowCount) {
      throw new Error("Este convite acabou de ser utilizado em outra sessão.");
    }

    const sessionId = randomUUID();
    const tokenHash = createHash("sha256").update(sessionId).digest("hex");
    await client.query(
      `INSERT INTO user_sessions (id, user_id, active_tenant_id, token_hash, ip_address, user_agent, expires_at)
       VALUES ($1::uuid, $2, $3::uuid, $4, $5, $6, NOW() + ($7 || ' seconds')::interval)`,
      [
        sessionId,
        userId,
        inv.tenantId,
        tokenHash,
        input.ipAddress.slice(0, 64),
        input.userAgent.slice(0, 240),
        input.sessionTtlSeconds
      ]
    );

    await client.query("COMMIT");
    return {
      userId,
      email: inv.email,
      name: cleanName,
      tenantId: inv.tenantId,
      tenantSlug: inv.tenantSlug,
      tenantName: inv.tenantName,
      mfaEnabled: Boolean(mfaSecretEnc),
      recoveryCodes
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listTenantSsoProviders(tenantId: string) {
  if (!pool) return [];
  const res = await pool.query<{
    id: number;
    tenant_id: string;
    provider_type: string;
    issuer_url: string;
    audience_tag: string;
    email_domain: string;
    default_role_slug: string;
    jit_enabled: boolean;
    enabled: boolean;
    created_at: string;
  }>(
    `SELECT id, tenant_id::text, provider_type, issuer_url, audience_tag, email_domain,
            default_role_slug, jit_enabled, enabled, created_at::text
     FROM tenant_sso_providers
     WHERE tenant_id = $1::uuid
     ORDER BY id ASC`,
    [tenantId]
  );
  return res.rows;
}

export async function upsertTenantSsoProvider(input: {
  tenantId: string;
  providerType: "cloudflare_access" | "oidc_google" | "oidc_entra" | "oidc_okta";
  issuerUrl: string;
  audienceTag: string;
  emailDomain: string;
  defaultRoleSlug?: string;
  jitEnabled?: boolean;
}) {
  if (!pool) throw new Error("Database unavailable");
  const emailDomain = String(input.emailDomain || "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(emailDomain)) {
    throw new Error("Domínio de e-mail corporativo inválido.");
  }
  const issuerUrl = String(input.issuerUrl || "").trim();
  if (!issuerUrl.startsWith("https://")) {
    throw new Error("Issuer URL OIDC/Cloudflare deve usar https://.");
  }
  const audienceTag = String(input.audienceTag || "").trim();
  if (audienceTag.length < 6) {
    throw new Error("Audience (AUD) Tag inválido.");
  }
  const roleSlug = ["cto_ops", "cpo_product", "dev", "support", "viewer"].includes(String(input.defaultRoleSlug))
    ? String(input.defaultRoleSlug)
    : "viewer";

  await pool.query(
    `INSERT INTO tenant_sso_providers
       (tenant_id, provider_type, issuer_url, audience_tag, email_domain, default_role_slug, jit_enabled, enabled)
     VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, TRUE)
     ON CONFLICT (tenant_id, provider_type, email_domain) DO UPDATE SET
       issuer_url = EXCLUDED.issuer_url,
       audience_tag = EXCLUDED.audience_tag,
       default_role_slug = EXCLUDED.default_role_slug,
       jit_enabled = EXCLUDED.jit_enabled,
       enabled = TRUE`,
    [
      input.tenantId,
      input.providerType,
      issuerUrl.slice(0, 260),
      audienceTag.slice(0, 160),
      emailDomain.slice(0, 120),
      roleSlug,
      Boolean(input.jitEnabled)
    ]
  );
}
