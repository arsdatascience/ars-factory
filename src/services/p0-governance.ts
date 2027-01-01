import { applyTenantScopeOnClient, FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { getObservabilityOverview, normalizeCanonicalSystemSlug } from "./observability.js";
import { dispatchOmnichannelAlert } from "./omnichannel-finops.js";

export type SloSliType = "availability" | "latency_p95" | "error_rate";
export type SloStatus = "healthy" | "warning" | "burning_fast" | "exhausted";
export type IncidentSeverity = "sev1" | "sev2" | "sev3" | "sev4";
export type IncidentStatus = "open" | "acknowledged" | "mitigated" | "resolved";
export type IncidentSource = "manual" | "slo_burn" | "ebpf_falco" | "prometheus" | "blackbox" | "oom";

export interface ServiceSloRecord {
  id: number;
  systemSlug: string;
  name: string;
  sliType: SloSliType;
  targetPercent: number;
  latencyThresholdMs: number | null;
  windowDays: number;
  burnRateFastThreshold: number;
  burnRateSlowThreshold: number;
  enabled: boolean;
  latestEval: {
    evaluatedAt: string;
    sliCurrentPercent: number;
    errorBudgetRemainingPercent: number;
    burnRate1h: number;
    burnRate6h: number;
    status: SloStatus;
    sampleCount: number;
  } | null;
}

export interface IncidentRecord {
  id: number;
  incidentKey: string;
  title: string;
  description: string;
  systemSlug: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: IncidentSource;
  sloId: number | null;
  runbookId: number | null;
  runbookTitle: string | null;
  commanderUserId: number | null;
  commanderName: string | null;
  openedAt: string;
  acknowledgedAt: string | null;
  mitigatedAt: string | null;
  resolvedAt: string | null;
  mttaSeconds: number | null;
  mttrSeconds: number | null;
  postmortemSummary: string;
}

export interface IncidentEventRecord {
  id: number;
  incidentId: number;
  eventType: string;
  actorName: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface OnCallScheduleRecord {
  id: number;
  teamScope: string;
  primaryUserId: number;
  primaryName: string;
  primaryEmail: string;
  secondaryUserId: number | null;
  secondaryName: string | null;
  escalationMinutes: number;
  active: boolean;
  updatedAt: string;
}

export interface RunbookRecord {
  id: number;
  slug: string;
  title: string;
  category: string;
  opsAction: string | null;
  stepsMarkdown: string;
}

export interface EbpfRuntimeEventRecord {
  id?: number;
  eventHash: string;
  ruleName: string;
  priority: string;
  mitreTactic: string;
  mitreTechnique: string;
  systemSlug: string;
  containerName: string;
  processName: string;
  userName: string;
  output: string;
  occurredAt: string;
  acknowledged: boolean;
}

const VALID_INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  open: ["acknowledged", "mitigated", "resolved"],
  acknowledged: ["mitigated", "resolved"],
  mitigated: ["resolved", "acknowledged"],
  resolved: ["open"]
};

export function assertValidIncidentTransition(current: IncidentStatus, next: IncidentStatus): void {
  const allowed = VALID_INCIDENT_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new Error(`Invalid incident state transition: ${current} -> ${next}`);
  }
}

