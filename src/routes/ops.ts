import { Hono } from "hono";
import { z } from "zod";
import { clientIpFromHeaders } from "../auth.js";
import { listOpsAudit, recordOpsAudit } from "../services/audit.js";
import { getContainerNetworkRates, getSecurityLogs, getSystemDefinition, getTempoTraces } from "../services/observability.js";
import { callOpsAgent } from "../services/ops.js";
import { listAnomalyTriageRecords, updateAnomalyTriageStatus, type AnomalyTriageStatus } from "../services/anomaly-triage.js";
import { fetchEbpfFromAgent } from "./p0.js";
import {
  createTeamUser,
  listRolesAndPermissions,
  listTeamUsers,
  listUserSessions,
  revokeUserSession,
  setTeamUserPassword,
  updateTeamUser
} from "../services/users.js";
import {
  createTeamTask,
  deleteTeamTask,
  getPersistenceSummary,
  getWorkspacePreferences,
  listActiveBlacklistedIps,
  listCpuPolicies,
  listMemoryPolicies,
  listRecentSecurityEvents,
  listTeamTasks,
  listUserActivityEvents,
  parseDurationToExpiresAt,
  persistActivityRadarSnapshot,
  persistCveScanFindings,
  recordMonitoringLog,
  recordSecurityThreatEvent,
  saveWorkspacePreferences,
  syncBlacklistBan,
  syncBlacklistUnban,
  updateTeamTask,
  upsertCpuPolicy,
  upsertGuardPolicy,
  upsertMemoryPolicy,
  upsertNetworkPolicy
} from "../services/persistence.js";

export const opsRoutes = new Hono();

const IP_OR_CIDR_RE = /^[0-9a-fA-F:./]{3,48}$/;
const CONTAINER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,120}$/;
const REASON_RE = /^[A-Za-z0-9 .,:/_-]{3,120}$/;

const securityActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("crowdsec_ban"),
    ip: z.string().regex(IP_OR_CIDR_RE),
    duration: z.enum(["1h", "4h", "12h", "24h", "48h", "72h", "168h"]).default("4h"),
    reason: z.string().regex(REASON_RE).default("painel-360-manual")
  }),
  z.object({
    action: z.literal("crowdsec_unban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("fail2ban_ban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("fail2ban_unban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("cloudflare_sync")
  }),
  z.object({
    action: z.literal("pqc_audit")
  }),
  z.object({
    action: z.literal("sec_maintenance"),
    window: z.enum(["30m", "1h", "2h", "fim"])
  }),
  z.object({
    action: z.literal("sec_accept_baseline"),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("wg_restart")
  }),
  z.object({
    action: z.literal("wg_add_peer"),
    peerName: z.string().regex(/^[A-Za-z0-9_-]{2,24}$/),
    mode: z.enum(["split", "full"]).default("split"),
    confirm: z.literal("CONFIRMAR")
  })
]);

const opsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("container_logs"),
    container: z.string().regex(CONTAINER_RE),
    tail: z.number().int().min(10).max(300).default(80)
  }),
  z.object({
    action: z.literal("container_restart"),
    container: z.string().regex(CONTAINER_RE),
    allowDuringDeploy: z.boolean().default(false),
    confirm: z.string().max(16).optional()
  }),
  z.object({
    action: z.literal("service_restart"),
    service: z.enum([
      "pqc-ipset",
      "earlyoom",
      "coletor-seguranca",
      "coletor-saude",
      "coletor-dados",
      "hermes-projects-gate",
      "hermes-wake-gate",
      "fail2ban",
      "crowdsec-firewall-bouncer",
      "cloudflared",
      "contdigital-proxy-network"
    ]),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("hermes_check"),
    project: z.enum([
      "ars-factory",
      "cidade-do-agro",
      "contdigital",
      "sistema-insight",
      "tempo-agro",
      "colibri",
      "edital-reader",
      "legalpro",
      "marketing",
      "aios-matraix"
    ])
  }),
  z.object({
    action: z.literal("backup_trigger"),
    target: z.enum(["ars-factory-restic", "backup-colibri-pg"])
  }),
  z.object({
    action: z.literal("restic_unlock"),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("docker_prune_safe"),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("journal_vacuum"),
    confirm: z.literal("CONFIRMAR")
  })
]);

opsRoutes.get("/api/v1/observability/kuma", async (c) => {
  const res = await callOpsAgent("/v1/kuma/monitors", { timeoutMs: 4500 });
  if (!res.available) {
    return c.json({ available: false, total: 0, up: 0, down: 0, monitors: [], error: res.error });
  }
  return c.json(res.data);
});

opsRoutes.get("/api/v1/observability/tempo", async (c) => {
  const limit = Number(c.req.query("limit") || 20);
  return c.json(await getTempoTraces(Number.isFinite(limit) ? limit : 20));
});

opsRoutes.get("/api/v1/preferences", async (c) => {
  return c.json(await getWorkspacePreferences());
});

const workspacePrefsSchema = z.object({
  palette: z.enum(["slate-blue", "emerald-mineral", "warm-sand", "indigo-quartz", "high-contrast"]).default("slate-blue"),
  theme: z.enum(["light", "dark", "system"]).default("dark"),
  language: z.enum(["pt", "en"]).default("pt"),
  sidebarSide: z.enum(["left", "right"]).default("left")
});

opsRoutes.put("/api/v1/preferences", async (c) => {
  const raw = await c.req.json();
  const parsed = workspacePrefsSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid workspace preferences payload" }, 400);
  const saved = await saveWorkspacePreferences(parsed.data);
  return c.json({ ok: true, ...saved });
});

