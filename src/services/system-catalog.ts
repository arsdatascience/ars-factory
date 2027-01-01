import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { SYSTEM_DEFINITIONS, type SystemDefinition } from "./observability.js";
import { redisDel, redisGetJson, redisSetJson } from "./redis-client.js";

export interface TenantSystemRecord extends SystemDefinition {
  tenantId: string;
  criticality: "tier0" | "tier1" | "tier2" | "tier3";
  llmDataPolicy: "local_only" | "external_allowed";
  isActive: boolean;
}

const CACHE_TTL_MS = 15_000;
const catalogCache = new Map<string, { expiresAt: number; systems: TenantSystemRecord[] }>();

export function invalidateTenantCatalogCache(tenantId?: string): void {
  if (tenantId) {
    catalogCache.delete(tenantId);
    void redisDel(`catalog:systems:${tenantId}`, `obs:overview:${tenantId}`);
  } else {
    catalogCache.clear();
  }
}

/**
 * Validates user-supplied discovery regexes against syntax errors and ReDoS nested quantifiers.
 */
export function validateSafeDiscoveryRegex(pattern: string | undefined, fieldLabel: string): string {
  const clean = String(pattern || "").trim();
  if (!clean) return "";
  if (clean.length > 220) {
    throw new Error(`${fieldLabel} excede o limite de 220 caracteres.`);
  }
  if (/(\([^)]*[+*][^)]*\))[+*?]/.test(clean)) {
    throw new Error(`${fieldLabel} contém quantificador aninhado potencialmente inseguro (ReDoS).`);
  }
  try {
    new RegExp(clean);
  } catch {
    throw new Error(`${fieldLabel} não é uma expressão regular válida.`);
  }
  return clean;
}

function fallbackFounderSystems(): TenantSystemRecord[] {
  return SYSTEM_DEFINITIONS.map((s) => ({
    ...s,
    tenantId: FOUNDER_TENANT_ID,
    criticality: "tier1",
    llmDataPolicy: "external_allowed",
    isActive: true
  }));
}

export async function listTenantSystems(tenantId = FOUNDER_TENANT_ID): Promise<TenantSystemRecord[]> {
  const tid = tenantId || FOUNDER_TENANT_ID;
  const cached = catalogCache.get(tid);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.systems;
  }
  const redisCached = await redisGetJson<TenantSystemRecord[]>(`catalog:systems:${tid}`);
  if (redisCached && Array.isArray(redisCached) && redisCached.length > 0) {
    catalogCache.set(tid, { expiresAt: Date.now() + CACHE_TTL_MS, systems: redisCached });
    return redisCached;
  }
  if (!pool) {
    return tid === FOUNDER_TENANT_ID ? fallbackFounderSystems() : [];
  }

  try {
    const res = await pool.query<{
      tenant_id: string;
      slug: string;
      name: string;
      name_en: string;
      category: "core" | "platform" | "ai" | "infra";
      criticality: "tier0" | "tier1" | "tier2" | "tier3";
      egress_policy: "local_only" | "external_allowed";
      is_active: boolean;
      description: string;
      description_en: string;
      projects: string[];
      extra_container_regex: string;
      exclude_container_regex: string;
      loki_project_regex: string;
      backup_hint: string[];
      grafana_path: string;
    }>(
      `SELECT tenant_id::text, slug, name, name_en, category, criticality, egress_policy, is_active,
              description, description_en, projects, extra_container_regex, exclude_container_regex,
              loki_project_regex, backup_hint, grafana_path
       FROM systems
       WHERE tenant_id = $1::uuid AND is_active = TRUE
       ORDER BY slug ASC`,
      [tid]
    );

    if (!res.rowCount && tid === FOUNDER_TENANT_ID) {
      return fallbackFounderSystems();
    }

    const systems: TenantSystemRecord[] = res.rows.map((r) => ({
      tenantId: r.tenant_id,
      slug: r.slug,
      name: r.name,
      nameEn: r.name_en || r.name,
      description: r.description || "",
      descriptionEn: r.description_en || r.description || "",
      category: r.category,
      criticality: r.criticality,
      llmDataPolicy: r.egress_policy,
      isActive: r.is_active,
      projects: Array.isArray(r.projects) ? r.projects.map(String) : [r.slug],
      extraContainerRegex: r.extra_container_regex || undefined,
      excludeContainerRegex: r.exclude_container_regex || undefined,
      lokiProjectRegex: r.loki_project_regex || r.slug,
      backupHint: Array.isArray(r.backup_hint) ? r.backup_hint.map(String) : [],
      grafanaPath: r.grafana_path || undefined
    }));

    catalogCache.set(tid, { expiresAt: Date.now() + CACHE_TTL_MS, systems });
    void redisSetJson(`catalog:systems:${tid}`, systems, 60);
    return systems;
  } catch {
    return tid === FOUNDER_TENANT_ID ? fallbackFounderSystems() : [];
  }
}

