import { Hono } from "hono";
import type { AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { resolveGraphStore } from "../services/graph/neo4j-graph-store.js";
import { defaultPostgresGraphStore } from "../services/graph/postgres-graph-store.js";
import { getVectorCapabilities, upsertRagEmbeddingModel, type SupportedVectorDim } from "../services/vector-store.js";

export const graphRoutes = new Hono();

function tenantFromContext(c: { get: (k: never) => unknown }): string {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  return user?.activeTenantId || FOUNDER_TENANT_ID;
}

async function getTenantGraphBackend(tenantId: string): Promise<"postgres" | "neo4j"> {
  if (!pool) return "postgres";
  const res = await pool.query<{ graph_backend: string }>(
    `SELECT graph_backend FROM tenants WHERE id = $1::uuid`,
    [tenantId]
  );
  return res.rows[0]?.graph_backend === "neo4j" ? "neo4j" : "postgres";
}

graphRoutes.get("/api/v1/graph/status", async (c) => {
  const tenantId = tenantFromContext(c);
  const backend = await getTenantGraphBackend(tenantId);
  const neo4jConfigured = Boolean((process.env.NEO4J_HTTP_URL || "").trim());
  const vectorCapabilities = await getVectorCapabilities();

  let nodeCount = 0;
  let edgeCount = 0;
  let dlqCount = 0;
  if (pool) {
    const [nc, ec, dc] = await Promise.all([
      pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM graph_nodes WHERE tenant_id = $1::uuid`, [tenantId]),
      pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM graph_edges WHERE tenant_id = $1::uuid AND valid_to IS NULL`, [tenantId]),
      pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM ingest_dlq_events WHERE tenant_id = $1::uuid`, [tenantId])
    ]);
    nodeCount = nc.rows[0]?.c ?? 0;
    edgeCount = ec.rows[0]?.c ?? 0;
    dlqCount = dc.rows[0]?.c ?? 0;
  }

  return c.json({
    tenantId,
    activeBackend: backend === "neo4j" && neo4jConfigured ? "neo4j" : "postgres",
    configuredTenantBackend: backend,
    neo4jConfigured,
    bitemporalEnabled: true,
    nodeCount,
    edgeCount,
    dlqCount,
    vectorCapabilities
  });
});

graphRoutes.post("/api/v1/graph/sync", async (c) => {
  const tenantId = tenantFromContext(c);
  const synced = await defaultPostgresGraphStore.syncTenantGraphFromCore(tenantId);
  return c.json({ ok: true, tenantId, ...synced });
});

graphRoutes.get("/api/v1/graph/topology", async (c) => {
  const tenantId = tenantFromContext(c);
  const limit = Number(c.req.query("limit") || 150);
  const snap = await defaultPostgresGraphStore.getTopologySnapshot(tenantId, Number.isFinite(limit) ? limit : 150);
  return c.json({ tenantId, ...snap });
});

graphRoutes.get("/api/v1/graph/blast-radius", async (c) => {
  const tenantId = tenantFromContext(c);
  const nodeKey = (c.req.query("nodeKey") || "").trim();
  if (!nodeKey) return c.json({ error: "nodeKey query parameter is required" }, 400);
  const maxHops = Number(c.req.query("maxHops") || 3);
  const asOfIso = (c.req.query("asOf") || "").trim() || undefined;
  const store = resolveGraphStore(await getTenantGraphBackend(tenantId));
  return c.json(await store.getBlastRadius({ tenantId, canonicalKey: nodeKey, maxHops, asOfIso }));
});

graphRoutes.get("/api/v1/graph/rca-paths", async (c) => {
  const tenantId = tenantFromContext(c);
  const nodeKey = (c.req.query("nodeKey") || "").trim();
  if (!nodeKey) return c.json({ error: "nodeKey query parameter is required" }, 400);
  const maxHops = Number(c.req.query("maxHops") || 4);
  const asOfIso = (c.req.query("asOf") || "").trim() || undefined;
  const store = resolveGraphStore(await getTenantGraphBackend(tenantId));
  return c.json(await store.traceRootCausePaths({ tenantId, canonicalKey: nodeKey, maxHops, asOfIso }));
});

graphRoutes.post("/api/v1/graph/rag-search", async (c) => {
  const tenantId = tenantFromContext(c);
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.systemSlug !== "string") {
    return c.json({ error: "systemSlug is required" }, 400);
  }
  let model;
  let queryVector: number[] | undefined;
  if (typeof body.embeddingModel === "string" && Array.isArray(body.queryVector)) {
    model = await upsertRagEmbeddingModel({
      tenantId,
      systemSlug: body.systemSlug,
      embeddingModel: body.embeddingModel,
      vectorDim: Number(body.vectorDim || body.queryVector.length) as SupportedVectorDim,
      indexVersion: typeof body.indexVersion === "string" ? body.indexVersion : "v1"
    });
    queryVector = body.queryVector.map(Number);
  }
  const result = await defaultPostgresGraphStore.queryGraphRag({
    tenantId,
    systemSlug: body.systemSlug,
    queryText: typeof body.queryText === "string" ? body.queryText : "",
    model,
    queryVector,
    maxHops: typeof body.maxHops === "number" ? body.maxHops : 2,
    limit: typeof body.limit === "number" ? body.limit : 8,
    asOfIso: typeof body.asOfIso === "string" ? body.asOfIso : undefined
  });
  return c.json(result);
});