opsRoutes.get("/api/v1/observability/persistence", async (c) => {
  return c.json(await getPersistenceSummary());
});

opsRoutes.get("/api/v1/security/live", async (c) => {
  const [agentRes, pqcRes, cveRes, ebpfRuntime, securityLogs, audit, persistedEvents, blacklistedIps] = await Promise.all([
    callOpsAgent("/v1/security/status", { timeoutMs: 12000 }),
    callOpsAgent("/v1/ops/pqc-status", { timeoutMs: 8000 }),
    callOpsAgent<{ findings?: Parameters<typeof persistCveScanFindings>[0] }>("/v1/ops/cve-tracker", { timeoutMs: 8000 }),
    fetchEbpfFromAgent(),
    getSecurityLogs(30),
    listOpsAudit(25),
    listRecentSecurityEvents(45),
    listActiveBlacklistedIps(60)
  ]);
  return c.json({
    available: agentRes.available,
    error: agentRes.error,
    live: agentRes.data ?? null,
    pqcStatus: pqcRes.available ? pqcRes.data : null,
    cveTracker: cveRes.available ? cveRes.data : null,
    ebpfRuntime,
    logs: securityLogs,
    audit: audit.filter((a) => a.category === "security"),
    persistedEvents,
    blacklistedIps
  });
});

opsRoutes.post("/api/v1/security/cve-scan", async (c) => {
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const res = await callOpsAgent<{
    available?: boolean;
    summary?: { total?: number; critical?: number; high?: number };
    findings?: Parameters<typeof persistCveScanFindings>[0];
  }>("/v1/ops/cve-scan", { method: "POST", body: {}, timeoutMs: 90000 });
  if (res.available && res.data?.findings) {
    await persistCveScanFindings(res.data.findings);
  }
  await recordOpsAudit({
    category: "security",
    action: "cve_scan",
    target: "all-systems",
    actorIp,
    confirmProvided: true,
    ok: res.available && res.status === 200,
    statusCode: res.status,
    durationMs: 0,
    params: {},
    outputExcerpt: `CVE scan: total=${res.data?.summary?.total ?? 0} critical=${res.data?.summary?.critical ?? 0} high=${res.data?.summary?.high ?? 0}`
  });
  if (!res.available) return c.json({ available: false, error: res.error || "Ops agent unavailable" }, 503);
  return c.json(res.data ?? { available: true });
});

opsRoutes.post("/api/v1/security/actions", async (c) => {
  const raw = await c.req.json();
  const parsed = securityActionSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid security action payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const target = "ip" in body ? body.ip : "window" in body ? body.window : body.action;
  const confirmProvided = "confirm" in body && body.confirm === "CONFIRMAR";

  const agentRes = await callOpsAgent<{
    ok?: boolean;
    stdout?: string;
    stderr?: string;
    durationMs?: number;
    target?: string;
    error?: string;
  }>("/v1/security/action", { method: "POST", body, timeoutMs: 65000 });

  const excerpt = [agentRes.data?.stdout, agentRes.data?.stderr, agentRes.error].filter(Boolean).join("\n").slice(0, 4000);
  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;

  await recordOpsAudit({
    category: "security",
    action: body.action,
    target: agentRes.data?.target || target,
    actorIp,
    confirmProvided,
    ok,
    statusCode: agentRes.status,
    durationMs: agentRes.data?.durationMs ?? 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: excerpt
  });

  if (ok) {
    if (body.action === "crowdsec_ban") {
      await Promise.all([
        syncBlacklistBan({
          ip: body.ip,
          reason: body.reason,
          severity: "CRITICAL",
          expiresAt: parseDurationToExpiresAt(body.duration),
          notes: `manual:${actorIp}`
        }),
        recordSecurityThreatEvent({
          eventType: "manual_ban",
          sourceIp: body.ip,
          targetService: "crowdsec",
          severity: "CRITICAL",
          actionTaken: "BANNED",
          details: { actorIp, duration: body.duration, reason: body.reason }
        }),
        recordMonitoringLog({ level: "WARN", source: "soc-panel", message: `CrowdSec ban ${body.ip} (${body.duration}): ${body.reason}` })
      ]);
    } else if (body.action === "fail2ban_ban") {
      await Promise.all([
        syncBlacklistBan({ ip: body.ip, reason: "fail2ban:sshd:manual", severity: "HIGH", notes: `manual:${actorIp}` }),
        recordSecurityThreatEvent({
          eventType: "ssh_manual_ban",
          sourceIp: body.ip,
          targetService: "sshd",
          severity: "HIGH",
          actionTaken: "BANNED",
          details: { actorIp }
        }),
        recordMonitoringLog({ level: "WARN", source: "soc-panel", message: `Fail2ban SSH ban ${body.ip}` })
      ]);
    } else if (body.action === "crowdsec_unban" || body.action === "fail2ban_unban") {
      await Promise.all([
        syncBlacklistUnban(body.ip, `manual:${body.action}:${actorIp}`),
        recordSecurityThreatEvent({
          eventType: "manual_unban",
          sourceIp: body.ip,
          targetService: body.action === "crowdsec_unban" ? "crowdsec" : "sshd",
          severity: "INFO",
          actionTaken: "UNBANNED",
          details: { actorIp }
        }),
        recordMonitoringLog({ level: "INFO", source: "soc-panel", message: `${body.action} ${body.ip}` })
      ]);
    } else {
      await recordMonitoringLog({
        level: "INFO",
        source: "soc-panel",
        message: `Security action ${body.action} (${target})`,
        metadata: { actorIp }
      });
    }
  }

  if (!agentRes.available) {
    return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  }
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 403 | 409 | 500);
});