export async function listServiceSlos(tenantId = FOUNDER_TENANT_ID): Promise<{ available: boolean; items: ServiceSloRecord[] }> {
  if (!pool) return { available: false, items: [] };
  const res = await pool.query(`
    SELECT s.id, s.system_slug, s.name, s.sli_type, s.target_percent, s.latency_threshold_ms,
           s.window_days, s.burn_rate_fast_threshold, s.burn_rate_slow_threshold, s.enabled,
           e.evaluated_at, e.sli_current_percent, e.error_budget_remaining_percent,
           e.burn_rate_1h, e.burn_rate_6h, e.status AS eval_status, e.sample_count
    FROM service_slos s
    LEFT JOIN LATERAL (
      SELECT evaluated_at, sli_current_percent, error_budget_remaining_percent,
             burn_rate_1h, burn_rate_6h, status, sample_count
      FROM slo_evaluations
      WHERE slo_id = s.id
      ORDER BY evaluated_at DESC
      LIMIT 1
    ) e ON TRUE
    WHERE s.tenant_id = $1::uuid
    ORDER BY s.system_slug ASC, s.id ASC
  `, [tenantId]);
  return {
    available: true,
    items: res.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      systemSlug: String(r.system_slug),
      name: String(r.name),
      sliType: r.sli_type as SloSliType,
      targetPercent: Number(r.target_percent),
      latencyThresholdMs: r.latency_threshold_ms !== null ? Number(r.latency_threshold_ms) : null,
      windowDays: Number(r.window_days),
      burnRateFastThreshold: Number(r.burn_rate_fast_threshold),
      burnRateSlowThreshold: Number(r.burn_rate_slow_threshold),
      enabled: Boolean(r.enabled),
      latestEval: r.evaluated_at
        ? {
            evaluatedAt: new Date(String(r.evaluated_at)).toISOString(),
            sliCurrentPercent: Number(r.sli_current_percent),
            errorBudgetRemainingPercent: Number(r.error_budget_remaining_percent),
            burnRate1h: Number(r.burn_rate_1h),
            burnRate6h: Number(r.burn_rate_6h),
            status: r.eval_status as SloStatus,
            sampleCount: Number(r.sample_count)
          }
        : null
    }))
  };
}

