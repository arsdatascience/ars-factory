import { Hono } from "hono";
import { requirePermission, type AuthUser } from "../auth.js";
import { pool, withScopedTransaction } from "../db/index.js";
import { computeBubbleUpRanking, type DimensionObservation } from "../services/bubbleup.js";
import {
  listColdArchiveManifests,
  runAutomatedColdArchivalCycle
} from "../services/cold-archiver.js";
import {
  evaluateRagCohortDrift,
  listRecentGenAiDriftAndBudgets,
  persistDriftEvaluation,
  type EmbeddedSamplePoint
} from "../services/genai-quality-agents.js";
import {
  getIncidentEvidenceArtifacts,
  getLatestCnappPosture,
  listRecentRca,
  runCausalRca,
  runCnappPostureScan,
  syncAndGetDoraScorecard
} from "../services/p1-intelligence.js";
import { compileTelemetryQueryPlan, type TelemetryQueryPlanInput } from "../services/query-guard.js";

export const p1Routes = new Hono();

p1Routes.get("/api/v1/p1/overview", async (c) => {
  const [dora, rca, cnapp, genaiGovernance] = await Promise.all([
    syncAndGetDoraScorecard(),
    listRecentRca(20),
    getLatestCnappPosture(),
    listRecentGenAiDriftAndBudgets()
  ]);
  return c.json({ dora, rca, cnapp, genaiGovernance });
});

p1Routes.get("/api/v1/p1/genai-governance", requirePermission("aiops:read"), async (c) => {
  return c.json(await listRecentGenAiDriftAndBudgets());
});

p1Routes.post("/api/v1/p1/genai/drift-evaluate", requirePermission("aiops:read"), async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.systemSlug !== "string" || typeof body.collectionName !== "string") {
    return c.json({ error: "systemSlug and collectionName are required" }, 400);
  }
  const baseMeta = (body.baselineMeta as Record<string, unknown>) || {};
  const currMeta = (body.currentMeta as Record<string, unknown>) || {};
  const evalRes = evaluateRagCohortDrift({
    systemSlug: body.systemSlug,
    environment: body.environment === "staging" ? "staging" : "production",
    collectionName: body.collectionName.slice(0, 120),
    baselineMeta: {
      embeddingModel: String(baseMeta.embeddingModel || "default"),
      vectorDim: Math.max(1, Number(baseMeta.vectorDim || 768)),
      indexVersion: String(baseMeta.indexVersion || "v1")
    },
    currentMeta: {
      embeddingModel: String(currMeta.embeddingModel || "default"),
      vectorDim: Math.max(1, Number(currMeta.vectorDim || 768)),
      indexVersion: String(currMeta.indexVersion || "v1")
    },
    baselineSamples: Array.isArray(body.baselineSamples) ? (body.baselineSamples as EmbeddedSamplePoint[]) : [],
    currentSamples: Array.isArray(body.currentSamples) ? (body.currentSamples as EmbeddedSamplePoint[]) : [],
    windowStartIso: String(body.windowStartIso || new Date(Date.now() - 3600_000).toISOString()),
    windowEndIso: String(body.windowEndIso || new Date().toISOString())
  });
  await persistDriftEvaluation(evalRes);
  return c.json({ ok: true, evaluation: evalRes });
});

p1Routes.post("/api/v1/p1/rca/run", requirePermission("aiops:read"), async (c) => {
  const items = await runCausalRca();
  return c.json({ ok: true, items });
});

p1Routes.get("/api/v1/p1/rca/:incidentId/evidence", requirePermission("aiops:read"), async (c) => {
  const id = Number(c.req.param("incidentId"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid incidentId" }, 400);
  const evidence = await getIncidentEvidenceArtifacts(id);
  return c.json({ incidentId: id, count: evidence.length, evidence });
});

p1Routes.post("/api/v1/p1/bubbleup/analyze", requirePermission("aiops:read"), async (c) => {
  const body = (await c.req.json().catch(() => null)) as { observations?: unknown } | null;
  if (!body || !Array.isArray(body.observations) || body.observations.length > 200) {
    return c.json({ error: "observations array (1..200) is required" }, 400);
  }
  const obs: DimensionObservation[] = body.observations.map((raw) => {
    const o = raw as Record<string, unknown>;
    return {
      dimension: String(o.dimension || "").slice(0, 64),
      value: String(o.value || "").slice(0, 160),
      baselineMatching: Math.max(0, Number(o.baselineMatching || 0)),
      baselineTotal: Math.max(0, Number(o.baselineTotal || 0)),
      affectedMatching: Math.max(0, Number(o.affectedMatching || 0)),
      affectedTotal: Math.max(0, Number(o.affectedTotal || 0))
    };
  });
  return c.json(computeBubbleUpRanking(obs));
});

p1Routes.post("/api/v1/p1/cnapp/scan", requirePermission("cnapp:manage"), async (c) => {
  const scan = await runCnappPostureScan();
  return c.json({ ok: true, scan });
});

p1Routes.post("/api/v1/p1/query-plan/compile", requirePermission("aiops:read"), async (c) => {
  const body = (await c.req.json().catch(() => null)) as Partial<TelemetryQueryPlanInput> | null;
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);
  try {
    const plan = compileTelemetryQueryPlan({
      systemSlug: String(body.systemSlug || ""),
      environment: body.environment === "staging" ? "staging" : "production",
      metric: String(body.metric || ""),
      dimensions: Array.isArray(body.dimensions) ? body.dimensions.map(String) : [],
      windowStartIso: String(body.windowStartIso || ""),
      windowEndIso: String(body.windowEndIso || ""),
      maxRows: typeof body.maxRows === "number" ? body.maxRows : undefined,
      maxBytes: typeof body.maxBytes === "number" ? body.maxBytes : undefined,
      timeoutMs: typeof body.timeoutMs === "number" ? body.timeoutMs : undefined
    });
    return c.json({ ok: true, plan });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Invalid query plan" }, 400);
  }
});

p1Routes.get("/api/v1/p1/cold-archive/manifests", requirePermission("aiops:read"), async (c) => {
  const manifests = await listColdArchiveManifests(30);
  return c.json({ count: manifests.length, manifests });
});

p1Routes.post("/api/v1/p1/cold-archive/run", requirePermission("disk:prune"), async (c) => {
  const result = await runAutomatedColdArchivalCycle();
  return c.json({ ok: true, ...result });
});

p1Routes.get("/api/v1/p1/scoped-incidents", requirePermission("aiops:read"), async (c) => {
  if (!pool) return c.json({ available: false, incidents: [] });
  const user = c.get("authUser" as never) as AuthUser | undefined;
  let scopes: string[] = [];
  if (user?.isRootToken || user?.permissions.has("*")) {
    scopes = ["*"];
  } else if (user?.id) {
    const sRes = await pool.query<{ system_slug: string }>(
      `SELECT system_slug FROM user_system_scopes WHERE user_id = $1`,
      [user.id]
    );
    scopes = sRes.rows.map((r) => r.system_slug);
  }
  const rows = await withScopedTransaction(
    { userId: user?.id ?? null, systemScopes: scopes, enforceRls: true },
    async (client) => {
      const r = await client.query(
        `SELECT id, incident_key, system_slug, severity, status, title, opened_at
         FROM incidents
         ORDER BY opened_at DESC LIMIT 40`
      );
      return r.rows;
    }
  );
  return c.json({ available: true, scopes, incidents: rows });
});
