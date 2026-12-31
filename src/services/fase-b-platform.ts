import { pool } from "../db/index.js";
import { getObservabilityOverview, normalizeCanonicalSystemSlug } from "./observability.js";
import { callOpsAgent } from "./ops.js";
import { listIncidents, listServiceSlos } from "./p0-governance.js";
import { scrubText } from "./privacy-scrubber.js";

export interface SelfHealingPolicyRecord {
  id: number;
  slug: string;
  title: string;
  triggerCondition: string;
  actionType: string;
  autonomousEnabled: boolean;
  cooldownMinutes: number;
  lastExecutedAt: string | null;
}

export interface SelfHealingExecRecord {
  id: number;
  targetName: string;
  mode: string;
  outcome: string;
  detail: string;
  executedAt: string;
}

export interface RumSystemSummary {
  systemSlug: string;
  samples: number;
  avgLcpMs: number;
  avgInpMs: number;
  avgCls: number;
  jsErrors: number;
}

export async function getFaseBOverview() {
  if (!pool) {
    return {
      available: false,
      policies: [],
      executions: [],
      rumSummary: [],
      queues: []
    };
  }
  const [polRes, execRes, rumRes, overviewRaw] = await Promise.all([
    pool.query(`SELECT * FROM self_healing_policies ORDER BY id ASC`),
    pool.query(`SELECT * FROM self_healing_executions ORDER BY executed_at DESC LIMIT 30`),
    pool.query(`
      SELECT system_slug,
             COUNT(*) AS samples,
             ROUND(AVG(COALESCE(lcp_ms, 0)))::INTEGER AS avg_lcp,
             ROUND(AVG(COALESCE(inp_ms, 0)))::INTEGER AS avg_inp,
             ROUND(AVG(COALESCE(cls_score, 0))::numeric, 4) AS avg_cls,
             SUM(js_errors)::INTEGER AS js_errors
      FROM rum_telemetry_events
      WHERE recorded_at >= NOW() - INTERVAL '7 days'
      GROUP BY system_slug
      ORDER BY samples DESC
    `),
    getObservabilityOverview()
  ]);

  const overview = overviewRaw as {
    containers?: { topMemory?: Array<Record<string, unknown>> };
  };
  const queueRegex = /(redis|celery|arq|emqx|mqtt|rabbitmq|worker|scheduler|agendador)/i;
  const queues = (overview.containers?.topMemory || [])
    .filter((c) => queueRegex.test(String(c.name || "")))
    .slice(0, 30)
    .map((c) => ({
      name: String(c.name || ""),
      system: String(c.project || c.systemSlug || "—"),
      cpuPercent: Number(c.cpuPercent ?? 0),
      memoryMb: Math.round(Number(c.memoryBytes ?? 0) / 1048576),
      status: String(c.state || "running")
    }));

  return {
    available: true,
    policies: polRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      slug: String(r.slug),
      title: String(r.title),
      triggerCondition: String(r.trigger_condition),
      actionType: String(r.action_type),
      autonomousEnabled: Boolean(r.autonomous_enabled),
      cooldownMinutes: Number(r.cooldown_minutes),
      lastExecutedAt: r.last_executed_at ? new Date(String(r.last_executed_at)).toISOString() : null
    })),
    executions: execRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      targetName: String(r.target_name),
      mode: String(r.mode),
      outcome: String(r.outcome),
      detail: String(r.detail || ""),
      executedAt: new Date(String(r.executed_at)).toISOString()
    })),
    rumSummary: rumRes.rows.map((r: Record<string, unknown>) => ({
      systemSlug: String(r.system_slug),
      samples: Number(r.samples || 0),
      avgLcpMs: Number(r.avg_lcp || 0),
      avgInpMs: Number(r.avg_inp || 0),
      avgCls: Number(r.avg_cls || 0),
      jsErrors: Number(r.js_errors || 0)
    })),
    queues
  };
}

export async function setSelfHealingPolicyEnabled(id: number, enabled: boolean): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(`UPDATE self_healing_policies SET autonomous_enabled = $2 WHERE id = $1`, [id, enabled]);
  return (r.rowCount || 0) > 0;
}

export async function runSelfHealingCycle(dryRun = true): Promise<{ evaluated: number; actions: number }> {
  if (!pool) return { evaluated: 0, actions: 0 };
  const [polRes, opsLive] = await Promise.all([
    pool.query(`SELECT * FROM self_healing_policies ORDER BY id ASC`),
    callOpsAgent<{ anomalies?: Array<{ name: string; status: string }>; memory?: { available?: number; total?: number } }>("/v1/ops/live", { timeoutMs: 8000 })
  ]);

  const anomalies = opsLive.available ? (opsLive.data?.anomalies || []) : [];
  const statefulRe = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer)/i;
  let actions = 0;

  for (const pol of polRes.rows) {
    if (pol.trigger_condition === "container_unhealthy") {
      for (const anom of anomalies.slice(0, 3)) {
        const isStateful = statefulRe.test(anom.name);
        const mode = dryRun ? "dry_run" : pol.autonomous_enabled ? "autonomous" : "dry_run";
        const outcome = isStateful ? "blocked_safety" : "executed";
        const detail = isStateful
          ? `Container stateful (${anom.name}) protegido contra restart automático.`
          : mode === "dry_run"
          ? `Simulação: reinício gracioso planejado para ${anom.name} (${anom.status}).`
          : `Reinício gracioso acionado para ${anom.name}.`;

        if (mode === "autonomous" && !isStateful) {
          await callOpsAgent("/v1/ops/actions", {
            method: "POST",
            body: { action: "container_restart", container: anom.name },
            timeoutMs: 12000
          });
        }
        await pool.query(
          `INSERT INTO self_healing_executions (policy_id, target_name, mode, outcome, detail) VALUES ($1, $2, $3, $4, $5)`,
          [pol.id, anom.name, mode, outcome, detail]
        );
        actions++;
      }
    }
  }

  return { evaluated: polRes.rowCount || 0, actions };
}

export async function recordRumBeacon(input: {
  systemSlug: string;
  routePath: string;
  lcpMs?: number | null;
  inpMs?: number | null;
  clsScore?: number | null;
  jsErrors?: number;
  userAgent?: string;
}): Promise<void> {
  if (!pool) return;
  await pool.query(
    `INSERT INTO rum_telemetry_events (system_slug, route_path, lcp_ms, inp_ms, cls_score, js_errors, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      normalizeCanonicalSystemSlug(input.systemSlug),
      scrubText(input.routePath).slice(0, 160),
      input.lcpMs ?? null,
      input.inpMs ?? null,
      input.clsScore ?? null,
      Math.max(0, Number(input.jsErrors || 0)),
      scrubText(input.userAgent || "").slice(0, 160)
    ]
  );
}

export async function getPublicStatusPageData() {
  const [slos, incidents] = await Promise.all([listServiceSlos(), listIncidents(20)]);
  const openIncs = incidents.items.filter((i) => i.status !== "resolved");
  return {
    generatedAt: new Date().toISOString(),
    overallStatus: openIncs.some((i) => i.severity === "sev1") ? "major_outage" : openIncs.length ? "degraded" : "operational",
    systems: slos.items.map((s) => ({
      slug: s.systemSlug,
      name: s.name,
      sliPercent: s.latestEval?.sliCurrentPercent ?? 100,
      status: s.latestEval?.status ?? "healthy"
    })),
    activeIncidents: openIncs.map((i) => ({
      key: i.incidentKey,
      system: i.systemSlug,
      severity: i.severity,
      status: i.status,
      title: i.title,
      openedAt: i.openedAt
    }))
  };
}