export async function createServiceSlo(input: {
  systemSlug: string;
  name: string;
  sliType: SloSliType;
  targetPercent: number;
  latencyThresholdMs?: number | null;
  windowDays: number;
  burnRateFastThreshold?: number;
  burnRateSlowThreshold?: number;
  createdBy?: number | null;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  const res = await pool.query(
    `INSERT INTO service_slos
      (system_slug, name, sli_type, target_percent, latency_threshold_ms, window_days, burn_rate_fast_threshold, burn_rate_slow_threshold, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      input.systemSlug,
      input.name,
      input.sliType,
      input.targetPercent,
      input.latencyThresholdMs ?? null,
      input.windowDays,
      input.burnRateFastThreshold ?? 14.4,
      input.burnRateSlowThreshold ?? 6.0,
      input.createdBy ?? null
    ]
  );
  return Number(res.rows[0].id);
}

export async function evaluateAndPersistSlos(): Promise<{ evaluated: number; skippedNoData: number; burningFast: number; autoOpenedIncidents: number }> {
  if (!pool) throw new Error("Database unavailable");

  const overview = (await getObservabilityOverview()) as {
    platforms?: { probes?: Array<{ system?: string | null; up: boolean; latencyMs: number | null }> };
  };
  const slosRes = await pool.query(
    `SELECT id, system_slug, name, sli_type, target_percent, latency_threshold_ms, window_days,
            burn_rate_fast_threshold, burn_rate_slow_threshold
     FROM service_slos WHERE enabled = TRUE`
  );

  let evaluated = 0;
  let skippedNoData = 0;
  let burningFast = 0;
  let autoOpenedIncidents = 0;
  const probes = overview.platforms?.probes || [];
  const todayKey = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  for (const row of slosRes.rows) {
    const sloId = Number(row.id);
    const slug = String(row.system_slug);
    const target = Number(row.target_percent);
    const fastThresh = Number(row.burn_rate_fast_threshold);
    const slowThresh = Number(row.burn_rate_slow_threshold);
    const sysProbes = probes.filter((p) => p.system === slug);

    // SLI comes only from real Blackbox probes of the system. No probes (or an unsupported SLI type)
    // means there is no data: skip instead of inventing a value.
    let sliCurrent: number | null = null;
    const sampleCount = sysProbes.length;
    if (sysProbes.length > 0) {
      if (row.sli_type === "availability") {
        sliCurrent = (sysProbes.filter((p) => p.up).length / sysProbes.length) * 100;
      } else if (row.sli_type === "latency_p95") {
        const threshMs = row.latency_threshold_ms ? Number(row.latency_threshold_ms) : 1000;
        sliCurrent = (sysProbes.filter((p) => p.up && p.latencyMs !== null && p.latencyMs <= threshMs).length / sysProbes.length) * 100;
      }
    }
    if (sliCurrent === null) {
      skippedNoData++;
      continue;
    }
    const sli: number = sliCurrent;

    // Burn rates and remaining budget come from the stored evaluation history plus the current sample.
    const hist = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE evaluated_at > NOW() - INTERVAL '1 hour') AS n1,
         COALESCE(AVG(sli_current_percent) FILTER (WHERE evaluated_at > NOW() - INTERVAL '1 hour'), 0) AS a1,
         COUNT(*) FILTER (WHERE evaluated_at > NOW() - INTERVAL '6 hours') AS n6,
         COALESCE(AVG(sli_current_percent) FILTER (WHERE evaluated_at > NOW() - INTERVAL '6 hours'), 0) AS a6,
         COUNT(*) AS nw,
         COALESCE(AVG(sli_current_percent), 0) AS aw
       FROM slo_evaluations
       WHERE slo_id = $1 AND evaluated_at > NOW() - make_interval(days => $2::int)`,
      [sloId, Number(row.window_days)]
    );
    const h = hist.rows[0] || {};
    const avgWith = (n: unknown, a: unknown) => (Number(a) * Number(n) + sli) / (Number(n) + 1);
    const errorBudgetAllowed = Math.max(0.001, 100 - target);
    const burnRate1h = Number(((100 - avgWith(h.n1, h.a1)) / errorBudgetAllowed).toFixed(3));
    const burnRate6h = Number(((100 - avgWith(h.n6, h.a6)) / errorBudgetAllowed).toFixed(3));
    const windowError = 100 - avgWith(h.nw, h.aw);
    const budgetRemaining = Number(Math.max(-100, ((errorBudgetAllowed - windowError) / errorBudgetAllowed) * 100).toFixed(4));

    let status: SloStatus = "healthy";
    if (budgetRemaining <= 0) status = "exhausted";
    else if (burnRate1h >= fastThresh && burnRate6h >= slowThresh) status = "burning_fast";
    else if (burnRate1h >= slowThresh || budgetRemaining < 50) status = "warning";

    await pool.query(
      `INSERT INTO slo_evaluations
        (slo_id, sli_current_percent, error_budget_remaining_percent, burn_rate_1h, burn_rate_6h, status, sample_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [sloId, Number(sli.toFixed(4)), budgetRemaining, burnRate1h, burnRate6h, status, sampleCount]
    );
    evaluated++;

    // Google SRE Multi-Window Burn Alerting: only auto-open a new incident when budget is actively burning now
    // (never page at 100.00% availability / 0x burn rate solely due to already-exhausted historical window budget).
    const isActivelyBurning =
      status === "burning_fast" || (status === "exhausted" && (sli < target || burnRate1h >= 1.0));
    if (isActivelyBurning) {
      burningFast++;
      const dedupKey = `SLO-${sloId}-${todayKey}`;
      const existing = await pool.query(`SELECT id FROM incidents WHERE incident_key = $1`, [dedupKey]);
      if (!existing.rowCount) {
        await createIncident({
          incidentKey: dedupKey,
          title: `[SLO Burn] ${slug}: ${row.name} (${sli.toFixed(2)}% vs meta ${target}%)`,
          description: `Burn rate 1h=${burnRate1h}x, Error Budget restante=${budgetRemaining.toFixed(2)}%.`,
          systemSlug: slug,
          severity: status === "exhausted" ? "sev1" : "sev2",
          source: "slo_burn",
          sloId,
          actorName: "slo-engine"
        });
        autoOpenedIncidents++;
      }
    }
  }

  return { evaluated, skippedNoData, burningFast, autoOpenedIncidents };
}

export async function listIncidents(limit = 80, tenantId = FOUNDER_TENANT_ID): Promise<{
  available: boolean;
  items: IncidentRecord[];
  metrics: { openCount: number; sev1Count: number; avgMttaSec: number | null; avgMttrSec: number | null };
}> {
  if (!pool) {
    return { available: false, items: [], metrics: { openCount: 0, sev1Count: 0, avgMttaSec: null, avgMttrSec: null } };
  }
  const [rowsRes, statsRes] = await Promise.all([
    pool.query(
      `SELECT i.*, rb.title AS runbook_title, u.name AS commander_name
       FROM incidents i
       LEFT JOIN incident_runbooks rb ON rb.id = i.runbook_id
       LEFT JOIN team_users u ON u.id = i.commander_user_id
       WHERE i.tenant_id = $2::uuid
       ORDER BY CASE WHEN i.status = 'resolved' THEN 1 ELSE 0 END ASC, i.opened_at DESC
       LIMIT $1`,
      [Math.min(200, Math.max(1, limit)), tenantId]
    ),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status <> 'resolved') AS open_count,
        COUNT(*) FILTER (WHERE status <> 'resolved' AND severity = 'sev1') AS sev1_count,
        ROUND(AVG(mtta_seconds))::INTEGER AS avg_mtta,
        ROUND(AVG(mttr_seconds))::INTEGER AS avg_mttr
      FROM incidents
      WHERE tenant_id = $1::uuid
    `, [tenantId])
  ]);
  const st = statsRes.rows[0] || {};
  return {
    available: true,
    items: rowsRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      incidentKey: String(r.incident_key),
      title: String(r.title),
      description: String(r.description || ""),
      systemSlug: String(r.system_slug),
      severity: r.severity as IncidentSeverity,
      status: r.status as IncidentStatus,
      source: r.source as IncidentSource,
      sloId: r.slo_id !== null ? Number(r.slo_id) : null,
      runbookId: r.runbook_id !== null ? Number(r.runbook_id) : null,
      runbookTitle: r.runbook_title ? String(r.runbook_title) : null,
      commanderUserId: r.commander_user_id !== null ? Number(r.commander_user_id) : null,
      commanderName: r.commander_name ? String(r.commander_name) : null,
      openedAt: new Date(String(r.opened_at)).toISOString(),
      acknowledgedAt: r.acknowledged_at ? new Date(String(r.acknowledged_at)).toISOString() : null,
      mitigatedAt: r.mitigated_at ? new Date(String(r.mitigated_at)).toISOString() : null,
      resolvedAt: r.resolved_at ? new Date(String(r.resolved_at)).toISOString() : null,
      mttaSeconds: r.mtta_seconds !== null ? Number(r.mtta_seconds) : null,
      mttrSeconds: r.mttr_seconds !== null ? Number(r.mttr_seconds) : null,
      postmortemSummary: String(r.postmortem_summary || "")
    })),
    metrics: {
      openCount: Number(st.open_count || 0),
      sev1Count: Number(st.sev1_count || 0),
      avgMttaSec: st.avg_mtta !== null && st.avg_mtta !== undefined ? Number(st.avg_mtta) : null,
      avgMttrSec: st.avg_mttr !== null && st.avg_mttr !== undefined ? Number(st.avg_mttr) : null
    }
  };
}

