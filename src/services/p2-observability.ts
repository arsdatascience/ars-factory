import { config } from "../config.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { getObservabilityOverview, getTempoTraces } from "./observability.js";
import { callOpsAgent } from "./ops.js";

export interface SyntheticMonitorRecord {
  id: number;
  systemSlug: string;
  name: string;
  method: "GET" | "POST" | "HEAD";
  url: string;
  expectedStatus: number;
  maxLatencyMs: number;
  jsonKeyAssertion: string;
  enabled: boolean;
  latestRun: {
    ranAt: string;
    passed: boolean;
    httpStatus: number | null;
    latencyMs: number;
    errorMessage: string;
  } | null;
}

export interface ServiceMapNode {
  id: string;
  label: string;
  kind: "edge" | "service" | "datastore";
  status: string;
  reqPerSec: number;
  errorRatePct: number;
}

export interface ServiceMapEdge {
  source: string;
  target: string;
  calls: number;
  avgDurationMs: number;
  observed: boolean;
}

export function isAllowedSyntheticUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "https:" && (u.hostname.endsWith(".arsdatascience.com") || u.hostname.endsWith(".arsdatascience.com.br"))) {
      return true;
    }
    if (u.protocol === "http:" && u.hostname === "127.0.0.1") {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function listSyntheticMonitors(tenantId = FOUNDER_TENANT_ID): Promise<{ available: boolean; items: SyntheticMonitorRecord[] }> {
  if (!pool) return { available: false, items: [] };
  const res = await pool.query(`
    SELECT m.*, r.ran_at, r.passed, r.http_status, r.latency_ms, r.error_message
    FROM synthetic_monitors m
    LEFT JOIN LATERAL (
      SELECT ran_at, passed, http_status, latency_ms, error_message
      FROM synthetic_runs
      WHERE monitor_id = m.id
      ORDER BY ran_at DESC
      LIMIT 1
    ) r ON TRUE
    WHERE m.tenant_id = $1::uuid
    ORDER BY m.system_slug ASC, m.id ASC
  `, [tenantId]);
  return {
    available: true,
    items: res.rows.map((row: Record<string, unknown>) => ({
      id: Number(row.id),
      systemSlug: String(row.system_slug),
      name: String(row.name),
      method: row.method as "GET" | "POST" | "HEAD",
      url: String(row.url),
      expectedStatus: Number(row.expected_status),
      maxLatencyMs: Number(row.max_latency_ms),
      jsonKeyAssertion: String(row.json_key_assertion || ""),
      enabled: Boolean(row.enabled),
      latestRun: row.ran_at
        ? {
            ranAt: new Date(String(row.ran_at)).toISOString(),
            passed: Boolean(row.passed),
            httpStatus: row.http_status !== null ? Number(row.http_status) : null,
            latencyMs: Number(row.latency_ms),
            errorMessage: String(row.error_message || "")
          }
        : null
    }))
  };
}

export async function createSyntheticMonitor(input: {
  systemSlug: string;
  name: string;
  method: "GET" | "POST" | "HEAD";
  url: string;
  expectedStatus: number;
  maxLatencyMs: number;
  jsonKeyAssertion?: string;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  if (!isAllowedSyntheticUrl(input.url)) {
    throw new Error("URL deve usar HTTPS (*.arsdatascience.com/.com.br) ou http://127.0.0.1");
  }
  const res = await pool.query(
    `INSERT INTO synthetic_monitors (system_slug, name, method, url, expected_status, max_latency_ms, json_key_assertion)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      input.systemSlug,
      input.name,
      input.method,
      input.url,
      input.expectedStatus,
      input.maxLatencyMs,
      input.jsonKeyAssertion || ""
    ]
  );
  return Number(res.rows[0].id);
}

export async function runSyntheticMonitors(): Promise<{ ran: number; passed: number; failed: number }> {
  if (!pool) throw new Error("Database unavailable");
  const mRes = await pool.query(`SELECT id, method, url, expected_status, max_latency_ms, json_key_assertion FROM synthetic_monitors WHERE enabled = TRUE`);
  let ran = 0;
  let passed = 0;
  let failed = 0;

  for (const m of mRes.rows) {
    const start = Date.now();
    let httpStatus: number | null = null;
    let ok = false;
    let errMsg = "";
    try {
      const targetUrl = String(m.url).replace("http://127.0.0.1:3000/", `http://127.0.0.1:${config.port}/`);
      const resp = await fetch(targetUrl, {
        method: String(m.method || "GET"),
        redirect: "manual",
        signal: AbortSignal.timeout(Math.min(15000, Number(m.max_latency_ms) + 2000))
      });
      httpStatus = resp.status;
      const latency = Date.now() - start;
      const statusOk = httpStatus === Number(m.expected_status) || (Number(m.expected_status) === 200 && httpStatus >= 200 && httpStatus < 400);
      const latOk = latency <= Number(m.max_latency_ms);
      let jsonOk = true;
      const key = String(m.json_key_assertion || "").trim();
      if (key) {
        const body = (await resp.json()) as Record<string, unknown>;
        jsonOk = Object.prototype.hasOwnProperty.call(body, key);
        if (!jsonOk) errMsg = `Chave JSON '${key}' ausente`;
      }
      ok = statusOk && latOk && jsonOk;
      if (!statusOk) errMsg = `HTTP ${httpStatus} != ${m.expected_status}`;
      else if (!latOk) errMsg = `Latência ${latency}ms > ${m.max_latency_ms}ms`;

      await pool.query(
        `INSERT INTO synthetic_runs (monitor_id, passed, http_status, latency_ms, error_message) VALUES ($1, $2, $3, $4, $5)`,
        [m.id, ok, httpStatus, latency, errMsg]
      );
    } catch (err) {
      const latency = Date.now() - start;
      errMsg = err instanceof Error ? err.message : "Request failed";
      await pool.query(
        `INSERT INTO synthetic_runs (monitor_id, passed, http_status, latency_ms, error_message) VALUES ($1, FALSE, NULL, $2, $3)`,
        [m.id, latency, errMsg.slice(0, 300)]
      );
    }
    ran++;
    if (ok) passed++;
    else failed++;
  }
  return { ran, passed, failed };
}

export async function getServiceMapTopology(): Promise<{
  nodes: ServiceMapNode[];
  edges: ServiceMapEdge[];
  tracesSampled: number;
}> {
  const [overview, tracesRes, depAgentRes] = await Promise.all([
    getObservabilityOverview() as Promise<{
      systems?: Array<{ slug: string; name: string }>;
      platforms?: { probes?: Array<{ system?: string | null; up: boolean }> };
      traefik?: { rps?: number; p95Ms?: number; statusRps?: { c5xx?: number } };
    }>,
    getTempoTraces(40),
    callOpsAgent<{
      available?: boolean;
      edges?: Array<{ source: string; target: string; kind: string; networks?: string[] }>;
    }>("/v1/ops/dependency-graph", { timeoutMs: 8000 })
  ]);

  if (pool && depAgentRes.available && depAgentRes.data?.edges) {
    for (const de of depAgentRes.data.edges) {
      const detail = (de.networks || []).join(", ").slice(0, 300);
      await pool.query(
        `INSERT INTO system_dependencies (tenant_id, source_system, target_system, dependency_type, detail, discovered_at)
         VALUES (app_active_tenant_id(), $1, $2, 'docker_network', $3, NOW())
         ON CONFLICT (tenant_id, source_system, target_system, dependency_type) DO UPDATE SET
           detail = EXCLUDED.detail, discovered_at = NOW()`,
        [de.source, de.target, detail]
      );
    }
  }

  const dbDeps = pool
    ? await pool.query(`SELECT source_system, target_system, dependency_type FROM system_dependencies`)
    : { rows: [] as Array<{ source_system: string; target_system: string; dependency_type: string }> };

  const traces = tracesRes.traces || [];
  const tfk = overview.traefik || {};
  const tfkRps = Number(tfk.rps || 0);
  const tfk5xxPct = tfkRps > 0 ? Number((((tfk.statusRps?.c5xx || 0) / tfkRps) * 100).toFixed(2)) : 0;
  const nodes: ServiceMapNode[] = [
    { id: "cloudflare-edge", label: "Cloudflare PQC Edge", kind: "edge", status: "healthy", reqPerSec: tfkRps, errorRatePct: 0 },
    { id: "traefik-proxy", label: "Traefik Proxy", kind: "edge", status: "healthy", reqPerSec: tfkRps, errorRatePct: tfk5xxPct }
  ];
  // Structural edge: all public traffic enters through Cloudflare then Traefik (latency = real Traefik p95)
  const edges: ServiceMapEdge[] = [
    { source: "cloudflare-edge", target: "traefik-proxy", calls: 0, avgDurationMs: Number(tfk.p95Ms || 0), observed: false }
  ];

  const traceCounts = new Map<string, { calls: number; totalMs: number }>();
  for (const t of traces) {
    const svc = String(t.service || "ars-factory");
    const cur = traceCounts.get(svc) || { calls: 0, totalMs: 0 };
    cur.calls++;
    cur.totalMs += Number(t.durationMs || 0);
    traceCounts.set(svc, cur);
  }

  const probes = overview.platforms?.probes || [];
  for (const s of overview.systems || []) {
    const sp = probes.filter((p) => p.system === s.slug);
    const down = sp.filter((p) => !p.up).length;
    const status = !sp.length ? "unknown" : down === 0 ? "healthy" : down === sp.length ? "down" : "degraded";
    nodes.push({
      id: s.slug,
      label: s.name || s.slug,
      kind: s.slug === "coolify-core" ? "edge" : "service",
      status,
      reqPerSec: 0,
      errorRatePct: 0
    });
    const tc = traceCounts.get(s.slug);
    edges.push({
      source: "traefik-proxy",
      target: s.slug,
      calls: tc?.calls ?? 0,
      avgDurationMs: tc ? Math.round(tc.totalMs / Math.max(1, tc.calls)) : 0,
      observed: Boolean(tc)
    });
  }

  const edgeKeys = new Set(edges.map((e) => `${e.source}->${e.target}`));
  for (const row of dbDeps.rows) {
    const src = String(row.source_system);
    const tgt = String(row.target_system);
    const k = `${src}->${tgt}`;
    if (!edgeKeys.has(k)) {
      edgeKeys.add(k);
      edges.push({ source: src, target: tgt, calls: 0, avgDurationMs: 0, observed: true });
    }
  }

  return { nodes, edges, tracesSampled: traces.length };
}
