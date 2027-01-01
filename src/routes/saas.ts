import { Hono } from "hono";
import {
  createSessionCookieValue,
  isHttpsRequest,
  requirePermission,
  serializeSessionCookie,
  SESSION_TTL_SECONDS,
  type AuthUser
} from "../auth.js";
import { config } from "../config.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { createTenantApiKey, listTenantApiKeys, revokeTenantApiKey, VALID_API_KEY_SCOPES } from "../services/api-keys.js";
import { confirmAndEnableUserMfa, disableUserMfa, prepareMfaEnrollmentBundle } from "../services/mfa-totp.js";
import { archiveTenantSystem, getTenantWorkspaceConfig, listTenantSystems, upsertTenantSystem } from "../services/system-catalog.js";
import {
  createB2bTenantWithContract,
  createTenantInvitation,
  listAllTenantsAndContracts,
  listTenantInvitations,
  listTenantSsoProviders,
  listUserWorkspaces,
  switchUserActiveTenant,
  upsertTenantSsoProvider
} from "../services/tenants.js";

export const saasRoutes = new Hono();

function getAuthUser(c: { get: (k: never) => unknown }): AuthUser {
  return (c.get("authUser" as never) as AuthUser) || {
    id: null,
    name: "operator",
    email: "",
    isRootToken: false,
    activeTenantId: FOUNDER_TENANT_ID,
    permissions: new Set<string>()
  };
}

// Current user's accessible workspaces + active tenant context (feeds Topbar Workspace Switcher)
saasRoutes.get("/api/v1/saas/workspaces", async (c) => {
  const user = getAuthUser(c);
  const [workspaces, activeConfig, systems] = await Promise.all([
    listUserWorkspaces(user.id, user.isRootToken),
    getTenantWorkspaceConfig(user.activeTenantId),
    listTenantSystems(user.activeTenantId)
  ]);

  let mfaEnabled = false;
  if (user.id && pool) {
    const mRes = await pool.query<{ mfa_enabled: boolean }>(
      `SELECT mfa_enabled FROM team_users WHERE id = $1 LIMIT 1`,
      [user.id]
    );
    mfaEnabled = Boolean(mRes.rows[0]?.mfa_enabled);
  }

  return c.json({
    activeTenantId: user.activeTenantId,
    activeWorkspace: activeConfig,
    systemsCount: systems.length,
    workspaces,
    saasPublicBaseUrl: config.saasPublicBaseUrl,
    currentUser: {
      id: user.id,
      name: user.name,
      email: user.email,
      isRootToken: user.isRootToken,
      mfaEnabled,
      canManageSaas: user.isRootToken || user.permissions.has("*") || user.permissions.has("saas:manage"),
      canManageCatalog: user.isRootToken || user.permissions.has("*") || user.permissions.has("tenant:catalog") || user.permissions.has("saas:manage")
    }
  });
});

// Switch active tenant workspace on session + re-issue HMAC v3 session cookie
saasRoutes.post("/api/v1/saas/workspaces/switch", async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as { tenantId?: unknown };
  const targetTenantId = String(body.tenantId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(targetTenantId)) {
    return c.json({ error: "Identificador de workspace inválido." }, 400);
  }
  try {
    const switched = await switchUserActiveTenant({
      userId: user.id,
      isRootToken: user.isRootToken,
      targetTenantId
    });
    const cookieVal = createSessionCookieValue(Math.floor(Date.now() / 1000), user.id, switched.tenantId);
    c.header("Set-Cookie", serializeSessionCookie(cookieVal, SESSION_TTL_SECONDS, isHttpsRequest(c)));
    return c.json({ ok: true, activeWorkspace: switched });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao alternar workspace" }, 403);
  }
});

// Dynamic Systems Catalog (SaaS-2) for the active workspace
saasRoutes.get("/api/v1/saas/catalog/systems", async (c) => {
  const user = getAuthUser(c);
  const systems = await listTenantSystems(user.activeTenantId);
  return c.json({ tenantId: user.activeTenantId, systems });
});