export async function createIncident(input: {
  incidentKey?: string;
  title: string;
  description?: string;
  systemSlug: string;
  severity: IncidentSeverity;
  source?: IncidentSource;
  sloId?: number | null;
  runbookId?: number | null;
  commanderUserId?: number | null;
  openedBy?: number | null;
  actorName?: string;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client);
    let commanderId = input.commanderUserId ?? null;
    if (!commanderId) {
      const oc = await client.query(`SELECT primary_user_id FROM on_call_schedules WHERE active = TRUE ORDER BY CASE WHEN team_scope = $1 THEN 0 WHEN team_scope = 'global' THEN 1 ELSE 2 END LIMIT 1`, [input.systemSlug]);
      if (oc.rowCount) commanderId = Number(oc.rows[0].primary_user_id);
    }
    const key = input.incidentKey || `INC-${Date.now().toString(36).toUpperCase()}`;
    const ins = await client.query(
      `INSERT INTO incidents (incident_key, title, description, system_slug, severity, source, slo_id, runbook_id, commander_user_id, opened_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        key,
        input.title,
        input.description || "",
        input.systemSlug,
        input.severity,
        input.source || "manual",
        input.sloId ?? null,
        input.runbookId ?? null,
        commanderId,
        input.openedBy ?? null
      ]
    );
    const incId = Number(ins.rows[0].id);
    await client.query(
      `INSERT INTO incident_events (incident_id, event_type, actor_user_id, actor_name, message)
       VALUES ($1, 'opened', $2, $3, $4)`,
      [incId, input.openedBy ?? null, input.actorName || "operator", `Incidente aberto (${input.severity.toUpperCase()}): ${input.title}`]
    );
    await client.query("COMMIT");
    if (input.severity === "sev1" || input.severity === "sev2") {
      void dispatchOmnichannelAlert({
        eventCategory: input.severity === "sev1" ? "incident_sev1" : "incident_sev2",
        title: `[${input.severity.toUpperCase()}] ${key} · ${input.systemSlug}`,
        message: `${input.title} — ${input.description || ""}`.trim(),
        dryRun: false
      }).catch(() => undefined);
    }
    return incId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function transitionIncidentStatus(input: {
  incidentId: number;
  nextStatus: IncidentStatus;
  actorUserId?: number | null;
  actorName: string;
  note?: string;
  postmortemSummary?: string;
}): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyTenantScopeOnClient(client);
    const curRes = await client.query(`SELECT status, severity, acknowledged_at FROM incidents WHERE id = $1 FOR UPDATE`, [input.incidentId]);
    if (!curRes.rowCount) throw new Error("Incident not found");
    const curStatus = curRes.rows[0].status as IncidentStatus;
    const severity = curRes.rows[0].severity as IncidentSeverity;
    const alreadyAck = Boolean(curRes.rows[0].acknowledged_at);

    assertValidIncidentTransition(curStatus, input.nextStatus);

    const summary = (input.postmortemSummary || input.note || "").trim();
    if (input.nextStatus === "resolved" && (severity === "sev1" || severity === "sev2") && summary.length < 10) {
      throw new Error("Incidentes SEV1/SEV2 exigem resumo pós-mortem (>= 10 caracteres) para resolução.");
    }
    if (input.nextStatus === "open" && summary.length < 5) {
      throw new Error("Reabertura de incidente exige justificativa (>= 5 caracteres).");
    }

    if (input.nextStatus === "acknowledged") {
      await client.query(
        `UPDATE incidents SET status = 'acknowledged', acknowledged_at = COALESCE(acknowledged_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [input.incidentId]
      );
    } else if (input.nextStatus === "mitigated") {
      await client.query(
        `UPDATE incidents SET status = 'mitigated', acknowledged_at = COALESCE(acknowledged_at, NOW()), mitigated_at = COALESCE(mitigated_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [input.incidentId]
      );
    } else if (input.nextStatus === "resolved") {
      await client.query(
        `UPDATE incidents
         SET status = 'resolved',
             acknowledged_at = COALESCE(acknowledged_at, NOW()),
             resolved_at = NOW(),
             postmortem_summary = CASE WHEN $2 <> '' THEN $2 ELSE postmortem_summary END,
             updated_at = NOW()
         WHERE id = $1`,
        [input.incidentId, summary]
      );
    } else if (input.nextStatus === "open") {
      await client.query(
        `UPDATE incidents SET status = 'open', resolved_at = NULL, updated_at = NOW() WHERE id = $1`,
        [input.incidentId]
      );
    }

    const evtType = input.nextStatus === "open" ? "reopened" : input.nextStatus;
    await client.query(
      `INSERT INTO incident_events (incident_id, event_type, actor_user_id, actor_name, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        input.incidentId,
        evtType,
        input.actorUserId ?? null,
        input.actorName,
        summary || `Status alterado de ${curStatus} para ${input.nextStatus}${!alreadyAck && input.nextStatus !== "acknowledged" ? " (auto-ack)" : ""}`
      ]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listIncidentEvents(incidentId: number): Promise<IncidentEventRecord[]> {
  if (!pool) return [];
  const res = await pool.query(
    `SELECT id, incident_id, event_type, actor_name, message, metadata, created_at
     FROM incident_events WHERE incident_id = $1 ORDER BY created_at ASC`,
    [incidentId]
  );
  return res.rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    incidentId: Number(r.incident_id),
    eventType: String(r.event_type),
    actorName: String(r.actor_name),
    message: String(r.message),
    metadata: (r.metadata || {}) as Record<string, unknown>,
    createdAt: new Date(String(r.created_at)).toISOString()
  }));
}

