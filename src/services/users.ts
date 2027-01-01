import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { applyTenantScopeOnClient, FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { logger } from "../logger.js";
import { verifyUserMfaChallenge } from "./mfa-totp.js";

export interface TeamUserView {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  status: string;
  hasPassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: string[];
  permissions: string[];
  scopes: Array<{ systemSlug: string; accessLevel: string }>;
}

export interface RoleView {
  id: number;
  slug: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface UserSessionView {
  id: string;
  userId: number;
  userName: string;
  userEmail: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  const expected = Buffer.from(hexDigest, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function listTeamUsers(): Promise<TeamUserView[]> {
  if (!pool) return [];
  try {
    const res = await pool.query<{
      id: number;
      name: string;
      email: string;
      jobTitle: string;
      status: string;
      hasPassword: boolean;
      lastLoginAt: string | null;
      createdAt: string;
      roles: string[];
      permissions: string[];
      scopes: Array<{ systemSlug: string; accessLevel: string }>;
    }>(
      `SELECT u.id, u.name, u.email, u.job_title AS "jobTitle", u.status,
              (u.password_hash IS NOT NULL AND u.password_hash <> '') AS "hasPassword",
              u.last_login_at::text AS "lastLoginAt", u.created_at::text AS "createdAt",
              COALESCE(ARRAY_AGG(DISTINCT r.slug) FILTER (WHERE r.slug IS NOT NULL), '{}') AS roles,
              COALESCE(ARRAY_AGG(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions,
              COALESCE(
                JSONB_AGG(DISTINCT JSONB_BUILD_OBJECT('systemSlug', s.system_slug, 'accessLevel', s.access_level))
                FILTER (WHERE s.system_slug IS NOT NULL),
                '[]'::jsonb
              ) AS scopes
       FROM team_users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       LEFT JOIN user_system_scopes s ON s.user_id = u.id
       GROUP BY u.id
       ORDER BY u.id ASC`
    );
    return res.rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list team_users");
    return [];
  }
}

export async function listRolesAndPermissions(): Promise<{ roles: RoleView[]; permissions: Array<{ id: number; code: string; resource: string; action: string; description: string }> }> {
  if (!pool) return { roles: [], permissions: [] };
  try {
    const [rolesRes, permsRes] = await Promise.all([
      pool.query<RoleView>(
        `SELECT r.id, r.slug, r.name, r.description,
                COALESCE(ARRAY_AGG(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         GROUP BY r.id
         ORDER BY r.id ASC`
      ),
      pool.query<{ id: number; code: string; resource: string; action: string; description: string }>(
        `SELECT id, code, resource, action, description FROM permissions ORDER BY id ASC`
      )
    ]);
    return { roles: rolesRes.rows, permissions: permsRes.rows };
  } catch (err) {
    logger.warn({ err }, "Failed to list roles/permissions");
    return { roles: [], permissions: [] };
  }
}

export async function listUserSessions(): Promise<UserSessionView[]> {
  if (!pool) return [];
  try {
    const res = await pool.query<UserSessionView>(
      `SELECT s.id::text AS id, s.user_id AS "userId", u.name AS "userName", u.email AS "userEmail",
              s.ip_address AS "ipAddress", s.user_agent AS "userAgent",
              s.created_at::text AS "createdAt", s.expires_at::text AS "expiresAt",
              s.revoked_at::text AS "revokedAt"
       FROM user_sessions s
       JOIN team_users u ON u.id = s.user_id
       ORDER BY s.created_at DESC
       LIMIT 40`
    );
    return res.rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list user_sessions");
    return [];
  }
}

export async function createTeamUser(input: {
  name: string;
  email: string;
  jobTitle: string;
  roleSlug: string;
  systemSlug: string;
  accessLevel: "admin" | "operator" | "viewer";
  password?: string;
}): Promise<TeamUserView | null> {
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client);
    const pwHash = input.password ? hashPassword(input.password) : null;
    const uRes = await client.query<{ id: number }>(
      `INSERT INTO team_users (name, email, job_title, password_hash, status)
       VALUES ($1, LOWER($2), $3, $4, 'active')
       RETURNING id`,
      [input.name.trim(), input.email.trim(), input.jobTitle.trim(), pwHash]
    );
    const userId = uRes.rows[0].id;
    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, id FROM roles WHERE slug = $2`,
      [userId, input.roleSlug]
    );
    await client.query(
      `INSERT INTO user_system_scopes (user_id, system_slug, access_level)
       VALUES ($1, $2, $3)`,
      [userId, input.systemSlug || "*", input.accessLevel]
    );
    await client.query("COMMIT");
    const users = await listTeamUsers();
    return users.find((u) => u.id === userId) ?? null;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateTeamUser(
  userId: number,
  patch: {
    name?: string;
    email?: string;
    jobTitle?: string;
    status?: "active" | "invited" | "suspended";
    roleSlug?: string;
    systemSlug?: string;
    accessLevel?: "admin" | "operator" | "viewer";
  }
): Promise<TeamUserView | null> {
  if (!pool) return null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client);
    await client.query(
      `UPDATE team_users SET
         name = COALESCE($2, name),
         email = COALESCE(LOWER($3), email),
         job_title = COALESCE($4, job_title),
         status = COALESCE($5, status),
         updated_at = NOW()
       WHERE id = $1`,
      [userId, patch.name ?? null, patch.email ?? null, patch.jobTitle ?? null, patch.status ?? null]
    );
    if (patch.roleSlug) {
      await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [userId]);
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE slug = $2`,
        [userId, patch.roleSlug]
      );
    }
    if (patch.systemSlug && patch.accessLevel) {
      await client.query(`DELETE FROM user_system_scopes WHERE user_id = $1`, [userId]);
      await client.query(
        `INSERT INTO user_system_scopes (user_id, system_slug, access_level) VALUES ($1, $2, $3)`,
        [userId, patch.systemSlug, patch.accessLevel]
      );
    }
    await client.query("COMMIT");
    const users = await listTeamUsers();
    return users.find((u) => u.id === userId) ?? null;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function setTeamUserPassword(userId: number, password: string): Promise<boolean> {
  if (!pool) return false;
  const pwHash = hashPassword(password);
  const res = await pool.query(
    `UPDATE team_users SET password_hash = $2, updated_at = NOW() WHERE id = $1`,
    [userId, pwHash]
  );
  return (res.rowCount ?? 0) > 0;
}

export type TeamAuthResult =
  | { status: "ok"; user: { id: number; name: string; email: string; activeTenantId: string } }
  | { status: "mfa_required" }
  | { status: "invalid_mfa" }
  | { status: "invalid_credentials" };

export async function authenticateTeamUserWithMfa(
  email: string,
  password: string,
  totpCode: string | undefined,
  ipAddress: string,
  userAgent: string,
  ttlSeconds: number
): Promise<TeamAuthResult> {
  if (!pool) return { status: "invalid_credentials" };
  try {
    const res = await pool.query<{
      id: number;
      name: string;
      email: string;
      password_hash: string | null;
      status: string;
      mfa_enabled: boolean;
      mfa_totp_secret_enc: string;
    }>(
      `SELECT id, name, email, password_hash, status, mfa_enabled, mfa_totp_secret_enc
       FROM team_users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email.trim()]
    );
    const user = res.rows[0];
    if (!user || user.status !== "active" || !verifyPassword(password, user.password_hash)) {
      return { status: "invalid_credentials" };
    }

    if (user.mfa_enabled && user.mfa_totp_secret_enc) {
      const cleanCode = String(totpCode || "").trim();
      if (!cleanCode) {
        return { status: "mfa_required" };
      }
      const mfaOk = await verifyUserMfaChallenge(user.id, cleanCode);
      if (!mfaOk) {
        return { status: "invalid_mfa" };
      }
    }

    const memRes = await pool.query<{ tenant_id: string }>(
      `SELECT tenant_id FROM rls_list_user_memberships($1) LIMIT 1`,
      [user.id]
    );
    const activeTenantId = memRes.rows[0]?.tenant_id || FOUNDER_TENANT_ID;

    const sessionId = randomUUID();
    const tokenHash = createHash("sha256").update(sessionId).digest("hex");
    await Promise.all([
      pool.query(`UPDATE team_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [user.id]),
      pool.query(
        `INSERT INTO user_sessions (id, user_id, active_tenant_id, token_hash, ip_address, user_agent, expires_at)
         VALUES ($1, $2, $3::uuid, $4, $5, $6, NOW() + ($7 || ' seconds')::interval)`,
        [sessionId, user.id, activeTenantId, tokenHash, ipAddress.slice(0, 64), userAgent.slice(0, 240), ttlSeconds]
      )
    ]);
    return { status: "ok", user: { id: user.id, name: user.name, email: user.email, activeTenantId } };
  } catch (err) {
    logger.warn({ err }, "Team user MFA authentication error");
    return { status: "invalid_credentials" };
  }
}

