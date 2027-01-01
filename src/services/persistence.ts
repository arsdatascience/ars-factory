import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "../config.js";
import { databaseReady, pool } from "../db/index.js";
import { logger } from "../logger.js";
import { tryAcquireLeaderLease } from "./leader-election.js";
import { getObservabilityOverview, normalizeCanonicalSystemSlug } from "./observability.js";
import { callOpsAgent } from "./ops.js";

export interface WorkspacePreferences {
  palette: string;
  theme: "light" | "dark" | "system";
  language: "pt" | "en";
  sidebarSide: "left" | "right";
  updatedAt?: string;
}

export interface GuardPolicyRow {
  policyKey: string;
  config: Record<string, unknown>;
  lastStatus: string | null;
  lastMessage: string | null;
  lastFreedBytes: number;
  lastRunAt: string | null;
  updatedAt: string;
}

export interface MemoryPolicyRow {
  containerName: string;
  composeProject: string;
  composeService: string;
  systemSlug: string;
  coolifyKind: string | null;
  coolifyUuid: string | null;
  memoryMb: number;
  reservationMb: number;
  swapTotalMb: number;
  swappiness: number | null;
  source: string;
  updatedAt: string;
}

export interface CpuPolicyRow {
  containerName: string;
  systemSlug: string;
  coolifyKind: string | null;
  coolifyUuid: string | null;
  cpus: number;
  cpuShares: number;
  cpusetCpus: string | null;
  source: string;
  updatedAt: string;
}

export interface SecurityThreatEventRow {
  id: number;
  timestamp: string;
  eventType: string;
  sourceIp: string;
  targetService: string | null;
  targetUser: string | null;
  severity: string;
  actionTaken: string;
  details: Record<string, unknown>;
}

export interface BlacklistedIpRow {
  ipAddress: string;
  reason: string;
  offenseCount: number;
  severity: string;
  bannedAt: string;
  expiresAt: string | null;
  isActive: boolean;
  notes: string | null;
}

const DEFAULT_PREFS: WorkspacePreferences = {
  palette: "slate-blue",
  theme: "dark",
  language: "pt",
  sidebarSide: "left"
};

const clip = (val: string | null | undefined, max: number, fallback = ""): string => {
  const s = (val ?? "").trim();
  return (s || fallback).slice(0, max);
};

export function parseDurationToExpiresAt(duration?: string): Date | null {
  if (!duration) return null;
  const m = /^(\d+)([hmd])$/i.exec(duration.trim());
  if (!m) return null;
  const qty = Number(m[1]);
  const unit = m[2].toLowerCase();
  const multMs = unit === "d" ? 86400_000 : unit === "h" ? 3600_000 : 60_000;
  return new Date(Date.now() + qty * multMs);
}

export async function getWorkspacePreferences(id = "operator:default"): Promise<WorkspacePreferences & { persisted: boolean }> {
  if (!pool) return { ...DEFAULT_PREFS, persisted: false };
  try {
    const { rows } = await pool.query<{
      palette: string;
      theme: "light" | "dark" | "system";
      language: "pt" | "en";
      sidebarSide: "left" | "right";
      updatedAt: string;
    }>(
      `SELECT palette, theme, language, sidebar_side AS "sidebarSide", updated_at AS "updatedAt"
       FROM workspace_preferences WHERE id = $1`,
      [clip(id, 64, "operator:default")]
    );
    if (!rows[0]) return { ...DEFAULT_PREFS, persisted: false };
    return { ...rows[0], persisted: true };
  } catch (err) {
    logger.warn({ err }, "Failed to read workspace_preferences");
    return { ...DEFAULT_PREFS, persisted: false };
  }
}

export async function saveWorkspacePreferences(
  prefs: Omit<WorkspacePreferences, "updatedAt">,
  id = "operator:default"
): Promise<WorkspacePreferences & { persisted: boolean }> {
  if (!pool) return { ...prefs, persisted: false };
  try {
    const { rows } = await pool.query<WorkspacePreferences>(
      `INSERT INTO workspace_preferences (id, palette, theme, language, sidebar_side, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (id) DO UPDATE SET
         palette = EXCLUDED.palette,
         theme = EXCLUDED.theme,
         language = EXCLUDED.language,
         sidebar_side = EXCLUDED.sidebar_side,
         updated_at = NOW()
       RETURNING palette, theme, language, sidebar_side AS "sidebarSide", updated_at AS "updatedAt"`,
      [
        clip(id, 64, "operator:default"),
        clip(prefs.palette, 64, "slate-blue"),
        clip(prefs.theme, 16, "dark"),
        clip(prefs.language, 8, "pt"),
        clip(prefs.sidebarSide, 8, "left")
      ]
    );
    return { ...rows[0], persisted: true };
  } catch (err) {
    logger.warn({ err }, "Failed to save workspace_preferences");
    return { ...prefs, persisted: false };
  }
}

export async function getGuardPolicy(policyKey = "disk_guard"): Promise<GuardPolicyRow | null> {
  if (!pool) return null;
  try {
    const { rows } = await pool.query<GuardPolicyRow>(
      `SELECT policy_key AS "policyKey",
              config,
              last_status AS "lastStatus",
              last_message AS "lastMessage",
              last_freed_bytes::bigint AS "lastFreedBytes",
              last_run_at AS "lastRunAt",
              updated_at AS "updatedAt"
       FROM guard_policies WHERE policy_key = $1`,
      [clip(policyKey, 64)]
    );
    return rows[0] ? { ...rows[0], lastFreedBytes: Number(rows[0].lastFreedBytes || 0) } : null;
  } catch (err) {
    logger.warn({ err }, "Failed to query guard_policies");
    return null;
  }
}

