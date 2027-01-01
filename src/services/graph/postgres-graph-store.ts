import { createHash } from "node:crypto";
import { FOUNDER_TENANT_ID, pool } from "../../db/index.js";
import { normalizeCanonicalSystemSlug } from "../observability.js";
import { hybridVectorSearch, type RagEmbeddingModelRecord } from "../vector-store.js";
import type {
  GraphEdgeType,
  GraphNode,
  GraphNodeType,
  GraphStoreAdapter,
  GraphTraversalResult,
  GraphTraversalStep
} from "./types.js";

/**
 * Deterministic UUIDv5-like identifier derived from `(tenantId, canonicalKey)` so repeated topology syncs are 100% idempotent.
 */
export function deterministicGraphUuid(namespace: string, key: string): string {
  const hash = createHash("sha256").update(`${namespace}:${key}`, "utf8").digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = b.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function clampHops(raw?: number): number {
  return Math.max(1, Math.min(5, Math.floor(raw ?? 3)));
}

function normalizeAsOfIso(raw?: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString();
}

export class PostgresRecursiveGraphStore implements GraphStoreAdapter {
  readonly kind = "postgres" as const;

  async upsertNode(input: {
    tenantId?: string;
    systemSlug: string;
    nodeType: GraphNodeType;
    canonicalKey: string;
    hierarchyPath?: string;
    label: string;
    props?: Record<string, unknown>;
    enqueueOutbox?: boolean;
  }): Promise<GraphNode> {
    if (!pool) throw new Error("Database unavailable");
    const tenantId = input.tenantId || FOUNDER_TENANT_ID;
    const systemSlug = normalizeCanonicalSystemSlug(input.systemSlug);
    const key = input.canonicalKey.trim().slice(0, 200);
    const id = deterministicGraphUuid(tenantId, `node:${key}`);
    const hierarchyPath = (input.hierarchyPath || `${systemSlug}.${input.nodeType}.${key}`).slice(0, 240);
    const label = input.label.trim().slice(0, 240);
    const props = input.props || {};

    await pool.query(
      `INSERT INTO graph_nodes (id, tenant_id, system_slug, node_type, canonical_key, hierarchy_path, label, props, updated_at)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb, NOW())
       ON CONFLICT (tenant_id, canonical_key)
       DO UPDATE SET
         system_slug = EXCLUDED.system_slug,
         node_type = EXCLUDED.node_type,
         hierarchy_path = EXCLUDED.hierarchy_path,
         label = EXCLUDED.label,
         props = EXCLUDED.props,
         updated_at = NOW()`,
      [id, tenantId, systemSlug, input.nodeType, key, hierarchyPath, label, JSON.stringify(props)]
    );

    if (input.enqueueOutbox) {
      await pool.query(
        `INSERT INTO graph_outbox_events (tenant_id, event_type, entity_id, payload)
         SELECT t.id, 'node_upsert', $2::uuid, $3::jsonb
         FROM tenants t
         WHERE t.id = $1::uuid AND t.graph_backend = 'neo4j'`,
        [tenantId, id, JSON.stringify({ id, systemSlug, nodeType: input.nodeType, canonicalKey: key, label, props })]
      );
    }

    return { id, tenantId, systemSlug, nodeType: input.nodeType, canonicalKey: key, hierarchyPath, label, props };
  }

  async upsertEdge(input: {
    tenantId?: string;
    sourceId: string;
    targetId: string;
    edgeType: GraphEdgeType;
    weight?: number;
    confidence?: number;
    validFromIso?: string;
    validToIso?: string | null;
    props?: Record<string, unknown>;
    enqueueOutbox?: boolean;
  }): Promise<{ id: string }> {
    if (!pool) throw new Error("Database unavailable");
    const tenantId = input.tenantId || FOUNDER_TENANT_ID;
    const validFromIso = normalizeAsOfIso(input.validFromIso);
    const id = deterministicGraphUuid(tenantId, `edge:${input.sourceId}:${input.targetId}:${input.edgeType}:${validFromIso}`);
    const weight = Math.max(0, Math.min(10, Number(input.weight ?? 1)));
    const confidence = Math.max(0, Math.min(1, Number(input.confidence ?? 1)));
    const props = input.props || {};

    await pool.query(
      `INSERT INTO graph_edges
         (id, tenant_id, source_id, target_id, edge_type, weight, confidence, valid_from, valid_to, props)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::jsonb)
       ON CONFLICT (tenant_id, source_id, target_id, edge_type, valid_from)
       DO UPDATE SET
         weight = EXCLUDED.weight,
         confidence = EXCLUDED.confidence,
         valid_to = EXCLUDED.valid_to,
         props = EXCLUDED.props`,
      [id, tenantId, input.sourceId, input.targetId, input.edgeType, weight, confidence, validFromIso, input.validToIso ?? null, JSON.stringify(props)]
    );

    if (input.enqueueOutbox) {
      await pool.query(
        `INSERT INTO graph_outbox_events (tenant_id, event_type, entity_id, payload)
         SELECT t.id, 'edge_upsert', $2::uuid, $3::jsonb
         FROM tenants t
         WHERE t.id = $1::uuid AND t.graph_backend = 'neo4j'`,
        [tenantId, id, JSON.stringify({ id, sourceId: input.sourceId, targetId: input.targetId, edgeType: input.edgeType, weight, confidence, validFromIso, validToIso: input.validToIso ?? null, props })]
      );
    }

    return { id };
  }

  private async traverse(input: {
    tenantId: string;
    canonicalKey: string;
    direction: "downstream" | "upstream";
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult> {
    const maxHops = clampHops(input.maxHops);
    const asOfIso = normalizeAsOfIso(input.asOfIso);
    if (!pool) {
      return { backend: "postgres", fallbackUsed: false, rootKey: input.canonicalKey, direction: input.direction, asOfIso, maxHops, nodes: [] };
    }

    const joinSource = input.direction === "downstream" ? "e.target_id = w.node_id" : "e.source_id = w.node_id";
    const nextNodeCol = input.direction === "downstream" ? "e.source_id" : "e.target_id";

    // Bitemporal WITH RECURSIVE traversal with cycle prevention & tenant scoping!
    const res = await pool.query<{
      node_id: string;
      canonical_key: string;
      node_type: GraphNodeType;
      system_slug: string;
      label: string;
      depth: number;
      edge_type: GraphEdgeType | null;
      path_confidence: string;
      path_keys: string[];
    }>(
      `WITH RECURSIVE walk AS (
         SELECT
           n.id AS node_id,
           n.canonical_key,
           n.node_type,
           n.system_slug,
           n.label,
           0 AS depth,
           NULL::varchar AS edge_type,
           1.0::numeric AS path_confidence,
           ARRAY[n.id] AS path_ids,
           ARRAY[n.canonical_key::text] AS path_keys
         FROM graph_nodes n
         WHERE n.tenant_id = $1::uuid AND n.canonical_key = $2

         UNION ALL

         SELECT
           nxt.id AS node_id,
           nxt.canonical_key,
           nxt.node_type,
           nxt.system_slug,
           nxt.label,
           w.depth + 1 AS depth,
           e.edge_type,
           ROUND((w.path_confidence * e.confidence)::numeric, 4) AS path_confidence,
           w.path_ids || nxt.id,
           w.path_keys || nxt.canonical_key::text
         FROM walk w
         JOIN graph_edges e
           ON e.tenant_id = $1::uuid
          AND ${joinSource}
          AND e.valid_from <= $4::timestamptz
          AND (e.valid_to IS NULL OR e.valid_to > $4::timestamptz)
         JOIN graph_nodes nxt
           ON nxt.tenant_id = $1::uuid
          AND nxt.id = ${nextNodeCol}
         WHERE w.depth < $3
           AND NOT (nxt.id = ANY(w.path_ids))
       )
       SELECT DISTINCT ON (node_id)
         node_id::text, canonical_key, node_type, system_slug, label, depth, edge_type, path_confidence::text, path_keys
       FROM walk
       ORDER BY node_id, depth ASC, path_confidence DESC`,
      [input.tenantId, input.canonicalKey, maxHops, asOfIso]
    );

    const nodes: GraphTraversalStep[] = res.rows
      .map((r) => ({
        nodeId: r.node_id,
        canonicalKey: r.canonical_key,
        nodeType: r.node_type,
        systemSlug: r.system_slug,
        label: r.label,
        depth: Number(r.depth),
        edgeType: r.edge_type,
        pathConfidence: Number(r.path_confidence),
        pathKeys: r.path_keys || []
      }))
      .sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : b.pathConfidence - a.pathConfidence));

    return {
      backend: "postgres",
      fallbackUsed: false,
      rootKey: input.canonicalKey,
      direction: input.direction,
      asOfIso,
      maxHops,
      nodes
    };
  }

  async getBlastRadius(input: {
    tenantId: string;
    canonicalKey: string;
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult> {
    // Downstream impact: services/systems that DEPENDS_ON this root node
    return this.traverse({ ...input, direction: "downstream" });
  }

  async traceRootCausePaths(input: {
    tenantId: string;
    canonicalKey: string;
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult> {
    // Upstream dependencies/triggers: nodes that this root node DEPENDS_ON / was CAUSED_BY
    return this.traverse({ ...input, direction: "upstream" });
  }

  async syncTenantGraphFromCore(tenantId = FOUNDER_TENANT_ID): Promise<{ nodesSynced: number; edgesSynced: number }> {
    if (!pool) return { nodesSynced: 0, edgesSynced: 0 };
    let nodesSynced = 0;
    let edgesSynced = 0;

    const sysRes = await pool.query<{ slug: string; name: string; category: string }>(
      `SELECT slug, name, category FROM systems WHERE tenant_id = $1::uuid`,
      [tenantId]
    );
    const sysNodeIds = new Map<string, string>();
    for (const s of sysRes.rows) {
      const node = await this.upsertNode({
        tenantId,
        systemSlug: s.slug,
        nodeType: "system",
        canonicalKey: `sys:${s.slug}`,
        hierarchyPath: `${tenantId}.${s.slug}`,
        label: s.name || s.slug,
        props: { category: s.category },
        enqueueOutbox: true
      });
      sysNodeIds.set(s.slug, node.id);
      nodesSynced++;
    }

    const depRes = await pool.query<{
      source_system: string;
      target_system: string;
      dependency_type: string;
      detail: string;
      discovered_at: string;
    }>(
      `SELECT source_system, target_system, dependency_type, detail, discovered_at::text
       FROM system_dependencies WHERE tenant_id = $1::uuid`,
      [tenantId]
    );
    for (const d of depRes.rows) {
      const srcId = sysNodeIds.get(d.source_system);
      const tgtId = sysNodeIds.get(d.target_system);
      if (!srcId || !tgtId) continue;
      await this.upsertEdge({
        tenantId,
        sourceId: srcId,
        targetId: tgtId,
        edgeType: "DEPENDS_ON",
        confidence: d.dependency_type === "otel_trace" ? 0.98 : d.dependency_type === "declared_api" ? 0.95 : 0.85,
        validFromIso: new Date(d.discovered_at).toISOString(),
        props: { dependencyType: d.dependency_type, detail: d.detail },
        enqueueOutbox: true
      });
      edgesSynced++;
    }

    const incRes = await pool.query<{
      id: string;
      incident_key: string;
      system_slug: string;
      title: string;
      severity: string;
      status: string;
      opened_at: string;
    }>(
      `SELECT id::text, incident_key, system_slug, title, severity, status, opened_at::text
       FROM incidents WHERE tenant_id = $1::uuid
       ORDER BY opened_at DESC LIMIT 100`,
      [tenantId]
    );
    for (const inc of incRes.rows) {
      const sysId = sysNodeIds.get(inc.system_slug);
      if (!sysId) continue;
      const incNode = await this.upsertNode({
        tenantId,
        systemSlug: inc.system_slug,
        nodeType: "incident",
        canonicalKey: `inc:${inc.id}`,
        hierarchyPath: `${tenantId}.${inc.system_slug}.incident.${inc.id}`,
        label: inc.title,
        props: { incidentKey: inc.incident_key, severity: inc.severity, status: inc.status },
        enqueueOutbox: true
      });
      nodesSynced++;
      await this.upsertEdge({
        tenantId,
        sourceId: incNode.id,
        targetId: sysId,
        edgeType: "TRIGGERED",
        confidence: 1,
        validFromIso: new Date(inc.opened_at).toISOString(),
        props: { incidentId: inc.id },
        enqueueOutbox: true
      });
      edgesSynced++;
    }

    const evRes = await pool.query<{
      evidence_id: string;
      incident_id: string;
      system_slug: string;
      kind: string;
      summary: string;
      created_at: string;
    }>(
      `SELECT evidence_id::text, incident_id::text, system_slug, kind, summary, created_at::text
       FROM incident_evidence_artifacts WHERE tenant_id = $1::uuid
       ORDER BY created_at DESC LIMIT 200`,
      [tenantId]
    );
    for (const ev of evRes.rows) {
      const incNodeId = deterministicGraphUuid(tenantId, `node:inc:${ev.incident_id}`);
      const evNode = await this.upsertNode({
        tenantId,
        systemSlug: ev.system_slug,
        nodeType: "evidence",
        canonicalKey: `ev:${ev.evidence_id}`,
        hierarchyPath: `${tenantId}.${ev.system_slug}.evidence.${ev.evidence_id}`,
        label: ev.summary.slice(0, 240),
        props: { kind: ev.kind, incidentId: ev.incident_id },
        enqueueOutbox: true
      });
      nodesSynced++;
      await this.upsertEdge({
        tenantId,
        sourceId: evNode.id,
        targetId: incNodeId,
        edgeType: "EVIDENCE_FOR",
        confidence: 1,
        validFromIso: new Date(ev.created_at).toISOString(),
        props: { kind: ev.kind },
        enqueueOutbox: true
      }).catch(() => {
        // Incident node may be outside the 100 most recent incidents window
      });
      edgesSynced++;
    }

    return { nodesSynced, edgesSynced };
  }

  async getTopologySnapshot(tenantId = FOUNDER_TENANT_ID, limit = 150): Promise<{
    nodes: Array<{ id: string; systemSlug: string; nodeType: GraphNodeType; canonicalKey: string; label: string; props: Record<string, unknown> }>;
    edges: Array<{ id: string; sourceId: string; targetId: string; edgeType: GraphEdgeType; confidence: number; validFromIso: string; validToIso: string | null }>;
  }> {
    if (!pool) return { nodes: [], edges: [] };
    const safeLimit = Math.max(10, Math.min(400, limit));
    const [nRes, eRes] = await Promise.all([
      pool.query<{ id: string; system_slug: string; node_type: GraphNodeType; canonical_key: string; label: string; props: Record<string, unknown> }>(
        `SELECT id::text, system_slug, node_type, canonical_key, label, props
         FROM graph_nodes WHERE tenant_id = $1::uuid
         ORDER BY updated_at DESC LIMIT $2`,
        [tenantId, safeLimit]
      ),
      pool.query<{ id: string; source_id: string; target_id: string; edge_type: GraphEdgeType; confidence: string; valid_from: string; valid_to: string | null }>(
        `SELECT id::text, source_id::text, target_id::text, edge_type, confidence::text, valid_from::text, valid_to::text
         FROM graph_edges WHERE tenant_id = $1::uuid AND valid_to IS NULL
         ORDER BY created_at DESC LIMIT $2`,
        [tenantId, safeLimit * 2]
      )
    ]);
    return {
      nodes: nRes.rows.map((r) => ({
        id: r.id,
        systemSlug: r.system_slug,
        nodeType: r.node_type,
        canonicalKey: r.canonical_key,
        label: r.label,
        props: r.props || {}
      })),
      edges: eRes.rows.map((r) => ({
        id: r.id,
        sourceId: r.source_id,
        targetId: r.target_id,
        edgeType: r.edge_type,
        confidence: Number(r.confidence),
        validFromIso: new Date(r.valid_from).toISOString(),
        validToIso: r.valid_to ? new Date(r.valid_to).toISOString() : null
      }))
    };
  }

  /**
   * GraphRAG: combines hybrid `pgvector` + lexical retrieval (when embedding model/vector given)
   * with bitemporal `WITH RECURSIVE` graph expansion for citable, zero-hallucination RCA context.
   */
  async queryGraphRag(input: {
    tenantId?: string;
    systemSlug: string;
    queryText: string;
    model?: RagEmbeddingModelRecord;
    queryVector?: number[];
    maxHops?: number;
    limit?: number;
    asOfIso?: string;
  }): Promise<{
    vectorStrategy: string;
    seedNodes: Array<{ canonicalKey: string; label: string; score: number }>;
    expandedNeighborhood: GraphTraversalStep[];
    vectorHits: Array<{ sourceType: string; sourceKey: string; rrfScore: number; snippet: string }>;
  }> {
    const tenantId = input.tenantId || FOUNDER_TENANT_ID;
    const slug = normalizeCanonicalSystemSlug(input.systemSlug);
    const limit = Math.max(1, Math.min(20, input.limit ?? 8));
    const maxHops = clampHops(input.maxHops ?? 2);

    let vectorStrategy = "lexical_graph_only";
    let vectorHits: Array<{ sourceType: string; sourceKey: string; rrfScore: number; snippet: string }> = [];

    if (input.model && input.queryVector) {
      const hybrid = await hybridVectorSearch({
        tenantId,
        systemSlug: slug,
        model: input.model,
        queryVector: input.queryVector,
        queryText: input.queryText,
        limit
      });
      vectorStrategy = hybrid.strategy;
      vectorHits = hybrid.hits.map((h) => ({
        sourceType: h.sourceType,
        sourceKey: h.sourceKey,
        rrfScore: h.rrfScore,
        snippet: h.contentText.slice(0, 240)
      }));
    }

    const seedRes = pool
      ? await pool.query<{ canonical_key: string; label: string; score: number }>(
          `SELECT canonical_key, label,
                  ts_rank_cd(search_tsv, plainto_tsquery('simple', $3))::float8 AS score
           FROM graph_nodes
           WHERE tenant_id = $1::uuid AND system_slug = $2
             AND ($3 = '' OR search_tsv @@ plainto_tsquery('simple', $3))
           ORDER BY score DESC, updated_at DESC
           LIMIT $4`,
          [tenantId, slug, input.queryText.trim(), Math.min(5, limit)]
        )
      : { rows: [] };

    const seen = new Set<string>();
    const expanded: GraphTraversalStep[] = [];
    for (const seed of seedRes.rows) {
      const trav = await this.traceRootCausePaths({
        tenantId,
        canonicalKey: seed.canonical_key,
        maxHops,
        asOfIso: input.asOfIso
      });
      for (const n of trav.nodes) {
        if (seen.has(n.nodeId)) continue;
        seen.add(n.nodeId);
        expanded.push(n);
      }
    }

    return {
      vectorStrategy,
      seedNodes: seedRes.rows.map((r) => ({ canonicalKey: r.canonical_key, label: r.label, score: Number(r.score || 0) })),
      expandedNeighborhood: expanded.slice(0, 40),
      vectorHits
    };
  }
}

export const defaultPostgresGraphStore = new PostgresRecursiveGraphStore();