export async function listOnCallAndRunbooks(): Promise<{
  schedules: OnCallScheduleRecord[];
  runbooks: RunbookRecord[];
}> {
  if (!pool) return { schedules: [], runbooks: [] };
  const [schedRes, rbRes] = await Promise.all([
    pool.query(`
      SELECT s.*, u1.name AS primary_name, u1.email AS primary_email, u2.name AS secondary_name
      FROM on_call_schedules s
      JOIN team_users u1 ON u1.id = s.primary_user_id
      LEFT JOIN team_users u2 ON u2.id = s.secondary_user_id
      ORDER BY CASE WHEN s.team_scope = 'global' THEN 0 ELSE 1 END, s.team_scope ASC
    `),
    pool.query(`SELECT id, slug, title, category, ops_action, steps_markdown FROM incident_runbooks ORDER BY id ASC`)
  ]);
  return {
    schedules: schedRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      teamScope: String(r.team_scope),
      primaryUserId: Number(r.primary_user_id),
      primaryName: String(r.primary_name),
      primaryEmail: String(r.primary_email),
      secondaryUserId: r.secondary_user_id !== null ? Number(r.secondary_user_id) : null,
      secondaryName: r.secondary_name ? String(r.secondary_name) : null,
      escalationMinutes: Number(r.escalation_minutes),
      active: Boolean(r.active),
      updatedAt: new Date(String(r.updated_at)).toISOString()
    })),
    runbooks: rbRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      slug: String(r.slug),
      title: String(r.title),
      category: String(r.category),
      opsAction: r.ops_action ? String(r.ops_action) : null,
      stepsMarkdown: String(r.steps_markdown)
    }))
  };
}