export async function authenticateTeamUser(
  email: string,
  password: string,
  ipAddress: string,
  userAgent: string,
  ttlSeconds: number
): Promise<{ id: number; name: string; email: string } | null> {
  if (!pool) return null;
  try {
    const res = await pool.query<{ id: number; name: string; email: string; password_hash: string | null; status: string }>(
      `SELECT id, name, email, password_hash, status FROM team_users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email.trim()]
    );
    const user = res.rows[0];
    if (!user || user.status !== "active" || !verifyPassword(password, user.password_hash)) return null;
    const sessionId = randomUUID();
    const tokenHash = createHash("sha256").update(sessionId).digest("hex");
    await Promise.all([
      pool.query(`UPDATE team_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [user.id]),
      pool.query(
        `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' seconds')::interval)`,
        [sessionId, user.id, tokenHash, ipAddress.slice(0, 64), userAgent.slice(0, 240), ttlSeconds]
      )
    ]);
    return { id: user.id, name: user.name, email: user.email };
  } catch (err) {
    logger.warn({ err }, "Team user authentication error");
    return null;
  }
}

export async function revokeUserSession(sessionId: string): Promise<boolean> {
  if (!pool) return false;
  const res = await pool.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1::uuid AND revoked_at IS NULL`, [sessionId]);
  return (res.rowCount ?? 0) > 0;
}
