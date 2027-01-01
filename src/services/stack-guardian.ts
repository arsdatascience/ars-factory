import { pool } from "../db/index.js";
import { getLatestSystemMaturityGate } from "./fleet-maturity.js";
import { getObservabilityOverview } from "./observability.js";
import { callOpsAgent } from "./ops.js";
import { getServiceMapTopology } from "./p2-observability.js";

export type ReleaseGuardStatus = "preflight" | "watching" | "approved" | "conflict_detected" | "rolled_back";
export type ReleaseChangeType = "major" | "minor" | "patch" | "deploy" | "config";

export interface StackContainerInfo {
  containerName: string;
  image: string;
  tag: string;
  digest: string;
  commitSha: string;
  osBase: string;
  runtimes: Array<{ name: string; version: string }>;
  startedAt: string;
}

export interface SafeReleaseGuardRecord {
  id: number;
  releaseKey: string;
  systemSlug: string;
  targetComponent: string;
  fromVersion: string;
  toVersion: string;
  changeType: ReleaseChangeType;
  impactedSystems: string[];
  crossCheckResults: Array<{ systemSlug: string; healthy: boolean; detail: string }>;
  status: ReleaseGuardStatus;
  conflictReason: string;
  createdAt: string;
  updatedAt: string;
}

function isMajorSemverBump(fromVer: string, toVer: string): boolean {
  const m1 = fromVer.match(/^v?(\d+)\./);
  const m2 = toVer.match(/^v?(\d+)\./);
  if (!m1 || !m2) return false;
  return Number(m2[1]) > Number(m1[1]);
}

export async function getSystemStackInventory(systemSlug: string): Promise<{
  available: boolean;
  capturedAt: string | null;
  containers: StackContainerInfo[];
  cvePackages: number;
  impactedSystems: string[];
  releases: SafeReleaseGuardRecord[];
}> {
  const [agentRes, topo, relRes] = await Promise.all([
    callOpsAgent<{
      available?: boolean;
      capturedAt?: string;
      systems?: Record<string, { containers?: StackContainerInfo[]; cvePackages?: number }>;
    }>("/v1/ops/stack-inventory", { timeoutMs: 10000 }),
    getServiceMapTopology(),
    pool
      ? pool.query(`SELECT * FROM safe_release_guards WHERE system_slug = $1 ORDER BY created_at DESC LIMIT 20`, [systemSlug])
      : Promise.resolve({ rows: [] as Record<string, unknown>[] })
  ]);

  const sysData = agentRes.available && agentRes.data?.systems ? agentRes.data.systems[systemSlug] : undefined;
  const containers = sysData?.containers || [];

  if (pool && containers.length) {
    for (const c of containers) {
      await pool.query(
        `INSERT INTO system_component_versions
          (tenant_id, system_slug, container_name, component_kind, component_name, version, image_digest, commit_sha, captured_at)
         VALUES (app_active_tenant_id(), $1, $2, 'image', $3, $4, $5, $6, NOW())
         ON CONFLICT (tenant_id, system_slug, container_name, component_kind, component_name) DO UPDATE SET
           version = EXCLUDED.version, image_digest = EXCLUDED.image_digest, commit_sha = EXCLUDED.commit_sha, captured_at = NOW()`,
        [systemSlug, c.containerName, c.image.split(":")[0], c.tag, c.digest, c.commitSha]
      );
      for (const rt of c.runtimes || []) {
        await pool.query(
          `INSERT INTO system_component_versions
            (tenant_id, system_slug, container_name, component_kind, component_name, version, captured_at)
           VALUES (app_active_tenant_id(), $1, $2, 'runtime', $3, $4, NOW())
           ON CONFLICT (tenant_id, system_slug, container_name, component_kind, component_name) DO UPDATE SET
             version = EXCLUDED.version, captured_at = NOW()`,
          [systemSlug, c.containerName, rt.name, rt.version]
        );
      }
    }
  }

  const impactedSet = new Set<string>();
  for (const e of topo.edges || []) {
    if (e.source === systemSlug && e.target !== systemSlug) impactedSet.add(e.target);
    if (e.target === systemSlug && e.source !== systemSlug && e.source !== "traefik-proxy" && e.source !== "cloudflare-edge") {
      impactedSet.add(e.source);
    }
  }

  return {
    available: Boolean(agentRes.available),
    capturedAt: agentRes.data?.capturedAt || null,
    containers,
    cvePackages: sysData?.cvePackages ?? 0,
    impactedSystems: Array.from(impactedSet),
    releases: relRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      releaseKey: String(r.release_key),
      systemSlug: String(r.system_slug),
      targetComponent: String(r.target_component),
      fromVersion: String(r.from_version || ""),
      toVersion: String(r.to_version || ""),
      changeType: r.change_type as ReleaseChangeType,
      impactedSystems: Array.isArray(r.impacted_systems) ? r.impacted_systems.map(String) : [],
      crossCheckResults: Array.isArray(r.cross_check_results) ? r.cross_check_results : [],
      status: r.status as ReleaseGuardStatus,
      conflictReason: String(r.conflict_reason || ""),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString()
    }))
  };
}