opsRoutes.get("/api/v1/ops/live", async (c) => {
  const [agentRes, audit] = await Promise.all([
    callOpsAgent("/v1/ops/status", { timeoutMs: 12000 }),
    listOpsAudit(35)
  ]);
  return c.json({
    available: agentRes.available,
    error: agentRes.error,
    live: agentRes.data ?? null,
    audit
  });
});

opsRoutes.post("/api/v1/ops/actions", async (c) => {
  const raw = await c.req.json();
  const parsed = opsActionSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid ops action payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const target = "container" in body ? body.container
    : "service" in body ? body.service
    : "project" in body ? body.project
    : "target" in body ? body.target
    : body.action;
  const confirmProvided = "confirm" in body && body.confirm === "CONFIRMAR";

  const agentRes = await callOpsAgent<{
    ok?: boolean;
    stdout?: string;
    stderr?: string;
    durationMs?: number;
    target?: string;
    error?: string;
  }>("/v1/ops/action", { method: "POST", body, timeoutMs: 65000 });

  const excerpt = [agentRes.data?.stdout, agentRes.data?.stderr, agentRes.error].filter(Boolean).join("\n").slice(0, 4000);
  const ok = agentRes.available && agentRes.status === 200 && (agentRes.data?.ok !== false || body.action === "hermes_check");

  // Skip noisy audit inserts on read-only container_logs inspection if preferred, or audit everything!
  await recordOpsAudit({
    category: "ops",
    action: body.action,
    target: agentRes.data?.target || target,
    actorIp,
    confirmProvided,
    ok,
    statusCode: agentRes.status,
    durationMs: agentRes.data?.durationMs ?? 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: excerpt
  });

  if (!agentRes.available) {
    return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  }
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 403 | 409 | 500);
});

opsRoutes.get("/api/v1/ops/audit", async (c) => {
  const limit = Number(c.req.query("limit") || 50);
  return c.json({ items: await listOpsAudit(Number.isFinite(limit) ? limit : 50) });
});

opsRoutes.get("/api/v1/ops/anomalies/triage", async (c) => {
  return c.json({ items: await listAnomalyTriageRecords(40) });
});

opsRoutes.get("/api/v1/ops/container-inspect", async (c) => {
  const name = String(c.req.query("name") || "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{1,120}$/.test(name)) {
    return c.json({ error: "Invalid container name" }, 400);
  }
  const res = await callOpsAgent(`/v1/ops/container-inspect?name=${encodeURIComponent(name)}`, { timeoutMs: 12000 });
  if (!res.available) return c.json({ available: false, error: res.error || "ops-agent unavailable" }, 502);
  return c.json(res.data ?? { available: false });
});

opsRoutes.post("/api/v1/ops/anomalies/:id/triage", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid anomaly id" }, 400);
  const body = (await c.req.json()) as Record<string, unknown>;
  const status = String(body.status || "") as AnomalyTriageStatus;
  if (!["open", "confirmed", "auto_corrected", "false_positive", "suppressed"].includes(status)) {
    return c.json({ error: "Invalid triage status" }, 400);
  }
  const ok = await updateAnomalyTriageStatus(id, status, String(body.note || ""));
  return c.json({ ok });
});

const ITEM_ID_RE = /^(policy:(build_cache_24h|build_cache_all|journald_500m)|img:[0-9a-f]{12,64}|cnt:[A-Za-z0-9][A-Za-z0-9_.-]{1,120}|file:\/(?:data\/coolify\/proxy|var\/log|root)\/[A-Za-z0-9._~+/@:-]{1,200})$/;

const diskGuardConfigSchema = z.object({
  armed: z.boolean(),
  warnPct: z.number().int().min(60).max(95).default(82),
  critPct: z.number().int().min(65).max(98).default(88),
  minFreeGb: z.number().int().min(20).max(1000).default(250),
  respectActiveDeploys: z.boolean().default(true),
  cooldownMinutes: z.number().int().min(10).max(1440).default(60),
  autoIncludeDangling: z.boolean().default(true),
  autoIncludeBuildCache24h: z.boolean().default(true),
  autoIncludeOldGzLogs: z.boolean().default(false),
  autoIncludeJournal500m: z.boolean().default(true)
}).refine((d) => d.critPct > d.warnPct, { message: "critPct must exceed warnPct" });

const diskGuardExecuteSchema = z.object({
  confirm: z.literal("CONFIRMAR"),
  allowDuringDeploy: z.boolean().default(false),
  itemIds: z.array(
    z.string().regex(ITEM_ID_RE).refine((v) => !v.includes(".."), "Invalid path segment")
  ).min(1).max(300)
});

opsRoutes.get("/api/v1/ops/disk-guard", async (c) => {
  const res = await callOpsAgent("/v1/ops/disk-guard", { timeoutMs: 25000 });
  if (!res.available) {
    return c.json({ error: res.error || "Ops agent unavailable", available: false }, 503);
  }
  return c.json({ available: true, ...(res.data as Record<string, unknown>) });
});