saasRoutes.post("/api/v1/saas/catalog/systems", requirePermission("tenant:catalog"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const saved = await upsertTenantSystem(user.activeTenantId, {
      slug: String(body.slug || ""),
      name: String(body.name || ""),
      nameEn: typeof body.nameEn === "string" ? body.nameEn : undefined,
      category: body.category as "core" | "platform" | "ai" | "infra" | undefined,
      criticality: body.criticality as "tier0" | "tier1" | "tier2" | "tier3" | undefined,
      llmDataPolicy: body.llmDataPolicy as "local_only" | "external_allowed" | undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      descriptionEn: typeof body.descriptionEn === "string" ? body.descriptionEn : undefined,
      projects: Array.isArray(body.projects) ? body.projects.map(String) : undefined,
      extraContainerRegex: typeof body.extraContainerRegex === "string" ? body.extraContainerRegex : undefined,
      excludeContainerRegex: typeof body.excludeContainerRegex === "string" ? body.excludeContainerRegex : undefined,
      lokiProjectRegex: typeof body.lokiProjectRegex === "string" ? body.lokiProjectRegex : undefined,
      backupHint: Array.isArray(body.backupHint) ? body.backupHint.map(String) : undefined,
      grafanaPath: typeof body.grafanaPath === "string" ? body.grafanaPath : undefined
    });
    return c.json({ ok: true, system: saved }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao salvar sistema" }, 400);
  }
});

saasRoutes.post("/api/v1/saas/catalog/systems/archive", requirePermission("tenant:catalog"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as { slug?: unknown };
  const slug = String(body.slug || "").trim();
  if (!slug) return c.json({ error: "Informe o slug do sistema." }, 400);
  const archived = await archiveTenantSystem(user.activeTenantId, slug);
  return c.json({ ok: archived });
});

// Scoped SHA-256 Tenant API Keys (SaaS-3)
saasRoutes.get("/api/v1/saas/api-keys", async (c) => {
  const user = getAuthUser(c);
  const keys = await listTenantApiKeys(user.activeTenantId);
  return c.json({ tenantId: user.activeTenantId, availableScopes: VALID_API_KEY_SCOPES, keys });
});

saasRoutes.post("/api/v1/saas/api-keys", requirePermission("tenant:catalog"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const created = await createTenantApiKey({
      tenantId: user.activeTenantId,
      name: String(body.name || ""),
      kind: body.kind === "live" ? "live" : "ingest",
      scopes: body.scopes,
      expiresInDays: body.expiresInDays !== undefined ? Number(body.expiresInDays) : 90,
      createdByUserId: user.id
    });
    return c.json({ ok: true, apiKey: created }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao gerar API Key" }, 400);
  }
});

saasRoutes.post("/api/v1/saas/api-keys/revoke", requirePermission("tenant:catalog"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as { keyId?: unknown };
  const keyId = String(body.keyId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(keyId)) return c.json({ error: "ID de chave inválido." }, 400);
  const revoked = await revokeTenantApiKey(user.activeTenantId, keyId);
  return c.json({ ok: revoked });
});

// Native RFC 6238 TOTP MFA Enrollment for Current Team User (SaaS-3)
saasRoutes.post("/api/v1/saas/mfa/prepare", async (c) => {
  const user = getAuthUser(c);
  if (!user.id) {
    return c.json({ error: "Autentique-se com sua conta nominal (e-mail/SSO) para configurar TOTP MFA." }, 400);
  }
  const bundle = prepareMfaEnrollmentBundle(user.email || `${user.name}@arsdatascience.com`);
  return c.json({ ok: true, ...bundle });
});

saasRoutes.post("/api/v1/saas/mfa/confirm", async (c) => {
  const user = getAuthUser(c);
  if (!user.id) return c.json({ error: "Conta nominal obrigatória para MFA." }, 400);
  const body = (await c.req.json()) as { secretBase32?: unknown; totpCode?: unknown };
  try {
    const confirmed = await confirmAndEnableUserMfa(
      user.id,
      String(body.secretBase32 || ""),
      String(body.totpCode || "")
    );
    return c.json({ ok: true, ...confirmed });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao confirmar TOTP" }, 400);
  }
});

