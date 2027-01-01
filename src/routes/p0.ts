import { Hono } from "hono";
import { requirePermission, type AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { callOpsAgent } from "../services/ops.js";
import {
  acknowledgeEbpfEvent,
  createIncident,
  createServiceSlo,
  evaluateAndPersistSlos,
  listIncidentEvents,
  listIncidents,
  listOnCallAndRunbooks,
  listServiceSlos,
  persistEbpfEvents,
  transitionIncidentStatus,
  upsertOnCallSchedule,
  type IncidentSeverity,
  type IncidentStatus,
  type SloSliType
} from "../services/p0-governance.js";

export const p0Routes = new Hono();

async function fetchEbpfFromAgent(): Promise<{
  available: boolean;
  engine: string;
  active: boolean;
  events: Array<{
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
  }>;
}> {
  const res = await callOpsAgent<{
    available?: boolean;
    engine?: string;
    active?: boolean;
    events?: Array<{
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
    }>;
  }>("/v1/ops/ebpf-runtime", { timeoutMs: 4000 });
  if (!res.available || !res.data) {
    return { available: false, engine: "modern_ebpf", active: false, events: [] };
  }
  const events = (res.data.events || []).map((e) => ({ ...e, acknowledged: false }));
  void persistEbpfEvents(events).catch(() => undefined);

  const ackedHashes = new Set<string>();
  if (pool && events.length) {
    const ackRes = await pool.query(
      `SELECT event_hash FROM ebpf_runtime_events WHERE acknowledged = TRUE AND event_hash = ANY($1::text[])`,
      [events.map((e) => e.eventHash)]
    );
    for (const r of ackRes.rows) ackedHashes.add(String(r.event_hash));
  }
  return {
    available: Boolean(res.data.available),
    engine: res.data.engine || "modern_ebpf",
    active: Boolean(res.data.active),
    events: events.map((e) => ({ ...e, acknowledged: ackedHashes.has(e.eventHash) }))
  };
}

p0Routes.get("/api/v1/p0/overview", async (c) => {
  const authUser = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = authUser?.activeTenantId || FOUNDER_TENANT_ID;
  const [slos, incidents, onCallAndRunbooks, ebpf] = await Promise.all([
    listServiceSlos(tenantId),
    listIncidents(80, tenantId),
    listOnCallAndRunbooks(),
    fetchEbpfFromAgent()
  ]);
  return c.json({
    slos,
    incidents,
    schedules: onCallAndRunbooks.schedules,
    runbooks: onCallAndRunbooks.runbooks,
    ebpf
  });
});

p0Routes.get("/api/v1/p0/slos", async (c) => {
  const authUser = c.get("authUser" as never) as AuthUser | undefined;
  return c.json(await listServiceSlos(authUser?.activeTenantId || FOUNDER_TENANT_ID));
});

p0Routes.post("/api/v1/p0/slos", requirePermission("slo:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "").trim();
  const name = String(body.name || "").trim();
  const sliType = String(body.sliType || "availability") as SloSliType;
  const targetPercent = Number(body.targetPercent);
  const windowDays = Number(body.windowDays || 30);

  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug) || name.length < 3 || name.length > 120) {
    return c.json({ error: "Invalid systemSlug or name" }, 400);
  }
  if (!["availability", "latency_p95", "error_rate"].includes(sliType)) {
    return c.json({ error: "Invalid sliType" }, 400);
  }
  if (!Number.isFinite(targetPercent) || targetPercent <= 0 || targetPercent > 100) {
    return c.json({ error: "targetPercent must be in (0, 100]" }, 400);
  }
  if (![7, 14, 30, 90].includes(windowDays)) {
    return c.json({ error: "windowDays must be 7, 14, 30, or 90" }, 400);
  }

  const id = await createServiceSlo({
    systemSlug,
    name,
    sliType,
    targetPercent,
    latencyThresholdMs: body.latencyThresholdMs ? Number(body.latencyThresholdMs) : null,
    windowDays
  });
  return c.json({ ok: true, id }, 201);
});