export async function upsertGuardPolicy(
  policyKey: string,
  policyConfig: Record<string, unknown>,
  status?: { lastStatus?: string | null; lastMessage?: string | null; lastFreedBytes?: number | null; lastRunAt?: number | string | null }
): Promise<void> {
  if (!pool) return;
  try {
    let runAt: Date | null = null;
    if (typeof status?.lastRunAt === "number" && status.lastRunAt > 0) {
      runAt = new Date(status.lastRunAt * 1000);
    } else if (typeof status?.lastRunAt === "string" && status.lastRunAt) {
      const parsed = new Date(status.lastRunAt);
      if (!Number.isNaN(parsed.getTime())) runAt = parsed;
    }
    await pool.query(
      `INSERT INTO guard_policies (policy_key, config, last_status, last_message, last_freed_bytes, last_run_at, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, $5, $6, NOW())
       ON CONFLICT (policy_key) DO UPDATE SET
         config = EXCLUDED.config,
         last_status = COALESCE(EXCLUDED.last_status, guard_policies.last_status),
         last_message = COALESCE(EXCLUDED.last_message, guard_policies.last_message),
         last_freed_bytes = GREATEST(0, COALESCE(EXCLUDED.last_freed_bytes, guard_policies.last_freed_bytes)),
         last_run_at = COALESCE(EXCLUDED.last_run_at, guard_policies.last_run_at),
         updated_at = NOW()`,
      [
        clip(policyKey, 64),
        JSON.stringify(policyConfig ?? {}),
        status?.lastStatus ? clip(status.lastStatus, 64) : null,
        status?.lastMessage ?? null,
        Math.max(0, Math.round(Number(status?.lastFreedBytes ?? 0))),
        runAt
      ]
    );
  } catch (err) {
    logger.warn({ err, policyKey }, "Failed to upsert guard_policies");
  }
}

export async function upsertMemoryPolicy(entry: {
  containerName: string;
  composeProject?: string | null;
  composeService?: string | null;
  systemSlug?: string | null;
  coolifyKind?: string | null;
  coolifyUuid?: string | null;
  memoryMb: number;
  reservationMb: number;
  swapTotalMb: number;
  swappiness?: number | null;
  source?: string;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO memory_guard_policies
       (container_name, compose_project, compose_service, system_slug, coolify_kind, coolify_uuid,
        memory_mb, reservation_mb, swap_total_mb, swappiness, source, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (container_name) DO UPDATE SET
         compose_project = CASE WHEN EXCLUDED.compose_project <> '' THEN EXCLUDED.compose_project ELSE memory_guard_policies.compose_project END,
         compose_service = CASE WHEN EXCLUDED.compose_service <> '' THEN EXCLUDED.compose_service ELSE memory_guard_policies.compose_service END,
         system_slug = EXCLUDED.system_slug,
         coolify_kind = COALESCE(EXCLUDED.coolify_kind, memory_guard_policies.coolify_kind),
         coolify_uuid = COALESCE(EXCLUDED.coolify_uuid, memory_guard_policies.coolify_uuid),
         memory_mb = EXCLUDED.memory_mb,
         reservation_mb = EXCLUDED.reservation_mb,
         swap_total_mb = EXCLUDED.swap_total_mb,
         swappiness = COALESCE(EXCLUDED.swappiness, memory_guard_policies.swappiness),
         source = EXCLUDED.source,
         updated_at = NOW()`,
      [
        clip(entry.containerName, 128),
        clip(entry.composeProject, 128),
        clip(entry.composeService, 128),
        normalizeCanonicalSystemSlug(entry.systemSlug),
        entry.coolifyKind ? clip(entry.coolifyKind, 32) : null,
        entry.coolifyUuid ? clip(entry.coolifyUuid, 64) : null,
        Math.round(entry.memoryMb),
        Math.max(0, Math.round(entry.reservationMb)),
        Math.round(entry.swapTotalMb),
        entry.swappiness !== undefined && entry.swappiness !== null ? Math.round(entry.swappiness) : null,
        clip(entry.source, 32, "manual")
      ]
    );
  } catch (err) {
    logger.warn({ err, container: entry.containerName }, "Failed to upsert memory_guard_policies");
  }
}

export async function listMemoryPolicies(systemSlug?: string): Promise<MemoryPolicyRow[]> {
  if (!pool) return [];
  try {
    const params: unknown[] = [];
    const where = systemSlug ? (params.push(systemSlug), "WHERE system_slug = $1") : "";
    const { rows } = await pool.query<MemoryPolicyRow>(
      `SELECT container_name AS "containerName",
              compose_project AS "composeProject",
              compose_service AS "composeService",
              system_slug AS "systemSlug",
              coolify_kind AS "coolifyKind",
              coolify_uuid AS "coolifyUuid",
              memory_mb AS "memoryMb",
              reservation_mb AS "reservationMb",
              swap_total_mb AS "swapTotalMb",
              swappiness,
              source,
              updated_at AS "updatedAt"
       FROM memory_guard_policies
       ${where}
       ORDER BY system_slug, container_name
       LIMIT 400`,
      params
    );
    return rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list memory_guard_policies");
    return [];
  }
}

export async function upsertCpuPolicy(entry: {
  containerName: string;
  systemSlug?: string;
  coolifyKind?: string | null;
  coolifyUuid?: string | null;
  cpus: number;
  cpuShares: number;
  cpusetCpus?: string | null;
  source?: string;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO cpu_guard_policies
       (container_name, system_slug, coolify_kind, coolify_uuid, cpus, cpu_shares, cpuset_cpus, source, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (container_name) DO UPDATE SET
         system_slug = EXCLUDED.system_slug,
         coolify_kind = COALESCE(EXCLUDED.coolify_kind, cpu_guard_policies.coolify_kind),
         coolify_uuid = COALESCE(EXCLUDED.coolify_uuid, cpu_guard_policies.coolify_uuid),
         cpus = EXCLUDED.cpus,
         cpu_shares = EXCLUDED.cpu_shares,
         cpuset_cpus = EXCLUDED.cpuset_cpus,
         source = EXCLUDED.source,
         updated_at = NOW()`,
      [
        clip(entry.containerName, 128),
        normalizeCanonicalSystemSlug(entry.systemSlug),
        entry.coolifyKind ? clip(entry.coolifyKind, 32) : null,
        entry.coolifyUuid ? clip(entry.coolifyUuid, 64) : null,
        Number(entry.cpus.toFixed(2)),
        Math.round(entry.cpuShares),
        entry.cpusetCpus ? clip(entry.cpusetCpus, 64) : null,
        clip(entry.source, 32, "manual")
      ]
    );
  } catch (err) {
    logger.warn({ err, container: entry.containerName }, "Failed to upsert cpu_guard_policies");
  }
}