opsRoutes.post("/api/v1/ops/disk-guard/config", async (c) => {
  const raw = await c.req.json();
  const parsed = diskGuardConfigSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid disk guard configuration" }, 400);

  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string; config?: unknown }>(
    "/v1/ops/disk-guard/config",
    { method: "POST", body: parsed.data, timeoutMs: 12000 }
  );

  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;
  await recordOpsAudit({
    category: "ops",
    action: parsed.data.armed ? "disk_guard_arm" : "disk_guard_disarm",
    target: `warn=${parsed.data.warnPct}% crit=${parsed.data.critPct}% free=${parsed.data.minFreeGb}GB`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: parsed.data,
    outputExcerpt: agentRes.data?.stdout || agentRes.error || ""
  });

  if (ok) {
    const cfg = (agentRes.data?.config as Record<string, unknown> | undefined) ?? parsed.data;
    await Promise.all([
      upsertGuardPolicy("disk_guard", cfg, {
        lastStatus: parsed.data.armed ? "armed" : "disarmed",
        lastMessage: agentRes.data?.stdout ?? (parsed.data.armed ? "Guardião ARMADO" : "Guardião DESARMADO")
      }),
      recordMonitoringLog({
        level: "INFO",
        source: "ars-disk-guard",
        message: agentRes.data?.stdout || `Disk Guard ${parsed.data.armed ? "armed" : "disarmed"}`,
        metadata: parsed.data
      })
    ]);
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 500);
});

opsRoutes.post("/api/v1/ops/disk-guard/execute", async (c) => {
  const raw = await c.req.json();
  const parsed = diskGuardExecuteSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid selective prune payload" }, 400);

  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string; processed?: number; freedBytes?: number }>(
    "/v1/ops/disk-guard/execute",
    { method: "POST", body: parsed.data, timeoutMs: 125000 }
  );

  const ok = agentRes.available && (agentRes.status === 200 || agentRes.status === 207) && agentRes.data?.ok !== false;
  await recordOpsAudit({
    category: "ops",
    action: "disk_guard_execute",
    target: `${parsed.data.itemIds.length} item(s)`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: { count: parsed.data.itemIds.length, sample: parsed.data.itemIds.slice(0, 15), allowDuringDeploy: parsed.data.allowDuringDeploy },
    outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
  });

  if (ok) {
    await recordMonitoringLog({
      level: "INFO",
      source: "ars-disk-guard",
      message: `Selective cleanup executed (${parsed.data.itemIds.length} items, freed=${agentRes.data?.freedBytes ?? 0}B)`,
      metadata: { processed: agentRes.data?.processed, freedBytes: agentRes.data?.freedBytes }
    });
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 207 | 409 | 500);
});

const memoryUpdateSchema = z.object({
  container: z.string().regex(CONTAINER_RE),
  memoryMb: z.number().int().min(64).max(131072),
  reservationMb: z.number().int().min(0).max(131072),
  swapTotalMb: z.number().int().min(64).max(393216),
  swappiness: z.number().int().min(0).max(60).optional(),
  persistCoolify: z.boolean().default(true),
  allowDuringDeploy: z.boolean().default(false),
  confirm: z.literal("CONFIRMAR")
})
  .refine((d) => d.reservationMb <= d.memoryMb, { message: "reservationMb must be <= memoryMb" })
  .refine((d) => d.swapTotalMb >= d.memoryMb && d.swapTotalMb <= d.memoryMb * 3, { message: "swapTotalMb must be between 1x and 3x memoryMb" });

const memorySystemProfileSchema = z.object({
  systemSlug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  mode: z.enum(["cap_unlimited", "recommended", "tighten_swap"]),
  dryRun: z.boolean().default(true),
  persistCoolify: z.boolean().default(true),
  allowDuringDeploy: z.boolean().default(false),
  confirm: z.string().max(16).optional()
}).refine((d) => d.dryRun || d.confirm === "CONFIRMAR", { message: "Explicit CONFIRMAR required when dryRun=false" });

const memorySwapFlushSchema = z.object({
  confirm: z.literal("CONFIRMAR"),
  minReserveGb: z.number().int().min(24).max(160).default(48),
  allowDuringDeploy: z.boolean().default(false)
});

opsRoutes.get("/api/v1/ops/memory-guard", async (c) => {
  const sysParam = c.req.query("system")?.trim();
  if (sysParam && !getSystemDefinition(sysParam)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }
  const qs = sysParam ? `?system=${encodeURIComponent(sysParam)}` : "";
  const res = await callOpsAgent(`/v1/ops/memory-guard${qs}`, { timeoutMs: 25000 });
  if (!res.available) {
    return c.json({ error: res.error || "Ops agent unavailable", available: false }, 503);
  }
  return c.json({ available: true, ...(res.data as Record<string, unknown>) });
});

opsRoutes.get("/api/v1/ops/memory-policies", async (c) => {
  const sysParam = c.req.query("system")?.trim();
  if (sysParam && !getSystemDefinition(sysParam)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }
  return c.json({ items: await listMemoryPolicies(sysParam) });
});

opsRoutes.post("/api/v1/ops/memory-guard/update", async (c) => {
  const raw = await c.req.json();
  const parsed = memoryUpdateSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid container memory adjustment payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string }>(
    "/v1/ops/memory-guard/update",
    { method: "POST", body, timeoutMs: 25000 }
  );

  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;
  await recordOpsAudit({
    category: "ops",
    action: "memory_container_update",
    target: `${body.container} (${body.memoryMb}M / res=${body.reservationMb}M / sw=${body.swapTotalMb}M)`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
  });

  if (ok) {
    await Promise.all([
      upsertMemoryPolicy({
        containerName: body.container,
        memoryMb: body.memoryMb,
        reservationMb: body.reservationMb,
        swapTotalMb: body.swapTotalMb,
        swappiness: body.swappiness ?? null,
        source: "manual"
      }),
      recordMonitoringLog({
        level: "INFO",
        source: "ars-memory-guard",
        message: agentRes.data?.stdout || `Updated ${body.container} -> ${body.memoryMb}M`,
        metadata: { ...body, confirm: undefined }
      })
    ]);
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 404 | 409 | 500);
});



