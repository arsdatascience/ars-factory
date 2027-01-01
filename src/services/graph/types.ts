export type GraphNodeType =
  | "system"
  | "service"
  | "container"
  | "database"
  | "endpoint"
  | "deploy"
  | "incident"
  | "evidence"
  | "runbook"
  | "doc_chunk";

export type GraphEdgeType =
  | "DEPENDS_ON"
  | "HOSTS"
  | "RUNS_ON"
  | "DEPLOYED_IN"
  | "TRIGGERED"
  | "CAUSED_BY"
  | "MITIGATED_BY"
  | "EVIDENCE_FOR"
  | "DOCUMENTS"
  | "CALLS";

export type GraphBackendKind = "postgres" | "neo4j";

export interface GraphNode {
  id: string;
  tenantId: string;
  systemSlug: string;
  nodeType: GraphNodeType;
  canonicalKey: string;
  hierarchyPath: string;
  label: string;
  props: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  tenantId: string;
  sourceId: string;
  targetId: string;
  edgeType: GraphEdgeType;
  weight: number;
  confidence: number;
  validFromIso: string;
  validToIso: string | null;
  props: Record<string, unknown>;
}

export interface GraphTraversalStep {
  nodeId: string;
  canonicalKey: string;
  nodeType: GraphNodeType;
  systemSlug: string;
  label: string;
  depth: number;
  edgeType: GraphEdgeType | null;
  pathConfidence: number;
  pathKeys: string[];
}

export interface GraphTraversalResult {
  backend: GraphBackendKind;
  fallbackUsed: boolean;
  rootKey: string;
  direction: "downstream" | "upstream";
  asOfIso: string;
  maxHops: number;
  nodes: GraphTraversalStep[];
}

export interface GraphStoreAdapter {
  readonly kind: GraphBackendKind;
  getBlastRadius(input: {
    tenantId: string;
    canonicalKey: string;
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult>;
  traceRootCausePaths(input: {
    tenantId: string;
    canonicalKey: string;
    maxHops?: number;
    asOfIso?: string;
  }): Promise<GraphTraversalResult>;
}