export async function upsertNetworkPolicy(entry: {
  containerName: string;
  txMbps: number;
  source?: string;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO network_guard_policies (container_name, tx_mbps, source, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (container_name) DO UPDATE SET
         tx_mbps = EXCLUDED.tx_mbps,
         source = EXCLUDED.source,
         updated_at = NOW()`,
      [clip(entry.containerName, 128), Math.max(0, Math.round(entry.txMbps)), clip(entry.source, 32, "manual")]
    );
  } catch (err) {
    logger.warn({ err, container: entry.containerName }, "Failed to upsert network_guard_policies");
  }
}

export async function listCpuPolicies(systemSlug?: string): Promise<CpuPolicyRow[]> {
  if (!pool) return [];
  try {
    const params: unknown[] = [];
    const where = systemSlug ? (params.push(systemSlug), "WHERE system_slug = $1") : "";
    const { rows } = await pool.query<CpuPolicyRow>(
      `SELECT container_name AS "containerName",
              system_slug AS "systemSlug",
              coolify_kind AS "coolifyKind",
              coolify_uuid AS "coolifyUuid",
              cpus::float8 AS "cpus",
              cpu_shares AS "cpuShares",
              cpuset_cpus AS "cpusetCpus",
              source,
              updated_at AS "updatedAt"
       FROM cpu_guard_policies
       ${where}
       ORDER BY system_slug, container_name
       LIMIT 400`,
      params
    );
    return rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list cpu_guard_policies");
    return [];
  }
}

export async function recordSecurityThreatEvent(entry: {
  eventType: string;
  sourceIp: string;
  targetService?: string | null;
  targetUser?: string | null;
  severity?: string;
  actionTaken?: string;
  details?: Record<string, unknown>;
  occurredAt?: Date;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO security_threat_events
       (timestamp, event_type, source_ip, target_service, target_user, severity, action_taken, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        entry.occurredAt ?? new Date(),
        clip(entry.eventType, 32, "soc_event"),
        clip(entry.sourceIp, 45, "0.0.0.0"),
        entry.targetService ? clip(entry.targetService, 64) : null,
        entry.targetUser ? clip(entry.targetUser, 64) : null,
        clip(entry.severity, 16, "HIGH").toUpperCase(),
        clip(entry.actionTaken, 32, "LOGGED"),
        JSON.stringify(entry.details ?? {})
      ]
    );
  } catch (err) {
    logger.warn({ err, eventType: entry.eventType }, "Failed to insert security_threat_events");
  }
}

export async function listRecentSecurityEvents(limit = 45): Promise<SecurityThreatEventRow[]> {
  if (!pool) return [];
  const safeLimit = Math.min(Math.max(1, limit), 150);
  try {
    const { rows } = await pool.query<SecurityThreatEventRow>(
      `SELECT id::int,
              timestamp,
              event_type AS "eventType",
              source_ip AS "sourceIp",
              target_service AS "targetService",
              target_user AS "targetUser",
              severity,
              action_taken AS "actionTaken",
              details
       FROM security_threat_events
       ORDER BY timestamp DESC, id DESC
       LIMIT $1`,
      [safeLimit]
    );
    return rows;
  } catch (err) {
    logger.warn({ err }, "Failed to query security_threat_events");
    return [];
  }
}

export async function syncBlacklistBan(params: {
  ip: string;
  reason: string;
  severity?: string;
  expiresAt?: Date | null;
  notes?: string;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO active_blacklisted_ips
       (ip_address, reason, offense_count, severity, banned_at, expires_at, is_active, notes)
       VALUES ($1, $2, 1, $3, NOW(), $4, TRUE, $5)
       ON CONFLICT (ip_address) DO UPDATE SET
         reason = EXCLUDED.reason,
         offense_count = CASE
           WHEN active_blacklisted_ips.is_active THEN active_blacklisted_ips.offense_count
           ELSE active_blacklisted_ips.offense_count + 1
         END,
         severity = EXCLUDED.severity,
         banned_at = CASE WHEN active_blacklisted_ips.is_active THEN active_blacklisted_ips.banned_at ELSE NOW() END,
         expires_at = COALESCE(EXCLUDED.expires_at, active_blacklisted_ips.expires_at),
         is_active = TRUE,
         notes = COALESCE(EXCLUDED.notes, active_blacklisted_ips.notes)`,
      [
        clip(params.ip, 45),
        clip(params.reason, 128, "painel-360"),
        clip(params.severity, 16, "CRITICAL").toUpperCase(),
        params.expiresAt ?? null,
        params.notes ?? null
      ]
    );
  } catch (err) {
    logger.warn({ err, ip: params.ip }, "Failed to upsert active_blacklisted_ips");
  }
}

export async function syncBlacklistUnban(ip: string, note = "unbanned"): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `UPDATE active_blacklisted_ips
       SET is_active = FALSE,
           expires_at = NOW(),
           notes = COALESCE(notes || ' | ', '') || $2
       WHERE ip_address = $1`,
      [clip(ip, 45), note.slice(0, 200)]
    );
  } catch (err) {
    logger.warn({ err, ip }, "Failed to deactivate active_blacklisted_ips");
  }
}

export async function listActiveBlacklistedIps(limit = 60): Promise<BlacklistedIpRow[]> {
  if (!pool) return [];
  const safeLimit = Math.min(Math.max(1, limit), 200);
  try {
    const { rows } = await pool.query<BlacklistedIpRow>(
      `SELECT ip_address AS "ipAddress",
              reason,
              offense_count AS "offenseCount",
              severity,
              banned_at AS "bannedAt",
              expires_at AS "expiresAt",
              is_active AS "isActive",
              notes
       FROM active_blacklisted_ips
       ORDER BY is_active DESC, banned_at DESC
       LIMIT $1`,
      [safeLimit]
    );
    return rows;
  } catch (err) {
    logger.warn({ err }, "Failed to query active_blacklisted_ips");
    return [];
  }
}