export async function getTenantSystem(tenantId: string, slug: string): Promise<TenantSystemRecord | undefined> {
  const list = await listTenantSystems(tenantId);
  return list.find((s) => s.slug === slug);
}

export async function upsertTenantSystem(
  tenantId: string,
  input: {
    slug: string;
    name: string;
    nameEn?: string;
    category?: "core" | "platform" | "ai" | "infra";
    criticality?: "tier0" | "tier1" | "tier2" | "tier3";
    llmDataPolicy?: "local_only" | "external_allowed";
    description?: string;
    descriptionEn?: string;
    projects?: string[];
    extraContainerRegex?: string;
    excludeContainerRegex?: string;
    lokiProjectRegex?: string;
    backupHint?: string[];
    grafanaPath?: string;
  }
): Promise<TenantSystemRecord> {
  if (!pool) throw new Error("Database unavailable");
  const slug = String(input.slug || "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) {
    throw new Error("Slug inválido: use de 2 a 64 caracteres minúsculos, dígitos ou hífens.");
  }
  const name = String(input.name || "").trim().slice(0, 120);
  if (name.length < 2) {
    throw new Error("Informe o nome do sistema.");
  }
  const category = (["core", "platform", "ai", "infra"].includes(String(input.category))
    ? input.category
    : "platform") as "core" | "platform" | "ai" | "infra";
  const criticality = (["tier0", "tier1", "tier2", "tier3"].includes(String(input.criticality))
    ? input.criticality
    : "tier1") as "tier0" | "tier1" | "tier2" | "tier3";
  const llmDataPolicy = input.llmDataPolicy === "local_only" ? "local_only" : "external_allowed";

  const extraRegex = validateSafeDiscoveryRegex(input.extraContainerRegex, "extraContainerRegex");
  const excludeRegex = validateSafeDiscoveryRegex(input.excludeContainerRegex, "excludeContainerRegex");
  const lokiRegex = validateSafeDiscoveryRegex(input.lokiProjectRegex || slug, "lokiProjectRegex");

  const existing = await pool.query(
    `SELECT 1 FROM systems WHERE tenant_id = $1::uuid AND slug = $2`,
    [tenantId, slug]
  );

  if (!existing.rowCount) {
    const quotaRes = await pool.query<{ max_systems: number; current_count: number }>(
      `SELECT
         COALESCE((SELECT max_systems FROM tenant_b2b_contracts WHERE tenant_id = $1::uuid AND status = 'active' ORDER BY id DESC LIMIT 1), 25) AS max_systems,
         (SELECT COUNT(*)::int FROM systems WHERE tenant_id = $1::uuid AND is_active = TRUE) AS current_count`,
      [tenantId]
    );
    const maxSys = Number(quotaRes.rows[0]?.max_systems || 25);
    const curr = Number(quotaRes.rows[0]?.current_count || 0);
    if (curr >= maxSys) {
      throw new Error(`Limite contratual atingido (${curr}/${maxSys} sistemas ativos no workspace).`);
    }
  }

  const projects = Array.isArray(input.projects) && input.projects.length > 0
    ? input.projects.map((p) => String(p).trim()).filter(Boolean).slice(0, 16)
    : [slug];
  const backupHint = Array.isArray(input.backupHint)
    ? input.backupHint.map((b) => String(b).trim()).filter(Boolean).slice(0, 20)
    : [];

  await pool.query(
    `INSERT INTO systems (
       tenant_id, slug, name, name_en, category, criticality, egress_policy, is_active,
       description, description_en, projects, extra_container_regex, exclude_container_regex,
       loki_project_regex, backup_hint, grafana_path, updated_at
     ) VALUES (
       $1::uuid, $2, $3, $4, $5, $6, $7, TRUE,
       $8, $9, $10::jsonb, $11, $12,
       $13, $14::jsonb, $15, NOW()
     )
     ON CONFLICT (tenant_id, slug) DO UPDATE SET
       name = EXCLUDED.name,
       name_en = EXCLUDED.name_en,
       category = EXCLUDED.category,
       criticality = EXCLUDED.criticality,
       egress_policy = EXCLUDED.egress_policy,
       is_active = TRUE,
       description = EXCLUDED.description,
       description_en = EXCLUDED.description_en,
       projects = EXCLUDED.projects,
       extra_container_regex = EXCLUDED.extra_container_regex,
       exclude_container_regex = EXCLUDED.exclude_container_regex,
       loki_project_regex = EXCLUDED.loki_project_regex,
       backup_hint = EXCLUDED.backup_hint,
       grafana_path = EXCLUDED.grafana_path,
       updated_at = NOW()`,
    [
      tenantId,
      slug,
      name,
      (input.nameEn || name).trim().slice(0, 120),
      category,
      criticality,
      llmDataPolicy,
      String(input.description || "").trim().slice(0, 500),
      String(input.descriptionEn || input.description || "").trim().slice(0, 500),
      JSON.stringify(projects),
      extraRegex,
      excludeRegex,
      lokiRegex,
      JSON.stringify(backupHint),
      String(input.grafanaPath || "").trim().slice(0, 200)
    ]
  );

  invalidateTenantCatalogCache(tenantId);
  const updated = await getTenantSystem(tenantId, slug);
  if (!updated) throw new Error("Falha ao carregar sistema recém-salvo.");
  return updated;
}

