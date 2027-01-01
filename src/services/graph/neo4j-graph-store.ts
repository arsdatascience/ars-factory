import { defaultPostgresGraphStore, PostgresRecursiveGraphStore } from "./postgres-graph-store.js";
import type { GraphEdgeType, GraphNodeType, GraphStoreAdapter, GraphTraversalResult, GraphTraversalStep } from "./types.js";

/**
 * Optional Enterprise Neo4j adapter (ZERO required npm dependencies!).
 * Uses Neo4j HTTP Query API v2 (`POST <NEO4J_HTTP_URL>/db/<db>/query/v2`) with mandatory `$tenantId` scoping
 * and circuit-breaker automatic fallback to `PostgresRecursiveGraphStore` whenever Neo4j is absent or unhealthy.
 */
export class Neo4jBoltGraphStore implements GraphStoreAdapter {
  readonly kind = "neo4j" as const;

  constructor(
    private readonly cfg: {
      httpUrl: string;
      database?: string;
      username?: string;
      password?: string;
      fetchFn?: typeof fetch;
      fallback?: PostgresRecursiveGraphStore;
    }
  ) {}

  isConfigured(): boolean {
    return Boolean(this.cfg.httpUrl && /^https?:\/\//i.test(this.cfg.httpUrl));
  }

  private async runCypher(statement: string, parameters: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
    const db = (this.cfg.database || "neo4j").trim();
    const base = this.cfg.httpUrl.replace(/\/+$/, "");
    const httpFetch = this.cfg.fetchFn || fetch;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.cfg.username && this.cfg.password) {
      headers.Authorization = `Basic ${Buffer.from(`${this.cfg.username}:${this.cfg.password}`).toString("base64")}`;
    }

    const resp = await httpFetch(`${base}/db/${encodeURIComponent(db)}/query/v2`, {
      method: "POST",
      headers,
      body: JSON.stringify({ statement, parameters }),
      redirect: "error",
      signal: AbortSignal.timeout(3000)
    });
    if (!resp.ok) {
      throw new Error(`Neo4j query API returned HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { data?: { fields?: string[]; values?: unknown[][] } };
    const fields = json.data?.fields || [];
    const values = json.data?.values || [];
    return values.map((row) => {
      const obj: Record<string, unknown> = {};
      fields.forEach((f, idx) => {
        obj[f] = row[idx];
      });
      return obj;
    });
  }

  private async traverseWithFallback(input: {
    tenantId: string;
    canonicalKey: string;
    direction: "downstream" | "upstream";
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult> {
    const fallbackStore = this.cfg.fallback || defaultPostgresGraphStore;
    const maxHops = Math.max(1, Math.min(5, Math.floor(input.maxHops ?? 3)));
    const asOfIso = input.asOfIso || new Date().toISOString();

    if (!this.isConfigured()) {
      const fb =
        input.direction === "downstream"
          ? await fallbackStore.getBlastRadius(input)
          : await fallbackStore.traceRootCausePaths(input);
      return { ...fb, fallbackUsed: true };
    }

    // Strict tenant_id isolation enforced in every Cypher node & relationship pattern
    const relPattern = input.direction === "downstream" ? `<-[r*1..${maxHops}]-` : `-[r*1..${maxHops}]->`;
    const statement =
      `MATCH p = (root:GraphNode {tenant_id: $tenantId, canonical_key: $rootKey})${relPattern}(target:GraphNode {tenant_id: $tenantId}) ` +
      `WHERE ALL(rel IN relationships(p) WHERE rel.tenant_id = $tenantId AND rel.valid_from <= $asOfIso AND (rel.valid_to IS NULL OR rel.valid_to > $asOfIso)) ` +
      `RETURN target.id AS node_id, target.canonical_key AS canonical_key, target.node_type AS node_type, ` +
      `target.system_slug AS system_slug, target.label AS label, length(p) AS depth, ` +
      `type(last(relationships(p))) AS edge_type, [n IN nodes(p) | n.canonical_key] AS path_keys ` +
      `ORDER BY depth ASC LIMIT 100`;

    try {
      const rows = await this.runCypher(statement, { tenantId: input.tenantId, rootKey: input.canonicalKey, asOfIso });
      const nodes: GraphTraversalStep[] = rows.map((r) => ({
        nodeId: String(r.node_id || ""),
        canonicalKey: String(r.canonical_key || ""),
        nodeType: String(r.node_type || "system") as GraphNodeType,
        systemSlug: String(r.system_slug || ""),
        label: String(r.label || ""),
        depth: Number(r.depth || 1),
        edgeType: r.edge_type ? (String(r.edge_type) as GraphEdgeType) : null,
        pathConfidence: 1,
        pathKeys: Array.isArray(r.path_keys) ? r.path_keys.map(String) : []
      }));
      return {
        backend: "neo4j",
        fallbackUsed: false,
        rootKey: input.canonicalKey,
        direction: input.direction,
        asOfIso,
        maxHops,
        nodes
      };
    } catch {
      const fb =
        input.direction === "downstream"
          ? await fallbackStore.getBlastRadius(input)
          : await fallbackStore.traceRootCausePaths(input);
      return { ...fb, fallbackUsed: true };
    }
  }

  async getBlastRadius(input: { tenantId: string; canonicalKey: string; maxHops?: number; asOfIso?: string }): Promise<GraphTraversalResult> {
    return this.traverseWithFallback({ ...input, direction: "downstream" });
  }

  async traceRootCausePaths(input: { tenantId: string; canonicalKey: string; maxHops?: number; asOfIso?: string }): Promise<GraphTraversalResult> {
    return this.traverseWithFallback({ ...input, direction: "upstream" });
  }
}

export function resolveGraphStore(tenantBackend: "postgres" | "neo4j" = "postgres"): GraphStoreAdapter {
  const httpUrl = (process.env.NEO4J_HTTP_URL || "").trim();
  if (tenantBackend === "neo4j" && httpUrl) {
    return new Neo4jBoltGraphStore({
      httpUrl,
      database: process.env.NEO4J_DATABASE || "neo4j",
      username: process.env.NEO4J_USERNAME || "",
      password: process.env.NEO4J_PASSWORD || ""
    });
  }
  return defaultPostgresGraphStore;
}