export async function recordMonitoringLog(entry: {
  level?: "INFO" | "WARN" | "ERROR";
  source: string;
  project?: string;
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO monitoring_logs (level, source, project, message, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        clip(entry.level, 16, "INFO").toUpperCase(),
        clip(entry.source, 64, "ars-factory"),
        clip(entry.project, 64, "ars-factory"),
        entry.message.slice(0, 4000),
        JSON.stringify(entry.metadata ?? {})
      ]
    );
  } catch (err) {
    logger.warn({ err, source: entry.source }, "Failed to insert monitoring_logs");
  }
}

export async function recordRpaTaskAudit(entry: {
  taskId: string;
  robotId: string;
  status: string;
  durationMs?: number | null;
  resultSummary?: string | null;
  payload?: Record<string, unknown>;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO rpa_task_audit_logs (task_id, robot_id, status, duration_ms, result_summary, payload)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        clip(entry.taskId, 64),
        clip(entry.robotId, 64),
        clip(entry.status, 32),
        entry.durationMs !== undefined && entry.durationMs !== null ? Math.max(0, Math.round(entry.durationMs)) : null,
        entry.resultSummary ? entry.resultSummary.slice(0, 2000) : null,
        JSON.stringify(entry.payload ?? {})
      ]
    );
  } catch (err) {
    logger.warn({ err, taskId: entry.taskId }, "Failed to insert rpa_task_audit_logs");
  }
}

export async function insertMetricsArchiveBatch(
  entries: Array<{ metricName: string; resourceName: string; value: number; labels?: Record<string, unknown> }>
): Promise<number> {
  if (!pool || !entries.length) return 0;
  const clean = entries.filter((e) => Number.isFinite(e.value));
  if (!clean.length) return 0;
  try {
    await pool.query(
      `INSERT INTO system_metrics_archive (metric_name, resource_name, value, labels)
       SELECT m, r, v, l::jsonb
       FROM unnest($1::varchar[], $2::varchar[], $3::double precision[], $4::text[]) AS t(m, r, v, l)`,
      [
        clean.map((e) => clip(e.metricName, 64)),
        clean.map((e) => clip(e.resourceName, 64, "host-eveo")),
        clean.map((e) => e.value),
        clean.map((e) => JSON.stringify(e.labels ?? {}))
      ]
    );
    return clean.length;
  } catch (err) {
    logger.warn({ err }, "Failed to archive metrics batch");
    return 0;
  }
}

export async function getPersistenceSummary(): Promise<{
  available: boolean;
  counts: Record<string, number>;
  recentLogs: Array<{ timestamp: string; level: string; source: string; project: string; message: string }>;
}> {
  if (!pool) return { available: false, counts: {}, recentLogs: [] };
  try {
    const tables = [
      "ops_audit_log",
      "guard_policies",
      "memory_guard_policies",
      "cpu_guard_policies",
      "workspace_preferences",
      "monitoring_logs",
      "security_threat_events",
      "active_blacklisted_ips",
      "system_metrics_archive",
      "rpa_task_audit_logs"
    ] as const;
    const countQueries = tables.map((t) => `(SELECT COUNT(*)::int FROM ${t}) AS "${t}"`).join(", ");
    const [countsRes, logsRes] = await Promise.all([
      pool.query<Record<string, number>>(`SELECT ${countQueries}`),
      pool.query<{ timestamp: string; level: string; source: string; project: string; message: string }>(
        `SELECT timestamp, level, source, project, message
         FROM monitoring_logs
         ORDER BY timestamp DESC, id DESC
         LIMIT 25`
      )
    ]);
    return {
      available: true,
      counts: countsRes.rows[0] ?? {},
      recentLogs: logsRes.rows
    };
  } catch (err) {
    logger.warn({ err }, "Failed to compute persistence summary");
    return { available: false, counts: {}, recentLogs: [] };
  }
}

function extractFirstIp(text: string): string {
  const v4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/.exec(text);
  if (v4) return v4[0];
  const v6 = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}\b/i.exec(text);
  if (v6) return v6[0];
  return "127.0.0.1";
}

function classifyCollectorEventType(title: string): string {
  const low = title.toLowerCase();
  if (low.includes("login ssh")) return "ssh_unknown_ip";
  if (low.includes("ssh")) return "ssh_auth";
  if (low.includes("arquivo") || low.includes("fim")) return "fim_change";
  if (low.includes("porta")) return "new_public_port";
  if (low.includes("crowdsec")) return "crowdsec_alert";
  if (low.includes("disco")) return "disk_threshold";
  if (low.includes("fonte") || low.includes("coletor")) return "collector_stale";
  if (low.includes("uid 0")) return "uid0_account";
  return "soc_event";
}

function parseCollectorStateTimestamp(when: string): Date {
  const m = /^(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})$/.exec(when.trim());
  if (!m) return new Date();
  const now = new Date();
  const day = Number(m[1]);
  const month = Number(m[2]);
  const hour = Number(m[3]);
  const min = Number(m[4]);
  let year = now.getUTCFullYear();
  if (month - (now.getUTCMonth() + 1) > 2) year -= 1;
  // Collector timestamps use America/Sao_Paulo (UTC-3)
  const dt = new Date(Date.UTC(year, month - 1, day, hour + 3, min, 0));
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

let lastDiskRunSeen: number | null = null;