export async function archiveTenantSystem(tenantId: string, slug: string): Promise<boolean> {
  if (!pool) throw new Error("Database unavailable");
  const res = await pool.query(
    `UPDATE systems SET is_active = FALSE, updated_at = NOW()
     WHERE tenant_id = $1::uuid AND slug = $2`,
    [tenantId, slug]
  );
  invalidateTenantCatalogCache(tenantId);
  return (res.rowCount ?? 0) > 0;
}

export async function getTenantWorkspaceConfig(tenantId = FOUNDER_TENANT_ID): Promise<{
  id: string;
  slug: string;
  name: string;
  planTier: string;
  allowedEmailDomains: string[];
  hermesProjects: string[];
  safeServices: string[];
}> {
  if (!pool) {
    return {
      id: FOUNDER_TENANT_ID,
      slug: "ars-data-science",
      name: "Ars Data Science (EVEO Cloud)",
      planTier: "enterprise_internal",
      allowedEmailDomains: ["arsdatascience.com.br", "arsdatascience.com"],
      hermesProjects: ["ars-factory", "tempo-agro", "contdigital", "sistema-insight", "cidade-do-agro", "legalpro", "colibri", "edital-reader", "aios-matraix", "marketing"],
      safeServices: ["pqc-ipset", "earlyoom", "coletor-seguranca", "coletor-saude", "coletor-dados", "hermes-projects-gate", "hermes-wake-gate", "fail2ban", "crowdsec-firewall-bouncer", "cloudflared", "contdigital-proxy-network"]
    };
  }
  const res = await pool.query<{
    id: string;
    slug: string;
    name: string;
    plan_tier: string;
    allowed_email_domains: string[];
    hermes_projects: string[];
    safe_services: string[];
  }>(
    `SELECT id::text, slug, name, plan_tier, allowed_email_domains, hermes_projects, safe_services
     FROM tenants WHERE id = $1::uuid LIMIT 1`,
    [tenantId]
  );
  const row = res.rows[0];
  if (!row) {
    return {
      id: tenantId,
      slug: "workspace",
      name: "Workspace",
      planTier: "pro",
      allowedEmailDomains: [],
      hermesProjects: [],
      safeServices: []
    };
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    planTier: row.plan_tier,
    allowedEmailDomains: Array.isArray(row.allowed_email_domains) ? row.allowed_email_domains.map(String) : [],
    hermesProjects: Array.isArray(row.hermes_projects) ? row.hermes_projects.map(String) : [],
    safeServices: Array.isArray(row.safe_services) ? row.safe_services.map(String) : []
  };
}