saasRoutes.post("/api/v1/saas/mfa/disable", async (c) => {
  const user = getAuthUser(c);
  if (!user.id) return c.json({ error: "Conta nominal obrigatória." }, 400);
  await disableUserMfa(user.id);
  return c.json({ ok: true });
});

// B2B Governance: Tenants, Contracts, Invitations & Corporate SSO Providers (SaaS-1 & SaaS-3)
saasRoutes.get("/api/v1/saas/b2b/overview", async (c) => {
  const user = getAuthUser(c);
  const canManageAll = user.isRootToken || user.permissions.has("*") || user.permissions.has("saas:manage");
  const [tenants, invitations, ssoProviders, systems, apiKeys] = await Promise.all([
    canManageAll ? listAllTenantsAndContracts() : Promise.resolve([]),
    listTenantInvitations(canManageAll ? undefined : user.activeTenantId),
    listTenantSsoProviders(user.activeTenantId),
    listTenantSystems(user.activeTenantId),
    listTenantApiKeys(user.activeTenantId)
  ]);

  return c.json({
    activeTenantId: user.activeTenantId,
    canManageAll,
    saasPublicBaseUrl: config.saasPublicBaseUrl,
    cfAccessTeamDomain: config.cfAccessTeamDomain,
    tenants,
    invitations,
    ssoProviders,
    systems,
    apiKeys
  });
});

saasRoutes.post("/api/v1/saas/b2b/tenants", requirePermission("saas:manage"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const created = await createB2bTenantWithContract({
      slug: String(body.slug || ""),
      name: String(body.name || ""),
      planTier: body.planTier as "starter" | "pro" | "enterprise" | undefined,
      contractCode: typeof body.contractCode === "string" && body.contractCode.trim() ? body.contractCode : undefined,
      maxSystems: body.maxSystems !== undefined ? Number(body.maxSystems) : undefined,
      maxContainers: body.maxContainers !== undefined ? Number(body.maxContainers) : undefined,
      maxMonthlyLlmTokens: body.maxMonthlyLlmTokens !== undefined ? Number(body.maxMonthlyLlmTokens) : undefined,
      allowedEmailDomains: Array.isArray(body.allowedEmailDomains) ? body.allowedEmailDomains.map(String) : undefined,
      validDays: body.validDays !== undefined ? Number(body.validDays) : 365,
      notes: typeof body.notes === "string" ? body.notes : undefined,
      createdByUserId: user.id
    });
    return c.json({ ok: true, tenant: created }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao provisionar organização B2B" }, 400);
  }
});

saasRoutes.post("/api/v1/saas/b2b/invitations", requirePermission("saas:manage"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const invite = await createTenantInvitation({
      tenantId: String(body.tenantId || user.activeTenantId),
      email: String(body.email || ""),
      invitedName: typeof body.invitedName === "string" ? body.invitedName : undefined,
      jobTitle: typeof body.jobTitle === "string" ? body.jobTitle : undefined,
      roleSlug: typeof body.roleSlug === "string" ? body.roleSlug : "cto_ops",
      expiresInHours: body.expiresInHours !== undefined ? Number(body.expiresInHours) : 168,
      invitedByUserId: user.id
    });
    return c.json({ ok: true, invitation: invite }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao gerar convite B2B" }, 400);
  }
});

saasRoutes.post("/api/v1/saas/b2b/sso-providers", requirePermission("tenant:catalog"), async (c) => {
  const user = getAuthUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    await upsertTenantSsoProvider({
      tenantId: user.activeTenantId,
      providerType: (["cloudflare_access", "oidc_google", "oidc_entra", "oidc_okta"].includes(String(body.providerType))
        ? String(body.providerType)
        : "cloudflare_access") as "cloudflare_access" | "oidc_google" | "oidc_entra" | "oidc_okta",
      issuerUrl: String(body.issuerUrl || `https://${config.cfAccessTeamDomain}`),
      audienceTag: String(body.audienceTag || ""),
      emailDomain: String(body.emailDomain || ""),
      defaultRoleSlug: typeof body.defaultRoleSlug === "string" ? body.defaultRoleSlug : "viewer",
      jitEnabled: Boolean(body.jitEnabled)
    });
    return c.json({ ok: true }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao salvar provedor SSO" }, 400);
  }
});