export async function runPersistenceCycle(): Promise<void> {
  if (!pool || !(await databaseReady())) return;
  const startedAt = Date.now();
  let archivedMetrics = 0;
  let syncedEvents = 0;
  let syncedPolicies = 0;

  // 1. Archive host & system metrics into TimescaleDB system_metrics_archive
  if (!config.demoMode) {
    try {
      const ov = (await getObservabilityOverview()) as {
        host: {
          cpuPercent: number | null;
          load1: number | null;
          memory: { usedPercent: number | null; availableBytes: number | null };
          swap: { usedPercent: number | null; usedBytes: number | null };
          diskRoot: { usedPercent: number | null; usedBytes: number | null };
        };
        traefik: { rps: number | null; p95Ms: number | null };
        containers: { running: number | null };
        systems: Array<{ slug: string; diskBytes: number | null; memoryBytes: number | null }>;
      };
      const batch: Array<{ metricName: string; resourceName: string; value: number; labels?: Record<string, unknown> }> = [];
      if (ov.host.cpuPercent !== null) batch.push({ metricName: "host.cpu.percent", resourceName: "host-eveo", value: ov.host.cpuPercent });
      if (ov.host.memory.usedPercent !== null) batch.push({ metricName: "host.ram.percent", resourceName: "host-eveo", value: ov.host.memory.usedPercent });
      if (ov.host.memory.availableBytes !== null) batch.push({ metricName: "host.ram.available_bytes", resourceName: "host-eveo", value: ov.host.memory.availableBytes });
      if (ov.host.swap.usedPercent !== null) batch.push({ metricName: "host.swap.percent", resourceName: "host-eveo", value: ov.host.swap.usedPercent });
      if (ov.host.swap.usedBytes !== null) batch.push({ metricName: "host.swap.used_bytes", resourceName: "host-eveo", value: ov.host.swap.usedBytes });
      if (ov.host.diskRoot.usedPercent !== null) batch.push({ metricName: "host.disk_root.percent", resourceName: "host-eveo", value: ov.host.diskRoot.usedPercent });
      if (ov.host.diskRoot.usedBytes !== null) batch.push({ metricName: "host.disk_root.used_bytes", resourceName: "host-eveo", value: ov.host.diskRoot.usedBytes });
      if (ov.host.load1 !== null) batch.push({ metricName: "host.load1", resourceName: "host-eveo", value: ov.host.load1 });
      if (ov.traefik.rps !== null) batch.push({ metricName: "edge.traefik.rps", resourceName: "traefik-edge", value: ov.traefik.rps });
      if (ov.traefik.p95Ms !== null) batch.push({ metricName: "edge.traefik.p95_ms", resourceName: "traefik-edge", value: ov.traefik.p95Ms });
      if (ov.containers.running !== null) batch.push({ metricName: "docker.containers.running", resourceName: "host-eveo", value: ov.containers.running });
      for (const sys of ov.systems) {
        if (sys.diskBytes !== null) {
          batch.push({ metricName: "system.disk_bytes", resourceName: sys.slug, value: sys.diskBytes, labels: { system: sys.slug } });
        }
        if (sys.memoryBytes !== null) {
          batch.push({ metricName: "system.memory_bytes", resourceName: sys.slug, value: sys.memoryBytes, labels: { system: sys.slug } });
        }
      }
      archivedMetrics = await insertMetricsArchiveBatch(batch);
    } catch (err) {
      logger.warn({ err }, "Metrics archival failed inside persistence cycle");
    }
  }

  // 2. Sync live SOC state, blacklist & collector events
  try {
    const secRes = await callOpsAgent<{
      crowdsec?: {
        decisions?: Array<{ value?: string; duration?: string; scenario?: string; origin?: string }>;
        alerts?: Array<{ id?: number | string; sourceIp?: string; country?: string; scenario?: string; createdAt?: string }>;
      };
      fail2ban?: { bannedIps?: string[] };
      collectorState?: string;
    }>("/v1/security/status", { timeoutMs: 12000 });

    if (secRes.available && secRes.data) {
      const existingRes = await pool.query<{ sig: string }>(
        `SELECT DISTINCT details->>'signature' AS sig
         FROM security_threat_events
         WHERE timestamp >= NOW() - INTERVAL '30 days'
           AND details ? 'signature'`
      );
      const seenSigs = new Set(existingRes.rows.map((r) => r.sig).filter(Boolean));

      const rawState = String(secRes.data.collectorState || "");
      for (const line of rawState.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
        if (/^manutencao:/i.test(line)) continue;
        const m = /^(\d{2}\/\d{2}\s+\d{2}:\d{2})\s+(\S+)\s+([^|]+?)(?:\s+\|\s+(.*))?$/.exec(line);
        const sig = `collector:${line}`;
        if (seenSigs.has(sig)) continue;
        seenSigs.add(sig);

        const sevRaw = (m?.[2] || "HIGH").toLowerCase();
        const sev = sevRaw.includes("crit") ? "CRITICAL" : sevRaw.includes("avis") ? "MEDIUM" : "HIGH";
        const title = m?.[3] || line;
        const detail = m?.[4] || "";
        const sourceIp = extractFirstIp(`${title} ${detail}`);
        await recordSecurityThreatEvent({
          occurredAt: m ? parseCollectorStateTimestamp(m[1]) : new Date(),
          eventType: classifyCollectorEventType(title),
          sourceIp,
          targetService: "host-eveo",
          severity: sev,
          actionTaken: "LOGGED",
          details: { signature: sig, title, detail, when: m?.[1] ?? null }
        });
        await recordMonitoringLog({
          level: sev === "CRITICAL" ? "ERROR" : "WARN",
          source: "coletor-seguranca",
          project: "host-eveo",
          message: `[${sev}] ${title}${detail ? ` — ${detail}` : ""}`,
          metadata: { sourceIp, eventType: classifyCollectorEventType(title) }
        });
        syncedEvents += 1;
      }

      for (const al of secRes.data.crowdsec?.alerts ?? []) {
        const sig = `crowdsec:${al.id ?? `${al.sourceIp}:${al.scenario}:${al.createdAt}`}`;
        if (seenSigs.has(sig)) continue;
        seenSigs.add(sig);
        const sourceIp = al.sourceIp || "0.0.0.0";
        await recordSecurityThreatEvent({
          occurredAt: al.createdAt ? new Date(al.createdAt) : new Date(),
          eventType: "crowdsec_alert",
          sourceIp,
          targetService: "crowdsec",
          severity: "HIGH",
          actionTaken: "ALERT",
          details: { signature: sig, scenario: al.scenario, country: al.country }
        });
        syncedEvents += 1;
      }

      const activeAutoIps = new Set<string>();
      for (const dec of secRes.data.crowdsec?.decisions ?? []) {
        const ip = String(dec.value || "").trim();
        if (!ip) continue;
        activeAutoIps.add(ip);
        await syncBlacklistBan({
          ip,
          reason: dec.scenario || dec.origin || "crowdsec",
          severity: "CRITICAL",
          expiresAt: parseDurationToExpiresAt(dec.duration),
          notes: "auto-sync:crowdsec"
        });
      }
      for (const ip of secRes.data.fail2ban?.bannedIps ?? []) {
        const cleanIp = String(ip).trim();
        if (!cleanIp) continue;
        activeAutoIps.add(cleanIp);
        await syncBlacklistBan({
          ip: cleanIp,
          reason: "fail2ban:sshd",
          severity: "HIGH",
          notes: "auto-sync:fail2ban"
        });
      }

      const existingAuto = await pool.query<{ ipAddress: string }>(
        `SELECT ip_address AS "ipAddress" FROM active_blacklisted_ips
         WHERE is_active = TRUE AND notes LIKE 'auto-sync:%'`
      );
      for (const row of existingAuto.rows) {
        if (!activeAutoIps.has(row.ipAddress)) {
          await syncBlacklistUnban(row.ipAddress, "auto-sync-expired");
        }
      }
    }
  } catch (err) {
    logger.warn({ err }, "SOC persistence sync failed inside cycle");
  }

  // 3. Sync Disk Guard & Memory Guard policies
  try {
    const dgRes = await callOpsAgent<{
      config?: Record<string, unknown> & {
        lastStatus?: string;
        lastMessage?: string;
        lastFreedBytes?: number;
        lastRunAt?: number;
      };
    }>("/v1/ops/disk-guard", { timeoutMs: 20000 });
    if (dgRes.available && dgRes.data?.config) {
      const cfg = dgRes.data.config;
      await upsertGuardPolicy("disk_guard", cfg, {
        lastStatus: cfg.lastStatus,
        lastMessage: cfg.lastMessage,
        lastFreedBytes: cfg.lastFreedBytes,
        lastRunAt: cfg.lastRunAt
      });
      if (typeof cfg.lastRunAt === "number" && cfg.lastRunAt > 0 && cfg.lastRunAt !== lastDiskRunSeen) {
        if (lastDiskRunSeen !== null && cfg.lastMessage) {
          await recordMonitoringLog({
            level: "INFO",
            source: "ars-disk-guard",
            project: "host-eveo",
            message: cfg.lastMessage,
            metadata: { status: cfg.lastStatus, freedBytes: cfg.lastFreedBytes ?? 0 }
          });
        }
        lastDiskRunSeen = cfg.lastRunAt;
      }
      syncedPolicies += 1;
    }

    const mgRes = await callOpsAgent<{
      containers?: Array<{
        name: string;
        composeProject?: string;
        composeService?: string;
        systemSlug?: string;
        coolifyKind?: string | null;
        coolifyUuid?: string | null;
        memoryLimitBytes?: number;
        reservationBytes?: number;
        swapLimitBytes?: number;
        transient?: boolean;
      }>;
    }>("/v1/ops/memory-guard", { timeoutMs: 20000 });
    if (mgRes.available && Array.isArray(mgRes.data?.containers)) {
      const existing = await pool.query<{ name: string }>(`SELECT container_name AS name FROM memory_guard_policies`);
      const known = new Set(existing.rows.map((r) => r.name));
      for (const c of mgRes.data.containers) {
        if (c.transient || !c.memoryLimitBytes || c.memoryLimitBytes <= 0 || known.has(c.name)) continue;
        await upsertMemoryPolicy({
          containerName: c.name,
          composeProject: c.composeProject,
          composeService: c.composeService,
          systemSlug: c.systemSlug,
          coolifyKind: c.coolifyKind,
          coolifyUuid: c.coolifyUuid,
          memoryMb: Math.round(c.memoryLimitBytes / 1048576),
          reservationMb: Math.round((c.reservationBytes ?? 0) / 1048576),
          swapTotalMb: Math.round((c.swapLimitBytes ?? c.memoryLimitBytes) / 1048576),
          source: "seed"
        });
        syncedPolicies += 1;
      }
    }
  } catch (err) {
    logger.warn({ err }, "Policy sync failed inside persistence cycle");
  }

  // 3b. Archive Coolify logins, activity_log, deploys, SSH/IDE logins & sudo commands
  try {
    const radarRes = await callOpsAgent<Parameters<typeof persistActivityRadarSnapshot>[0]>("/v1/ops/activity-radar", { timeoutMs: 20000 });
    if (radarRes.available && radarRes.data) {
      await persistActivityRadarSnapshot(radarRes.data);
    }
  } catch (err) {
    logger.warn({ err }, "Activity radar sync failed inside persistence cycle");
  }

  // 4. Record background orchestrator heartbeat into rpa_task_audit_logs
  await recordRpaTaskAudit({
    taskId: `persist-${randomUUID().slice(0, 8)}`,
    robotId: "ars-persistence-collector",
    status: "completed",
    durationMs: Date.now() - startedAt,
    resultSummary: `Archived ${archivedMetrics} metrics, ${syncedEvents} SOC events, ${syncedPolicies} policies`,
    payload: { archivedMetrics, syncedEvents, syncedPolicies }
  });
}