export async function runReleasePreflight(input: {
  systemSlug: string;
  targetComponent: string;
  fromVersion: string;
  toVersion: string;
  changeType: ReleaseChangeType;
}): Promise<SafeReleaseGuardRecord> {
  if (!pool) throw new Error("Database unavailable");
  const inv = await getSystemStackInventory(input.systemSlug);
  const checkSystems = Array.from(new Set([input.systemSlug, ...inv.impactedSystems]));

  const [incRes, sloRes] = await Promise.all([
    pool.query(
      `SELECT incident_key, system_slug, severity FROM incidents WHERE status <> 'resolved' AND severity IN ('sev1', 'sev2') AND system_slug = ANY($1::text[])`,
      [checkSystems]
    ),
    pool.query(
      `SELECT s.system_slug, e.status FROM service_slos s
       JOIN LATERAL (SELECT status FROM slo_evaluations WHERE slo_id = s.id ORDER BY evaluated_at DESC LIMIT 1) e ON TRUE
       WHERE s.system_slug = ANY($1::text[]) AND e.status IN ('burning_fast', 'exhausted')`,
      [checkSystems]
    )
  ]);

  const conflicts: string[] = [];
  if (input.changeType === "major" || isMajorSemverBump(input.fromVersion, input.toVersion)) {
    if (inv.impactedSystems.length > 0) {
      conflicts.push(`Mudança MAJOR detectada com ${inv.impactedSystems.length} sistema(s) dependente(s): ${inv.impactedSystems.join(", ")}`);
    }
  }
  for (const r of incRes.rows) {
    conflicts.push(`Incidente ativo ${String(r.severity).toUpperCase()} (${r.incident_key}) em ${r.system_slug}`);
  }
  for (const r of sloRes.rows) {
    conflicts.push(`SLO ${r.status} em ${r.system_slug}`);
  }

  let hasMaturityBlock = false;
  try {
    const gate = await getLatestSystemMaturityGate(input.systemSlug);
    if (gate.assessed && !gate.releaseGatePassed && gate.criticalBlockers.length > 0) {
      hasMaturityBlock = true;
      conflicts.push(
        `ArchGate/Maturity Gate bloqueado (${gate.maturityScore.toFixed(1)}/100): ${gate.criticalBlockers.slice(0, 2).join("; ")}`
      );
    }
  } catch {
    // non-fatal if table not yet populated
  }

  const status: ReleaseGuardStatus =
    incRes.rowCount || sloRes.rowCount || hasMaturityBlock ? "conflict_detected" : "preflight";
  const releaseKey = `REL-${Date.now().toString(36).toUpperCase()}`;
  const baseline = {
    containers: inv.containers.map((c) => ({ name: c.containerName, image: c.image, tag: c.tag, commit: c.commitSha }))
  };

  const ins = await pool.query(
    `INSERT INTO safe_release_guards
      (release_key, system_slug, target_component, from_version, to_version, change_type, impacted_systems, baseline_snapshot, status, conflict_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
     RETURNING *`,
    [
      releaseKey,
      input.systemSlug,
      input.targetComponent,
      input.fromVersion,
      input.toVersion,
      input.changeType,
      JSON.stringify(inv.impactedSystems),
      JSON.stringify(baseline),
      status,
      conflicts.join(" | ")
    ]
  );
  const r = ins.rows[0];
  return {
    id: Number(r.id),
    releaseKey: String(r.release_key),
    systemSlug: String(r.system_slug),
    targetComponent: String(r.target_component),
    fromVersion: String(r.from_version),
    toVersion: String(r.to_version),
    changeType: r.change_type as ReleaseChangeType,
    impactedSystems: inv.impactedSystems,
    crossCheckResults: [],
    status: r.status as ReleaseGuardStatus,
    conflictReason: String(r.conflict_reason || ""),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString()
  };
}

