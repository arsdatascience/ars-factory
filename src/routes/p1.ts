import { Hono } from "hono";
import { requirePermission } from "../auth.js";
import { computeBubbleUpRanking, type DimensionObservation } from "../services/bubbleup.js";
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