export async function startPersistenceCollector(signal: AbortSignal): Promise<void> {
  if (!pool) return;
  await delay(12_000, undefined, { signal }).catch(() => {});
  while (!signal.aborted) {
    try {
      const lease = await tryAcquireLeaderLease("persistence-collector", 330_000);
      if (lease.acquired) {
        await runPersistenceCycle();
      }
    } catch (err) {
      logger.warn({ err }, "Persistence collector cycle error");
    }
    await delay(300_000, undefined, { signal }).catch(() => {});
  }
}

export interface TeamTaskRow {
  id: number;
  title: string;
  description: string;
  systemSlug: string;
  taskType: string;
  priority: string;
  status: string;
  assignee: string;
  slaHours: number;
  dueAt: string;
  blockedReason: string;
  sourceRef: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export async function listTeamTasks(systemSlug?: string): Promise<TeamTaskRow[]> {
  if (!pool) return [];
  try {
    const params: unknown[] = [];
    const where = systemSlug ? (params.push(systemSlug), "WHERE system_slug = $1") : "";
    const res = await pool.query<TeamTaskRow>(
      `SELECT id, title, description, system_slug AS "systemSlug", task_type AS "taskType",
              priority, status, assignee, sla_hours AS "slaHours",
              due_at::text AS "dueAt", blocked_reason AS "blockedReason",
              source_ref AS "sourceRef", created_at::text AS "createdAt",
              updated_at::text AS "updatedAt", completed_at::text AS "completedAt"
       FROM team_tasks ${where}
       ORDER BY CASE status WHEN 'blocked' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'qa' THEN 3 WHEN 'ready' THEN 4 WHEN 'triage' THEN 5 ELSE 6 END,
                priority ASC, due_at ASC, id DESC
       LIMIT 300`,
      params
    );
    return res.rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list team_tasks");
    return [];
  }
}

export async function createTeamTask(entry: {
  title: string;
  description?: string;
  systemSlug?: string;
  taskType?: string;
  priority?: string;
  status?: string;
  assignee?: string;
  slaHours?: number;
  blockedReason?: string;
  sourceRef?: string;
}): Promise<TeamTaskRow | null> {
  if (!pool) return null;
  const slaHours = Math.min(Math.max(Math.round(entry.slaHours ?? 24), 1), 720);
  const status = entry.status || "triage";
  const res = await pool.query<TeamTaskRow>(
    `INSERT INTO team_tasks
     (title, description, system_slug, task_type, priority, status, assignee, sla_hours, due_at, blocked_reason, source_ref, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW() + ($8 || ' hours')::interval, $9, $10, CASE WHEN $6 = 'done' THEN NOW() ELSE NULL END)
     RETURNING id, title, description, system_slug AS "systemSlug", task_type AS "taskType",
               priority, status, assignee, sla_hours AS "slaHours",
               due_at::text AS "dueAt", blocked_reason AS "blockedReason",
               source_ref AS "sourceRef", created_at::text AS "createdAt",
               updated_at::text AS "updatedAt", completed_at::text AS "completedAt"`,
    [
      clip(entry.title, 180),
      clip(entry.description, 2000, ""),
      clip(entry.systemSlug, 64, "coolify-core"),
      clip(entry.taskType, 24, "dev"),
      clip(entry.priority, 8, "P2"),
      clip(status, 24, "triage"),
      clip(entry.assignee, 80, "Não atribuído"),
      slaHours,
      clip(entry.blockedReason, 400, ""),
      clip(entry.sourceRef, 200, "")
    ]
  );
  return res.rows[0] ?? null;
}

export async function updateTeamTask(
  id: number,
  patch: {
    title?: string;
    description?: string;
    systemSlug?: string;
    taskType?: string;
    priority?: string;
    status?: string;
    assignee?: string;
    blockedReason?: string;
  }
): Promise<TeamTaskRow | null> {
  if (!pool) return null;
  const res = await pool.query<TeamTaskRow>(
    `UPDATE team_tasks SET
       title = COALESCE($2, title),
       description = COALESCE($3, description),
       system_slug = COALESCE($4, system_slug),
       task_type = COALESCE($5, task_type),
       priority = COALESCE($6, priority),
       status = COALESCE($7, status),
       assignee = COALESCE($8, assignee),
       blocked_reason = COALESCE($9, blocked_reason),
       completed_at = CASE WHEN $7 = 'done' AND completed_at IS NULL THEN NOW()
                           WHEN $7 IS NOT NULL AND $7 <> 'done' THEN NULL
                           ELSE completed_at END,
       updated_at = NOW()
     WHERE id = $1
     RETURNING id, title, description, system_slug AS "systemSlug", task_type AS "taskType",
               priority, status, assignee, sla_hours AS "slaHours",
               due_at::text AS "dueAt", blocked_reason AS "blockedReason",
               source_ref AS "sourceRef", created_at::text AS "createdAt",
               updated_at::text AS "updatedAt", completed_at::text AS "completedAt"`,
    [
      id,
      patch.title !== undefined ? clip(patch.title, 180) : null,
      patch.description !== undefined ? clip(patch.description, 2000, "") : null,
      patch.systemSlug !== undefined ? clip(patch.systemSlug, 64, "coolify-core") : null,
      patch.taskType !== undefined ? clip(patch.taskType, 24, "dev") : null,
      patch.priority !== undefined ? clip(patch.priority, 8, "P2") : null,
      patch.status !== undefined ? clip(patch.status, 24, "triage") : null,
      patch.assignee !== undefined ? clip(patch.assignee, 80, "Não atribuído") : null,
      patch.blockedReason !== undefined ? clip(patch.blockedReason, 400, "") : null
    ]
  );
  return res.rows[0] ?? null;
}

export async function deleteTeamTask(id: number): Promise<boolean> {
  if (!pool) return false;
  const res = await pool.query(`DELETE FROM team_tasks WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

export interface UserActivityEventRow {
  id: number;
  eventUid: string;
  source: string;
  actor: string;
  originIp: string;
  channel: string;
  target: string;
  action: string;
  summary: string;
  occurredAt: string;
}

export async function persistActivityRadarSnapshot(radar: {
  coolifySessions?: Array<{ id: string; ip?: string; user_agent?: string; last_activity?: string; user_name?: string }>;
  coolifyActivity?: Array<{ id: number; description?: string; subject_type?: string; subject_id?: string; actor?: string; created_at?: string }>;
  coolifyDeploys?: Array<{ id: number; application_name?: string; status?: string; commit?: string; is_api?: boolean; is_webhook?: boolean; created_at?: string }>;
  sshLogins?: Array<{ ts?: string; ip?: string; origin?: string; detail?: string }>;
  sudoCommands?: Array<{ ts?: string; detail?: string }>;
}): Promise<number> {
  if (!pool || !radar) return 0;
  const rows: Array<[string, string, string, string, string, string, string, string, string]> = [];

  for (const s of radar.coolifySessions || []) {
    if (!s.id || !s.last_activity) continue;
    rows.push([
      `csess:${s.id}:${s.last_activity}`,
      "coolify_session",
      clip(s.user_name, 80, "Coolify User"),
      clip(s.ip, 64, ""),
      "Coolify Web",
      "coolify.arsdatascience.com",
      "session_active",
      clip(s.user_agent, 200, "Browser"),
      s.last_activity
    ]);
  }
  for (const a of radar.coolifyActivity || []) {
    if (!a.id) continue;
    const subj = `${String(a.subject_type || "").split("\\").pop()} #${a.subject_id || ""}`.trim();
    rows.push([
      `cact:${a.id}`,
      "coolify_activity",
      clip(a.actor, 80, "system/agent"),
      "",
      "Coolify DB",
      clip(subj, 120, "resource"),
      clip(a.description, 80, "updated"),
      clip(`${a.description || ""} ${subj}`, 240, ""),
      a.created_at || new Date().toISOString()
    ]);
  }
  for (const d of radar.coolifyDeploys || []) {
    if (!d.id) continue;
    const chan = d.is_api ? "Coolify API/Agente" : d.is_webhook ? "Git Webhook" : "Coolify UI";
    rows.push([
      `cdep:${d.id}:${d.status || ""}`,
      "coolify_deploy",
      chan,
      "",
      chan,
      clip(d.application_name, 120, "app"),
      clip(d.status, 40, "queued"),
      clip(`Deploy ${d.application_name || ""} (${d.commit || "—"}) -> ${d.status || ""}`, 240, ""),
      d.created_at || new Date().toISOString()
    ]);
  }
  for (const l of radar.sshLogins || []) {
    if (!l.ts) continue;
    rows.push([
      `ssh:${l.ts}:${l.ip || ""}`,
      "ssh_login",
      "securityroot",
      clip(l.ip, 64, ""),
      clip(l.origin, 64, "SSH"),
      "eveo-host:2247",
      "Accepted publickey",
      clip(l.detail, 240, ""),
      l.ts
    ]);
  }
  for (const sc of radar.sudoCommands || []) {
    if (!sc.ts) continue;
    rows.push([
      `sudo:${sc.ts}:${clip(sc.detail, 60, "")}`,
      "sudo_cmd",
      "securityroot",
      "",
      "Terminal/Agente Sudo",
      "eveo-host",
      "sudo",
      clip(sc.detail, 240, ""),
      sc.ts
    ]);
  }

  let inserted = 0;
  for (const r of rows) {
    try {
      const res = await pool.query(
        `INSERT INTO user_activity_events
         (event_uid, source, actor, origin_ip, channel, target, action, summary, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
         ON CONFLICT (event_uid) DO NOTHING`,
        r
      );
      inserted += res.rowCount ?? 0;
    } catch {
      // ignore single malformed timestamp
    }
  }
  return inserted;
}

export async function listUserActivityEvents(limit = 100): Promise<UserActivityEventRow[]> {
  if (!pool) return [];
  try {
    const res = await pool.query<UserActivityEventRow>(
      `SELECT id, event_uid AS "eventUid", source, actor, origin_ip AS "originIp",
              channel, target, action, summary, occurred_at::text AS "occurredAt"
       FROM user_activity_events
       ORDER BY occurred_at DESC, id DESC
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 300)]
    );
    return res.rows;
  } catch (err) {
    logger.warn({ err }, "Failed to list user_activity_events");
    return [];
  }
}

export async function persistCveScanFindings(findings: Array<{
  systemSlug: string;
  containerName: string;
  ecosystem: string;
  packageName: string;
  installedVersion: string;
  fixedVersion: string;
  cveId: string;
  osvId: string;
  severity: string;
  cvssScore: number;
  summary: string;
  referenceUrl: string;
}>): Promise<number> {
  if (!pool || !Array.isArray(findings) || !findings.length) return 0;
  let saved = 0;
  for (const f of findings.slice(0, 400)) {
    try {
      await pool.query(
        `INSERT INTO cve_findings
         (tenant_id, system_slug, container_name, ecosystem, package_name, installed_version, fixed_version,
          cve_id, osv_id, severity, cvss_score, summary, reference_url, status, last_seen_at)
         VALUES (app_active_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open', NOW())
         ON CONFLICT (tenant_id, system_slug, container_name, package_name, osv_id) DO UPDATE SET
           installed_version = EXCLUDED.installed_version,
           fixed_version = EXCLUDED.fixed_version,
           cve_id = EXCLUDED.cve_id,
           severity = EXCLUDED.severity,
           cvss_score = EXCLUDED.cvss_score,
           summary = EXCLUDED.summary,
           status = 'open',
           last_seen_at = NOW()`,
        [
          normalizeCanonicalSystemSlug(f.systemSlug),
          clip(f.containerName, 128, "unknown"),
          clip(f.ecosystem, 32, "unknown"),
          clip(f.packageName, 160, "pkg"),
          clip(f.installedVersion, 96, "0"),
          clip(f.fixedVersion, 96, "—"),
          clip(f.cveId, 64, f.osvId),
          clip(f.osvId, 64, "unknown"),
          clip(f.severity, 16, "MEDIUM"),
          Number(f.cvssScore || 0),
          clip(f.summary, 400, ""),
          clip(f.referenceUrl, 300, "")
        ]
      );
      saved += 1;
    } catch {
      // ignore single row failure
    }
  }
  return saved;
}