export async function runCrossWatchCheck(releaseId: number): Promise<SafeReleaseGuardRecord> {
  if (!pool) throw new Error("Database unavailable");
  const curRes = await pool.query(`SELECT * FROM safe_release_guards WHERE id = $1`, [releaseId]);
  if (!curRes.rowCount) throw new Error("Release guard not found");
  const rel = curRes.rows[0];
  const impacted: string[] = Array.isArray(rel.impacted_systems) ? rel.impacted_systems.map(String) : [];
  const allToWatch = Array.from(new Set([String(rel.system_slug), ...impacted]));

  const overview = (await getObservabilityOverview()) as {
    platforms?: { probes?: Array<{ system?: string | null; up: boolean; instance: string; httpStatus: number | null; latencyMs: number | null }> };
  };
  const allProbes = overview.platforms?.probes || [];

  const results: Array<{ systemSlug: string; healthy: boolean; detail: string }> = [];
  const conflicts: string[] = [];

  let verifiedSystems = 0;
  for (const slug of allToWatch) {
    const sp = allProbes.filter((p) => p.system === slug);
    if (!sp.length) {
      results.push({ systemSlug: slug, healthy: true, detail: "Sem sondas Blackbox - não verificado" });
      continue;
    }
    verifiedSystems++;
    const down = sp.filter((p) => !p.up);
    const detail = `${sp.length - down.length}/${sp.length} sondas OK` + (down.length ? ` (fora: ${down.slice(0, 3).map((p) => p.instance).join(", ")})` : "");
    results.push({ systemSlug: slug, healthy: down.length === 0, detail });
    if (down.length) conflicts.push(`Degradação cruzada em ${slug}: ${detail}`);
  }

  // Never approve when nothing could actually be verified
  const unverifiable = verifiedSystems === 0;
  const nextStatus: ReleaseGuardStatus = conflicts.length ? "conflict_detected" : unverifiable ? "watching" : "approved";
  if (unverifiable) conflicts.push("Nenhum dos sistemas monitorados possui sondas Blackbox para validar a atualização");
  await pool.query(
    `UPDATE safe_release_guards SET status = $2, cross_check_results = $3::jsonb, conflict_reason = $4, updated_at = NOW() WHERE id = $1`,
    [releaseId, nextStatus, JSON.stringify(results), conflicts.join(" | ")]
  );

  return {
    id: Number(rel.id),
    releaseKey: String(rel.release_key),
    systemSlug: String(rel.system_slug),
    targetComponent: String(rel.target_component),
    fromVersion: String(rel.from_version || ""),
    toVersion: String(rel.to_version || ""),
    changeType: rel.change_type as ReleaseChangeType,
    impactedSystems: impacted,
    crossCheckResults: results,
    status: nextStatus,
    conflictReason: conflicts.join(" | "),
    createdAt: new Date(String(rel.created_at)).toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export async function rollbackReleaseGuard(releaseId: number): Promise<{ queued: boolean; detail: string }> {
  if (!pool) throw new Error("Database unavailable");
  const curRes = await pool.query(`SELECT system_slug, target_component, baseline_snapshot FROM safe_release_guards WHERE id = $1`, [releaseId]);
  if (!curRes.rowCount) throw new Error("Release guard not found");
  const row = curRes.rows[0];
  const snap = (row.baseline_snapshot || {}) as { containers?: Array<{ name?: string; commit?: string }> };
  const targetComp = String(row.target_component || "");
  const matchedSnap = (snap.containers || []).find((c) => c.name && c.name.toLowerCase().includes(targetComp.toLowerCase())) || snap.containers?.[0];
  const commitSha = matchedSnap?.commit || "";

  const agentRes = await callOpsAgent<{ ok?: boolean; queued?: boolean; appName?: string; deploymentUuid?: string; message?: string }>(
    "/v1/ops/coolify-rollback",
    {
      method: "POST",
      body: { systemSlug: String(row.system_slug), targetComponent: targetComp, commitSha },
      timeoutMs: 15000
    }
  );
  const queued = Boolean(agentRes.available && agentRes.data?.queued);
  const detail = queued
    ? `Rollback Coolify enfileirado (${agentRes.data?.appName || targetComp} -> ${commitSha || "HEAD"}, deploy ${agentRes.data?.deploymentUuid})`
    : `Marcado como rolled_back (${agentRes.data?.message || "sem correspondência automática de app Coolify"})`;

  await pool.query(
    `UPDATE safe_release_guards SET status = 'rolled_back', conflict_reason = $2, updated_at = NOW() WHERE id = $1`,
    [releaseId, detail]
  );
  return { queued, detail };
}