opsRoutes.post("/api/v1/ops/memory-guard/system-profile", async (c) => {
  const raw = await c.req.json();
  const parsed = memorySystemProfileSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid system memory profile payload" }, 400);

  const body = parsed.data;
  if (body.systemSlug !== "all" && !getSystemDefinition(body.systemSlug)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }

  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string; applied?: number }>(
    "/v1/ops/memory-guard/system-profile",
    { method: "POST", body, timeoutMs: 65000 }
  );

  const ok = agentRes.available && (agentRes.status === 200 || agentRes.status === 207) && agentRes.data?.ok !== false;
  if (!body.dryRun) {
    await recordOpsAudit({
      category: "ops",
      action: "memory_system_profile",
      target: `${body.systemSlug} (${body.mode})`,
      actorIp,
      confirmProvided: true,
      ok,
      statusCode: agentRes.status,
      durationMs: 0,
      params: { ...body, confirm: undefined },
      outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
    });
    if (ok) {
      await recordMonitoringLog({
        level: "INFO",
        source: "ars-memory-guard",
        project: body.systemSlug,
        message: `Batch memory profile ${body.mode} applied to ${body.systemSlug} (${agentRes.data?.applied ?? 0} containers)`
      });
    }
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 207 | 400 | 409 | 500);
});

opsRoutes.post("/api/v1/ops/memory-guard/swap-flush", async (c) => {
  const raw = await c.req.json();
  const parsed = memorySwapFlushSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid swap flush payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string }>(
    "/v1/ops/memory-guard/swap-flush",
    { method: "POST", body, timeoutMs: 180000 }
  );

  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;
  await recordOpsAudit({
    category: "ops",
    action: "memory_swap_flush",
    target: `minReserveGb=${body.minReserveGb}`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: { minReserveGb: body.minReserveGb, allowDuringDeploy: body.allowDuringDeploy },
    outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
  });

  if (ok) {
    await recordMonitoringLog({
      level: "INFO",
      source: "ars-memory-guard",
      message: agentRes.data?.stdout || "Analytical swap drain executed"
    });
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 409 | 500);
});

const CPUSET_RE = /^(\d+(-\d+)?(,\d+(-\d+)?)*)?$/;

const cpuUpdateSchema = z.object({
  container: z.string().regex(CONTAINER_RE),
  cpus: z.number().min(0.25).max(32),
  cpuShares: z.number().int().min(128).max(4096).default(1024),
  cpusetCpus: z.string().max(64).regex(CPUSET_RE).optional().default(""),
  persistCoolify: z.boolean().default(true),
  allowDuringDeploy: z.boolean().default(false),
  forceBelowFloor: z.boolean().default(false),
  confirm: z.literal("CONFIRMAR")
});

const cpuSystemProfileSchema = z.object({
  systemSlug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  mode: z.enum(["cap_unlimited", "recommended", "rebalance_staging"]),
  dryRun: z.boolean().default(true),
  persistCoolify: z.boolean().default(true),
  allowDuringDeploy: z.boolean().default(false),
  confirm: z.string().max(16).optional()
}).refine((d) => d.dryRun || d.confirm === "CONFIRMAR", { message: "Explicit CONFIRMAR required when dryRun=false" });

opsRoutes.get("/api/v1/ops/cpu-guard", async (c) => {
  const sysParam = c.req.query("system")?.trim();
  if (sysParam && !getSystemDefinition(sysParam)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }
  const qs = sysParam ? `?system=${encodeURIComponent(sysParam)}` : "";
  const res = await callOpsAgent(`/v1/ops/cpu-guard${qs}`, { timeoutMs: 25000 });
  if (!res.available) {
    return c.json({ error: res.error || "Ops agent unavailable", available: false }, 503);
  }
  return c.json({ available: true, ...(res.data as Record<string, unknown>) });
});

opsRoutes.get("/api/v1/ops/cpu-policies", async (c) => {
  const sysParam = c.req.query("system")?.trim();
  if (sysParam && !getSystemDefinition(sysParam)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }
  return c.json({ items: await listCpuPolicies(sysParam) });
});

opsRoutes.post("/api/v1/ops/cpu-guard/update", async (c) => {
  const raw = await c.req.json();
  const parsed = cpuUpdateSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid container vCPU adjustment payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string }>(
    "/v1/ops/cpu-guard/update",
    { method: "POST", body, timeoutMs: 25000 }
  );

  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;
  await recordOpsAudit({
    category: "ops",
    action: "cpu_container_update",
    target: `${body.container} (${body.cpus} vCPU / shares=${body.cpuShares})`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
  });

  if (ok) {
    await Promise.all([
      upsertCpuPolicy({
        containerName: body.container,
        cpus: body.cpus,
        cpuShares: body.cpuShares,
        cpusetCpus: body.cpusetCpus || null,
        source: "manual"
      }),
      recordMonitoringLog({
        level: "INFO",
        source: "ars-cpu-guard",
        message: agentRes.data?.stdout || `Updated ${body.container} -> ${body.cpus} vCPU`,
        metadata: { ...body, confirm: undefined }
      })
    ]);
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 404 | 409 | 500);
});