export async function upsertOnCallSchedule(input: {
  teamScope: string;
  primaryUserId: number;
  secondaryUserId?: number | null;
  escalationMinutes: number;
}): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  await pool.query(
    `INSERT INTO on_call_schedules (team_scope, primary_user_id, secondary_user_id, escalation_minutes, active, updated_at)
     VALUES ($1, $2, $3, $4, TRUE, NOW())
     ON CONFLICT (team_scope) DO UPDATE SET
       primary_user_id = EXCLUDED.primary_user_id,
       secondary_user_id = EXCLUDED.secondary_user_id,
       escalation_minutes = EXCLUDED.escalation_minutes,
       active = TRUE,
       updated_at = NOW()`,
    [input.teamScope, input.primaryUserId, input.secondaryUserId ?? null, input.escalationMinutes]
  );
}

export async function persistEbpfEvents(events: EbpfRuntimeEventRecord[]): Promise<void> {
  if (!pool || !events.length) return;
  for (const e of events.slice(0, 100)) {
    await pool.query(
      `INSERT INTO ebpf_runtime_events
        (event_hash, rule_name, priority, mitre_tactic, mitre_technique, system_slug, container_name, process_name, user_name, output, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (event_hash) DO NOTHING`,
      [
        e.eventHash,
        e.ruleName.slice(0, 160),
        e.priority.slice(0, 24),
        e.mitreTactic.slice(0, 64),
        e.mitreTechnique.slice(0, 32),
        normalizeCanonicalSystemSlug(e.systemSlug),
        e.containerName.slice(0, 160),
        e.processName.slice(0, 160),
        e.userName.slice(0, 64),
        e.output.slice(0, 2000),
        e.occurredAt
      ]
    );
  }
}

export async function acknowledgeEbpfEvent(eventHash: string, userId?: number | null): Promise<boolean> {
  if (!pool) return false;
  const res = await pool.query(
    `UPDATE ebpf_runtime_events SET acknowledged = TRUE, acknowledged_by = $2 WHERE event_hash = $1`,
    [eventHash, userId ?? null]
  );
  return (res.rowCount || 0) > 0;
}