p0Routes.post("/api/v1/p0/slos/evaluate", requirePermission("slo:manage"), async (c) => {
  const summary = await evaluateAndPersistSlos();
  return c.json({ ok: true, ...summary });
});

p0Routes.get("/api/v1/p0/incidents", async (c) => {
  const limit = Number(c.req.query("limit") || 80);
  return c.json(await listIncidents(Number.isFinite(limit) ? limit : 80));
});

p0Routes.post("/api/v1/p0/incidents", requirePermission("incidents:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const title = String(body.title || "").trim();
  const systemSlug = String(body.systemSlug || "").trim();
  const severity = String(body.severity || "sev3") as IncidentSeverity;
  const description = String(body.description || "").trim();
  const runbookId = body.runbookId ? Number(body.runbookId) : null;

  if (title.length < 4 || title.length > 200 || !/^[a-z0-9-]{2,64}$/.test(systemSlug)) {
    return c.json({ error: "Invalid title or systemSlug" }, 400);
  }
  if (!["sev1", "sev2", "sev3", "sev4"].includes(severity)) {
    return c.json({ error: "Invalid severity" }, 400);
  }
  const actor = (c.get("authUser" as never) as { name?: string; id?: number } | undefined);
  const id = await createIncident({
    title,
    description,
    systemSlug,
    severity,
    source: "manual",
    runbookId,
    openedBy: actor?.id ?? null,
    actorName: actor?.name || "operator"
  });
  return c.json({ ok: true, id }, 201);
});

p0Routes.get("/api/v1/p0/incidents/:id/events", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid incident id" }, 400);
  return c.json({ items: await listIncidentEvents(id) });
});

p0Routes.post("/api/v1/p0/incidents/:id/transition", requirePermission("incidents:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid incident id" }, 400);
  const body = (await c.req.json()) as Record<string, unknown>;
  const nextStatus = String(body.nextStatus || "") as IncidentStatus;
  if (!["open", "acknowledged", "mitigated", "resolved"].includes(nextStatus)) {
    return c.json({ error: "Invalid nextStatus" }, 400);
  }
  const actor = (c.get("authUser" as never) as { name?: string; id?: number } | undefined);
  try {
    await transitionIncidentStatus({
      incidentId: id,
      nextStatus,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name || "operator",
      note: typeof body.note === "string" ? body.note : undefined,
      postmortemSummary: typeof body.postmortemSummary === "string" ? body.postmortemSummary : undefined
    });
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Transition failed" }, 400);
  }
});

p0Routes.post("/api/v1/p0/on-call", requirePermission("incidents:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const teamScope = String(body.teamScope || "global").trim();
  const primaryUserId = Number(body.primaryUserId);
  const secondaryUserId = body.secondaryUserId ? Number(body.secondaryUserId) : null;
  const escalationMinutes = Number(body.escalationMinutes || 15);
  if (!/^[a-z0-9-]{2,64}$/.test(teamScope) || !Number.isInteger(primaryUserId) || primaryUserId <= 0) {
    return c.json({ error: "Invalid teamScope or primaryUserId" }, 400);
  }
  if (!Number.isInteger(escalationMinutes) || escalationMinutes < 1 || escalationMinutes > 1440) {
    return c.json({ error: "escalationMinutes must be 1..1440" }, 400);
  }
  await upsertOnCallSchedule({ teamScope, primaryUserId, secondaryUserId, escalationMinutes });
  return c.json({ ok: true });
});

p0Routes.get("/api/v1/p0/ebpf", async (c) => {
  return c.json(await fetchEbpfFromAgent());
});

p0Routes.post("/api/v1/p0/ebpf/:hash/ack", requirePermission("ebpf:read"), async (c) => {
  const hash = String(c.req.param("hash") || "").trim();
  if (!/^[a-f0-9]{16,64}$/i.test(hash)) return c.json({ error: "Invalid event hash" }, 400);
  const actor = (c.get("authUser" as never) as { id?: number } | undefined);
  const ok = await acknowledgeEbpfEvent(hash, actor?.id ?? null);
  return c.json({ ok });
});

export { fetchEbpfFromAgent };