opsRoutes.post("/api/v1/ops/cpu-guard/system-profile", async (c) => {
  const raw = await c.req.json();
  const parsed = cpuSystemProfileSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid system vCPU profile payload" }, 400);

  const body = parsed.data;
  if (body.systemSlug !== "all" && !getSystemDefinition(body.systemSlug)) {
    return c.json({ error: "Unknown system slug" }, 400);
  }

  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string; applied?: number }>(
    "/v1/ops/cpu-guard/system-profile",
    { method: "POST", body, timeoutMs: 65000 }
  );

  const ok = agentRes.available && (agentRes.status === 200 || agentRes.status === 207) && agentRes.data?.ok !== false;
  if (!body.dryRun) {
    await recordOpsAudit({
      category: "ops",
      action: "cpu_system_profile",
      target: `${body.systemSlug} (${body.mode})`,
      actorIp,
      confirmProvided: true,
      ok,
      statusCode: agentRes.status,
      durationMs: 0,
      params: { ...body, confirm: undefined },
      outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
    });
    if (ok) {
      await recordMonitoringLog({
        level: "INFO",
        source: "ars-cpu-guard",
        project: body.systemSlug,
        message: `Batch vCPU profile ${body.mode} applied to ${body.systemSlug} (${agentRes.data?.applied ?? 0} containers)`
      });
    }
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 207 | 400 | 409 | 500);
});

const networkUpdateSchema = z.object({
  container: z.string().regex(CONTAINER_RE),
  txMbps: z.number().int().min(0).max(10000),
  confirm: z.literal("CONFIRMAR")
});

let systemicGovCache: { expiresAt: number; payload: Record<string, unknown> } | null = null;
const SYSTEMIC_GOV_TTL_MS = 15_000;

opsRoutes.get("/api/v1/ops/systemic-governance", async (c) => {
  const forceRefresh = c.req.query("refresh") === "1";
  if (!forceRefresh && systemicGovCache && Date.now() < systemicGovCache.expiresAt) {
    return c.json(systemicGovCache.payload);
  }
  const [memRes, cpuRes, netRes, rates] = await Promise.all([
    callOpsAgent<{
      host?: Record<string, unknown>;
      budget?: Record<string, unknown>;
      bySystem?: Array<Record<string, unknown>>;
      containers?: Array<Record<string, unknown>>;
    }>("/v1/ops/memory-guard", { timeoutMs: 25000 }),
    callOpsAgent<{
      host?: Record<string, unknown>;
      bySystem?: Array<Record<string, unknown>>;
      containers?: Array<Record<string, unknown>>;
    }>("/v1/ops/cpu-guard", { timeoutMs: 25000 }),
    callOpsAgent<{
      containers?: Array<{
        name: string;
        networks?: string[];
        publishedPorts?: string[];
        traefikHosts?: string[];
        txMbps?: number;
        policyTxMbps?: number;
      }>;
    }>("/v1/ops/network-guard", { timeoutMs: 20000 }),
    getContainerNetworkRates()
  ]);

  if (!memRes.available && !cpuRes.available) {
    return c.json({ available: false, error: memRes.error || cpuRes.error || "Ops agent unavailable" }, 503);
  }

  const cpuByName = new Map<string, Record<string, unknown>>();
  for (const item of cpuRes.data?.containers || []) {
    if (typeof item.name === "string") cpuByName.set(item.name, item);
  }
  const netByName = new Map<string, {
    networks?: string[];
    publishedPorts?: string[];
    traefikHosts?: string[];
    txMbps?: number;
    policyTxMbps?: number;
  }>();
  for (const item of netRes.data?.containers || []) {
    if (item.name) netByName.set(item.name, item);
  }

  const memContainers = memRes.data?.containers || [];
  const merged = memContainers.map((m) => {
    const name = String(m.name || "");
    const cpu = cpuByName.get(name) || {};
    const net = netByName.get(name) || {};
    const rxBps = rates.rxByName[name] ?? 0;
    const txBps = rates.txByName[name] ?? 0;
    const dropPerSec = rates.dropByName[name] ?? 0;
    return {
      ...m,
      currentCpuPercent: cpu.currentCpuPercent ?? 0,
      cpuLimitCpus: cpu.cpuLimitCpus ?? 0,
      usagePercentOfLimit: cpu.usagePercentOfLimit ?? m.usagePercentOfLimit ?? 0,
      cpuUsagePercentOfLimit: cpu.usagePercentOfLimit ?? 0,
      cpuShares: cpu.cpuShares ?? 1024,
      throttledPercent: cpu.throttledPercent ?? 0,
      psiSomeAvg10: cpu.psiSomeAvg10 ?? 0,
      cpusetCpus: cpu.cpusetCpus ?? "",
      cpusetEffective: cpu.cpusetEffective ?? "all",
      cpuRecommended: cpu.recommended ?? null,
      minSafeCpus: cpu.minSafeCpus ?? 0.25,
      rxBytesPerSec: rxBps,
      txBytesPerSec: txBps,
      dropPerSec,
      networks: net.networks || [],
      publishedPorts: net.publishedPorts || [],
      traefikHosts: net.traefikHosts || [],
      txMbps: net.txMbps ?? 0,
      policyTxMbps: net.policyTxMbps ?? 0
    };
  });

  const cpuSysMap = new Map<string, Record<string, unknown>>();
  for (const s of cpuRes.data?.bySystem || []) {
    if (typeof s.systemSlug === "string") cpuSysMap.set(s.systemSlug, s);
  }
  const netSysTotals = new Map<string, { rxBps: number; txBps: number; netCapped: number }>();
  for (const row of merged) {
    const slug = String((row as Record<string, unknown>).systemSlug || "coolify-core");
    const cur = netSysTotals.get(slug) || { rxBps: 0, txBps: 0, netCapped: 0 };
    cur.rxBps += row.rxBytesPerSec || 0;
    cur.txBps += row.txBytesPerSec || 0;
    if ((row.txMbps || 0) > 0) cur.netCapped += 1;
    netSysTotals.set(slug, cur);
  }

  const bySystem = (memRes.data?.bySystem || []).map((ms) => {
    const slug = String(ms.systemSlug || "");
    const cs = cpuSysMap.get(slug) || {};
    const ns = netSysTotals.get(slug) || { rxBps: 0, txBps: 0, netCapped: 0 };
    return {
      ...ms,
      currentCpuPercent: cs.currentCpuPercent ?? 0,
      sumLimitCpus: cs.sumLimitCpus ?? 0,
      cpuUnlimitedCount: cs.unlimitedCount ?? 0,
      throttledCount: cs.throttledCount ?? 0,
      rxBytesPerSec: ns.rxBps,
      txBytesPerSec: ns.txBps,
      netCappedCount: ns.netCapped
    };
  });

  const payload = {
    available: true,
    generatedAt: new Date().toISOString(),
    memHost: memRes.data?.host || {},
    memBudget: memRes.data?.budget || {},
    cpuHost: cpuRes.data?.host || {},
    bySystem,
    containers: merged
  };
  systemicGovCache = { expiresAt: Date.now() + SYSTEMIC_GOV_TTL_MS, payload };
  return c.json(payload);
});

