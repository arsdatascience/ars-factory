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
  getLatestFleetMaturityScorecard,
  runFleetMaturityAssessment
} from "../services/fleet-maturity.js";
import {
  getIncidentEvidenceArtifacts,
  getLatestCnappPosture,
  listRecentRca,
  runCausalRca,
  runCnappPostureScan,
  syncAndGetDoraScorecard
} from "../services/p1-intelligence.js";
import { compileTelemetryQueryPlan, executeGuardedTelemetryQuery, type TelemetryQueryPlanInput } from "../services/query-guard.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import {
  getVectorCapabilities,
  hybridVectorSearch,
  ingestTypedVectorEmbedding,
  upsertRagEmbeddingModel,
  type RagSourceType,
  type SupportedVectorDim
} from "../services/vector-store.js";
import { getPqcCapabilities } from "../services/pqc-crypto.js";

export const p1Routes = new Hono();

p1Routes.get("/api/v1/p1/overview", async (c) => {
  const [dora, rca, cnapp, genaiGovernance, fleetMaturity] = await Promise.all([
    syncAndGetDoraScorecard(),
    listRecentRca(20),
    getLatestCnappPosture(),
    listRecentGenAiDriftAndBudgets(),
    getLatestFleetMaturityScorecard().catch(() => null)
  ]);
  return c.json({ dora, rca, cnapp, genaiGovernance, fleetMaturity });
});

p1Routes.get("/api/v1/p1/fleet-maturity", requirePermission("aiops:read"), async (c) => {
  return c.json(await getLatestFleetMaturityScorecard());
});

p1Routes.post("/api/v1/p1/fleet-maturity/assess", requirePermission("cnapp:manage"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    rescanArchgate?: boolean;
    systemSlug?: string;
  } | null;
  const scorecard = await runFleetMaturityAssessment({
    rescanArchgate: Boolean(body?.rescanArchgate),
    systemSlug: typeof body?.systemSlug === "string" && body.systemSlug.trim() ? body.systemSlug.trim() : undefined
  });
  return c.json({ ok: true, fleetMaturity: scorecard });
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

p1Routes.post("/api/v1/p1/query-plan/execute", requirePermission("aiops:read"), async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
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
    return c.json({ ok: true, ...(await executeGuardedTelemetryQuery(plan, tenantId)) });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Guarded query failed" }, 400);
  }
});

p1Routes.get("/api/v1/p1/vectors/capabilities", requirePermission("aiops:read"), async (c) => {
  return c.json(await getVectorCapabilities());
});

p1Routes.get("/api/v1/p1/pqc/capabilities", requirePermission("aiops:read"), (c) => {
  return c.json(getPqcCapabilities());
});

p1Routes.post("/api/v1/p1/vectors/models", requirePermission("aiops:read"), async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.systemSlug !== "string" || typeof body.embeddingModel !== "string") {
    return c.json({ error: "systemSlug and embeddingModel are required" }, 400);
  }
  try {
    const model = await upsertRagEmbeddingModel({
      tenantId,
      systemSlug: body.systemSlug,
      embeddingModel: body.embeddingModel,
      vectorDim: Number(body.vectorDim),
      indexVersion: typeof body.indexVersion === "string" ? body.indexVersion : "v1"
    });
    return c.json({ ok: true, model }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Invalid vector model" }, 400);
  }
});

p1Routes.post("/api/v1/p1/vectors/embeddings", requirePermission("aiops:read"), async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.systemSlug !== "string" || typeof body.embeddingModel !== "string" || !Array.isArray(body.vector)) {
    return c.json({ error: "systemSlug, embeddingModel and vector are required" }, 400);
  }
  try {
    const model = await upsertRagEmbeddingModel({
      tenantId,
      systemSlug: body.systemSlug,
      embeddingModel: body.embeddingModel,
      vectorDim: Number(body.vectorDim || body.vector.length),
      indexVersion: typeof body.indexVersion === "string" ? body.indexVersion : "v1"
    });
    const inserted = await ingestTypedVectorEmbedding({
      tenantId,
      systemSlug: body.systemSlug,
      environment: body.environment === "staging" ? "staging" : "production",
      model,
      sourceType: (typeof body.sourceType === "string" ? body.sourceType : "doc_chunk") as RagSourceType,
      sourceKey: String(body.sourceKey || `vec-${Date.now()}`),
      contentText: String(body.contentText || ""),
      vector: body.vector.map(Number),
      evalScore: typeof body.evalScore === "number" ? body.evalScore : null,
      ttftMs: typeof body.ttftMs === "number" ? body.ttftMs : null,
      metadata: body.metadata && typeof body.metadata === "object" ? (body.metadata as Record<string, unknown>) : {}
    });
    return c.json({ ok: true, modelId: model.id, ...inserted }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Vector ingest failed" }, 400);
  }
});

p1Routes.post("/api/v1/p1/vectors/search", requirePermission("aiops:read"), async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.systemSlug !== "string" || typeof body.embeddingModel !== "string" || !Array.isArray(body.queryVector)) {
    return c.json({ error: "systemSlug, embeddingModel and queryVector are required" }, 400);
  }
  try {
    const vectorDim = Number(body.vectorDim || body.queryVector.length) as SupportedVectorDim;
    const model = await upsertRagEmbeddingModel({
      tenantId,
      systemSlug: body.systemSlug,
      embeddingModel: body.embeddingModel,
      vectorDim,
      indexVersion: typeof body.indexVersion === "string" ? body.indexVersion : "v1"
    });
    return c.json(
      await hybridVectorSearch({
        tenantId,
        systemSlug: body.systemSlug,
        environment: body.environment === "staging" ? "staging" : "production",
        model,
        queryVector: body.queryVector.map(Number),
        queryText: typeof body.queryText === "string" ? body.queryText : "",
        limit: typeof body.limit === "number" ? body.limit : 10
      })
    );
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Vector search failed" }, 400);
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