opsRoutes.post("/api/v1/ops/network-guard/update", async (c) => {
  const raw = await c.req.json();
  const parsed = networkUpdateSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid network QoS payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const agentRes = await callOpsAgent<{ ok?: boolean; stdout?: string; error?: string }>(
    "/v1/ops/network-guard/update",
    { method: "POST", body, timeoutMs: 20000 }
  );

  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;
  if (ok) systemicGovCache = null;
  await recordOpsAudit({
    category: "ops",
    action: "network_qos_update",
    target: `${body.container} (txMbps=${body.txMbps})`,
    actorIp,
    confirmProvided: true,
    ok,
    statusCode: agentRes.status,
    durationMs: 0,
    params: { container: body.container, txMbps: body.txMbps },
    outputExcerpt: [agentRes.data?.stdout, agentRes.data?.error, agentRes.error].filter(Boolean).join("\n").slice(0, 4000)
  });

  if (ok) {
    await Promise.all([
      upsertNetworkPolicy({ containerName: body.container, txMbps: body.txMbps, source: "manual" }),
      recordMonitoringLog({
        level: "INFO",
        source: "ars-network-guard",
        message: agentRes.data?.stdout || `Updated ${body.container} txMbps=${body.txMbps}`,
        metadata: { container: body.container, txMbps: body.txMbps }
      })
    ]);
  }

  if (!agentRes.available) return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 404 | 409 | 500);
});

const teamTaskCreateSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().max(2000).optional(),
  systemSlug: z.string().trim().min(2).max(64).default("coolify-core"),
  taskType: z.enum(["dev", "support", "infra", "bug"]).default("dev"),
  priority: z.enum(["P0", "P1", "P2", "P3"]).default("P2"),
  status: z.enum(["triage", "ready", "in_progress", "qa", "blocked", "done"]).default("triage"),
  assignee: z.string().trim().min(1).max(80).default("Não atribuído"),
  slaHours: z.number().int().min(1).max(720).default(24),
  blockedReason: z.string().max(400).optional(),
  sourceRef: z.string().max(200).optional()
});

const teamTaskPatchSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  description: z.string().max(2000).optional(),
  systemSlug: z.string().trim().min(2).max(64).optional(),
  taskType: z.enum(["dev", "support", "infra", "bug"]).optional(),
  priority: z.enum(["P0", "P1", "P2", "P3"]).optional(),
  status: z.enum(["triage", "ready", "in_progress", "qa", "blocked", "done"]).optional(),
  assignee: z.string().trim().min(1).max(80).optional(),
  blockedReason: z.string().max(400).optional()
});

opsRoutes.get("/api/v1/ops/team-tasks", async (c) => {
  const sys = c.req.query("system")?.trim();
  const items = await listTeamTasks(sys || undefined);
  const now = Date.now();
  const open = items.filter((t) => t.status !== "done");
  const inProgress = items.filter((t) => t.status === "in_progress").length;
  const blocked = items.filter((t) => t.status === "blocked").length;
  const slaRisk = open.filter((t) => {
    const due = Date.parse(t.dueAt);
    return Number.isFinite(due) && due - now <= 4 * 3600_000;
  }).length;
  const doneCount = items.filter((t) => t.status === "done").length;
  return c.json({
    items,
    summary: {
      total: items.length,
      open: open.length,
      inProgress,
      blocked,
      slaRisk,
      done: doneCount
    }
  });
});

opsRoutes.post("/api/v1/ops/team-tasks", async (c) => {
  const raw = await c.req.json();
  const parsed = teamTaskCreateSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid task payload" }, 400);
  const task = await createTeamTask(parsed.data);
  if (!task) return c.json({ error: "Database persistence unavailable" }, 503);
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  await recordOpsAudit({
    category: "ops",
    action: "team_task_create",
    target: `#${task.id} ${task.title}`,
    actorIp,
    confirmProvided: true,
    ok: true,
    statusCode: 201,
    durationMs: 0,
    params: { systemSlug: task.systemSlug, priority: task.priority, assignee: task.assignee },
    outputExcerpt: `Created task #${task.id}`
  });
  return c.json({ ok: true, task }, 201);
});

opsRoutes.patch("/api/v1/ops/team-tasks/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid task id" }, 400);
  const raw = await c.req.json();
  const parsed = teamTaskPatchSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid task patch payload" }, 400);
  const task = await updateTeamTask(id, parsed.data);
  if (!task) return c.json({ error: "Task not found or DB unavailable" }, 404);
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  await recordOpsAudit({
    category: "ops",
    action: "team_task_update",
    target: `#${task.id} -> ${task.status} (${task.assignee})`,
    actorIp,
    confirmProvided: true,
    ok: true,
    statusCode: 200,
    durationMs: 0,
    params: parsed.data,
    outputExcerpt: `Updated task #${task.id}`
  });
  return c.json({ ok: true, task });
});

opsRoutes.delete("/api/v1/ops/team-tasks/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid task id" }, 400);
  const ok = await deleteTeamTask(id);
  if (!ok) return c.json({ error: "Task not found" }, 404);
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  await recordOpsAudit({
    category: "ops",
    action: "team_task_delete",
    target: `#${id}`,
    actorIp,
    confirmProvided: true,
    ok: true,
    statusCode: 200,
    durationMs: 0,
    params: { id },
    outputExcerpt: `Deleted task #${id}`
  });
  return c.json({ ok: true });
});

opsRoutes.get("/api/v1/ops/activity-radar", async (c) => {
  const res = await callOpsAgent<Record<string, unknown>>("/v1/ops/activity-radar", { timeoutMs: 20000 });
  if (res.available && res.data) {
    await persistActivityRadarSnapshot(res.data as Parameters<typeof persistActivityRadarSnapshot>[0]);
  }
  const persistedHistory = await listUserActivityEvents(100);
  if (!res.available) {
    return c.json({ available: false, error: res.error || "Ops agent unavailable", persistedHistory }, 503);
  }
  return c.json({ ...(res.data ?? { available: true }), persistedHistory });
});

const userCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  jobTitle: z.string().trim().min(1).max(80).default("Dev"),
  roleSlug: z.enum(["super_admin", "cto_ops", "cpo_product", "dev", "support", "viewer"]).default("dev"),
  systemSlug: z.string().trim().min(1).max(64).default("*"),
  accessLevel: z.enum(["admin", "operator", "viewer"]).default("operator"),
  password: z.string().min(8).max(128).optional()
});

const userPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160).optional(),
  jobTitle: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["active", "invited", "suspended"]).optional(),
  roleSlug: z.enum(["super_admin", "cto_ops", "cpo_product", "dev", "support", "viewer"]).optional(),
  systemSlug: z.string().trim().min(1).max(64).optional(),
  accessLevel: z.enum(["admin", "operator", "viewer"]).optional()
});

const userPasswordSchema = z.object({
  password: z.string().min(8).max(128)
});

opsRoutes.get("/api/v1/ops/users", async (c) => {
  const [users, rbac, sessions] = await Promise.all([
    listTeamUsers(),
    listRolesAndPermissions(),
    listUserSessions()
  ]);
  return c.json({ users, roles: rbac.roles, permissions: rbac.permissions, sessions });
});

opsRoutes.post("/api/v1/ops/users", async (c) => {
  const raw = await c.req.json();
  const parsed = userCreateSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid user payload" }, 400);
  try {
    const user = await createTeamUser(parsed.data);
    if (!user) return c.json({ error: "Database persistence unavailable" }, 503);
    const actorIp = clientIpFromHeaders((name) => c.req.header(name));
    await recordOpsAudit({
      category: "security",
      action: "team_user_create",
      target: `${user.email} (${parsed.data.roleSlug})`,
      actorIp,
      confirmProvided: true,
      ok: true,
      statusCode: 201,
      durationMs: 0,
      params: { email: user.email, jobTitle: user.jobTitle, roleSlug: parsed.data.roleSlug, systemSlug: parsed.data.systemSlug },
      outputExcerpt: `Created user ${user.email}`
    });
    return c.json({ ok: true, user }, 201);
  } catch (err) {
    const msg = err instanceof Error && err.message.includes("unique") ? "Email already registered" : "Failed to create user";
    return c.json({ error: msg }, 409);
  }
});

opsRoutes.patch("/api/v1/ops/users/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid user id" }, 400);
  const raw = await c.req.json();
  const parsed = userPatchSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid user update payload" }, 400);
  const user = await updateTeamUser(id, parsed.data);
  if (!user) return c.json({ error: "User not found" }, 404);
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  await recordOpsAudit({
    category: "security",
    action: "team_user_update",
    target: `${user.email}`,
    actorIp,
    confirmProvided: true,
    ok: true,
    statusCode: 200,
    durationMs: 0,
    params: parsed.data,
    outputExcerpt: `Updated user ${user.email}`
  });
  return c.json({ ok: true, user });
});

opsRoutes.post("/api/v1/ops/users/:id/password", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid user id" }, 400);
  const raw = await c.req.json();
  const parsed = userPasswordSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Password must have 8..128 characters" }, 400);
  const ok = await setTeamUserPassword(id, parsed.data.password);
  if (!ok) return c.json({ error: "User not found" }, 404);
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  await recordOpsAudit({
    category: "security",
    action: "team_user_password_set",
    target: `user#${id}`,
    actorIp,
    confirmProvided: true,
    ok: true,
    statusCode: 200,
    durationMs: 0,
    params: { userId: id },
    outputExcerpt: `Updated password for user#${id}`
  });
  return c.json({ ok: true });
});

opsRoutes.post("/api/v1/ops/users/sessions/:id/revoke", async (c) => {
  const sessionId = c.req.param("id");
  if (!/^[0-9a-fA-F-]{36}$/.test(sessionId)) return c.json({ error: "Invalid session id" }, 400);
  const ok = await revokeUserSession(sessionId);
  if (!ok) return c.json({ error: "Session not found or already revoked" }, 404);
  return c.json({ ok: true });
});
