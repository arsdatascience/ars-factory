import { config } from "../config.js";
import { pool } from "../db/index.js";
import { callOpsAgent, opsAgentConfigured } from "./ops.js";
import { syncAndGetDoraScorecard, type DoraTier } from "./p1-intelligence.js";

export const CANONICAL_ARCHGATE_TARGETS: Record<string, string> = {
  "tempo-agro": "sys-tempo-agro",
  "legalpro-360": "sys-legalpro-360",
  contdigital: "sys-contdigital",
  "sistema-insight": "sys-sistema-insight",
  "aios-ars-matraix": "sys-aios-ars-matraix",
  "colibri-hub": "sys-colibri-hub",
  "ars-factory": "sys-ars-factory",
  "cidade-do-agro": "sys-cidade-do-agro",
  "nadia-project-manager": "sys-nadia-project-manager",
  "gestao-de-marketing": "sys-gestao-de-marketing",
  "edital-reader": "sys-edital-reader"
};

export interface FleetFindingItem {
  ruleId: string;
  severity: "BLOCKER" | "WARNING" | "INFO";
  title: string;
  detail: string;
  resource?: string;
}

export interface PillarHAuditEntry {
  systemSlug: string;
  scoreH: number;
  blockerCount: number;
  warningCount: number;
  findings: FleetFindingItem[];
  metrics: Record<string, unknown>;
}

export interface PillarGAuditEntry {
  systemSlug: string;
  applicable: boolean;
  containerName: string;
  scoreG: number;
  blockerCount: number;
  warningCount: number;
  findings: FleetFindingItem[];
  metrics: Record<string, unknown>;
}

export interface ArchGateLatestScanRecord {
  id?: string;
  targetId?: string;
  commitOrVersion?: string | null;
  status?: string;
  blockerCount?: number;
  blocker_count?: number;
  warningCount?: number;
  warning_count?: number;
  infoCount?: number;
  info_count?: number;
  pillarScores?: Record<string, number>;
  pillar_scores?: Record<string, number>;
  findings?: FleetFindingItem[];
  createdAt?: string;
}

export interface ArchGateTargetSummary {
  id: string;
  name: string;
  type: string;
  lastScannedAt?: string | null;
  lastStatus?: string | null;
  lastScan?: ArchGateLatestScanRecord | null;
}

export interface SystemMaturityRecord {
  systemSlug: string;
  archgateTargetId: string;
  archgateScanId: string;
  commitOrVersion: string;
  maturityScore: number;
  maturityGrade: "A+" | "A" | "B" | "C" | "D";
  pillarScores: Record<string, number>;
  subScores: {
    codeArchScore: number;
    secAiScore: number;
    dbIntegrityScore: number;
    runtimeTopologyScore: number;
    sreDoraScore: number;
  };
  blockerCount: number;
  warningCount: number;
  infoCount: number;
  topFindings: FleetFindingItem[];
  runtimeMetrics: Record<string, unknown>;
  releaseGatePassed: boolean;
  assessedAt: string;
}

export interface FleetMaturityScorecard {
  available: boolean;
  archgateConsoleUrl: string;
  assessedAt: string | null;
  averageScore: number;
  gatePassedCount: number;
  totalSystems: number;
  totalBlockers: number;
  totalWarnings: number;
  systems: SystemMaturityRecord[];
}

const CRITICAL_GATE_RULES = new Set([
  "H1-ZERO-TRUST-BYPASS",
  "H2-NETWORK-BULKHEAD",
  "H3-PRIVILEGE-AND-SOCK",
  "G3-DB-SECURITY-AND-RLS"
]);

function clampScore(v: unknown, fallback = 0): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function gradeFromScore(score: number): "A+" | "A" | "B" | "C" | "D" {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 60) return "C";
  return "D";
}

function doraTierScore(tier: DoraTier | string | undefined, unhealthyCount: number): number {
  const base =
    tier === "Elite" ? 100 :
    tier === "High" ? 85 :
    tier === "Medium" ? 70 :
    55;
  return Math.max(0, base - unhealthyCount * 15);
}

/**
 * Pure deterministic calculator for the unified 360° ARS System Maturity Index (Pillars A–H).
 */
export function computeSystemMaturity360(input: {
  systemSlug: string;
  archgateTargetId?: string;
  archgateScanId?: string;
  commitOrVersion?: string;
  archgatePillars?: Record<string, number> | null;
  archgateBlockers?: number;
  archgateWarnings?: number;
  archgateInfo?: number;
  archgateFindings?: FleetFindingItem[];
  pillarG?: PillarGAuditEntry | null;
  pillarH?: PillarHAuditEntry | null;
  doraTier?: DoraTier | string;
  assessedAt?: string;
}): SystemMaturityRecord {
  const agP = input.archgatePillars || {};
  const hasAg = Object.keys(agP).length > 0;
  const pA = hasAg ? clampScore(agP.A, 100) : 50;
  const pB = hasAg ? clampScore(agP.B, 100) : 50;
  const pC = hasAg ? clampScore(agP.C, 100) : 50;
  const pD = hasAg ? clampScore(agP.D, 100) : 50;
  const pE = hasAg ? clampScore(agP.E, 100) : 50;
  const pF = hasAg ? clampScore(agP.F, 100) : 50;

  const codeArchScore = clampScore((pA + pB + pC + pD) / 4);
  const secAiScore = clampScore((pE + pF) / 2);

  // Pillar G combines live multi-DB catalog audit (preferred) with ArchGate static G when available
  const dbIntegrityScore = input.pillarG
    ? clampScore(input.pillarG.scoreG, 100)
    : hasAg
    ? clampScore(agP.G, 100)
    : 50;

  const runtimeTopologyScore = input.pillarH ? clampScore(input.pillarH.scoreH, 50) : 50;
  const unhealthyCount = Number(
    (input.pillarH?.metrics as Record<string, unknown> | undefined)?.unhealthyCount || 0
  );
  const sreDoraScore = doraTierScore(input.doraTier, unhealthyCount);

  const maturityScore = clampScore(
    0.3 * codeArchScore +
      0.2 * secAiScore +
      0.2 * dbIntegrityScore +
      0.2 * runtimeTopologyScore +
      0.1 * sreDoraScore
  );

  const allFindings: FleetFindingItem[] = [
    ...(input.pillarH?.findings || []),
    ...(input.pillarG?.findings || []),
    ...(input.archgateFindings || [])
  ];
  const severityWeight = (s: string) => (s === "BLOCKER" ? 0 : s === "WARNING" ? 1 : 2);
  allFindings.sort((a, b) => severityWeight(a.severity) - severityWeight(b.severity));

  const hasCriticalGateBlocker = allFindings.some(
    (f) => f.severity === "BLOCKER" && CRITICAL_GATE_RULES.has(f.ruleId)
  );
  const releaseGatePassed = maturityScore >= 70 && !hasCriticalGateBlocker;

  const blockerCount =
    Math.max(0, Number(input.archgateBlockers || 0)) +
    Number(input.pillarG?.blockerCount || 0) +
    Number(input.pillarH?.blockerCount || 0);
  const warningCount =
    Math.max(0, Number(input.archgateWarnings || 0)) +
    Number(input.pillarG?.warningCount || 0) +
    Number(input.pillarH?.warningCount || 0);
  const infoCount = Math.max(0, Number(input.archgateInfo || 0));

  return {
    systemSlug: input.systemSlug,
    archgateTargetId: input.archgateTargetId || CANONICAL_ARCHGATE_TARGETS[input.systemSlug] || "",
    archgateScanId: input.archgateScanId || "",
    commitOrVersion: input.commitOrVersion || "",
    maturityScore,
    maturityGrade: gradeFromScore(maturityScore),
    pillarScores: {
      A: pA,
      B: pB,
      C: pC,
      D: pD,
      E: pE,
      F: pF,
      G: dbIntegrityScore,
      H: runtimeTopologyScore
    },
    subScores: {
      codeArchScore,
      secAiScore,
      dbIntegrityScore,
      runtimeTopologyScore,
      sreDoraScore
    },
    blockerCount,
    warningCount,
    infoCount,
    topFindings: allFindings.slice(0, 10),
    runtimeMetrics: {
      ...(input.pillarH?.metrics || {}),
      db: input.pillarG?.metrics || {},
      doraTier: input.doraTier || "Low",
      archgateAvailable: hasAg
    },
    releaseGatePassed,
    assessedAt: input.assessedAt || new Date().toISOString()
  };
}

/**
 * JSON-RPC 2.0 MCP client targeting ArchGate v4 tools on AIOS-Ars API.
 */
export async function callArchGateMcpTool<T = Record<string, unknown>>(
  toolName: string,
  args: Record<string, unknown> = {},
  options: { mcpUrl?: string; apiKey?: string; timeoutMs?: number } = {}
): Promise<T> {
  const mcpUrl = (options.mcpUrl || config.observability.archgateMcpUrl || "").replace(/\/+$/, "");
  const apiKey = options.apiKey || config.observability.archgateMcpApiKey || "";
  if (!mcpUrl || !apiKey) {
    throw new Error("ARCHGATE_MCP_URL / ARCHGATE_MCP_API_KEY não configurados.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);
  try {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        "User-Agent": "ArsFactory-ArchGateBridge/1.0"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: toolName, arguments: args }
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`ArchGate MCP HTTP ${res.status}`);
    }
    const envelope = (await res.json()) as {
      error?: { message?: string; code?: number };
      result?: { isError?: boolean; content?: Array<{ type?: string; text?: string }> };
    };
    if (envelope.error) {
      throw new Error(envelope.error.message || `MCP error ${envelope.error.code || -1}`);
    }
    const text = envelope.result?.content?.[0]?.text ?? "{}";
    if (envelope.result?.isError) {
      throw new Error(`ArchGate tool ${toolName} falhou: ${text.slice(0, 200)}`);
    }
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

function summarizeScorecard(systems: SystemMaturityRecord[], available = true): FleetMaturityScorecard {
  const sorted = [...systems].sort((a, b) => a.maturityScore - b.maturityScore);
  const total = sorted.length;
  const avg = total
    ? Math.round((sorted.reduce((acc, s) => acc + s.maturityScore, 0) / total) * 100) / 100
    : 0;
  const latestTs = sorted.reduce<string | null>(
    (mx, s) => (!mx || s.assessedAt > mx ? s.assessedAt : mx),
    null
  );
  return {
    available,
    archgateConsoleUrl: config.observability.archgateConsoleUrl,
    assessedAt: latestTs,
    averageScore: avg,
    gatePassedCount: sorted.filter((s) => s.releaseGatePassed).length,
    totalSystems: total,
    totalBlockers: sorted.reduce((acc, s) => acc + s.blockerCount, 0),
    totalWarnings: sorted.reduce((acc, s) => acc + s.warningCount, 0),
    systems: sorted
  };
}

function mapDbRowToRecord(r: Record<string, unknown>): SystemMaturityRecord {
  const pillarScores = (r.pillar_scores as Record<string, number>) || {};
  const subScores = (r.sub_scores as SystemMaturityRecord["subScores"]) || {
    codeArchScore: 0,
    secAiScore: 0,
    dbIntegrityScore: 0,
    runtimeTopologyScore: 0,
    sreDoraScore: 0
  };
  return {
    systemSlug: String(r.system_slug),
    archgateTargetId: String(r.archgate_target_id || ""),
    archgateScanId: String(r.archgate_scan_id || ""),
    commitOrVersion: String(r.commit_or_version || ""),
    maturityScore: Number(r.maturity_score || 0),
    maturityGrade: (String(r.maturity_grade || "D") as SystemMaturityRecord["maturityGrade"]),
    pillarScores,
    subScores,
    blockerCount: Number(r.blocker_count || 0),
    warningCount: Number(r.warning_count || 0),
    infoCount: Number(r.info_count || 0),
    topFindings: Array.isArray(r.top_findings) ? (r.top_findings as FleetFindingItem[]) : [],
    runtimeMetrics: (r.runtime_metrics as Record<string, unknown>) || {},
    releaseGatePassed: Boolean(r.release_gate_passed),
    assessedAt: r.assessed_at ? new Date(String(r.assessed_at)).toISOString() : new Date().toISOString()
  };
}

export async function runFleetMaturityAssessment(
  opts: { rescanArchgate?: boolean; systemSlug?: string } = {}
): Promise<FleetMaturityScorecard> {
  const slugs = opts.systemSlug && CANONICAL_ARCHGATE_TARGETS[opts.systemSlug]
    ? [opts.systemSlug]
    : Object.keys(CANONICAL_ARCHGATE_TARGETS);

  const [latestScansRes, agListRes, hRes, gRes, doraRes] = await Promise.all([
    callOpsAgent<{ scans?: Record<string, ArchGateLatestScanRecord> }>("/v1/ops/archgate-latest-scans", { timeoutMs: 20_000 }),
    config.observability.archgateMcpApiKey
      ? callArchGateMcpTool<{ targets?: ArchGateTargetSummary[] }>("archgate_list_targets", {}, { timeoutMs: 15_000 }).catch(
          () => ({ targets: [] as ArchGateTargetSummary[] })
        )
      : Promise.resolve({ targets: [] as ArchGateTargetSummary[] }),
    callOpsAgent<{ systems?: Record<string, PillarHAuditEntry> }>("/v1/ops/pillar-h-runtime", { timeoutMs: 45_000 }),
    callOpsAgent<{ systems?: Record<string, PillarGAuditEntry> }>("/v1/ops/pillar-g-fleet-db", { timeoutMs: 60_000 }),
    syncAndGetDoraScorecard().catch(() => ({ available: false, overall: { tier: "Low" }, bySystem: [] }))
  ]);

  const latestScansMap = latestScansRes.available ? latestScansRes.data?.scans || {} : {};
  const targetById = new Map<string, ArchGateTargetSummary>();
  for (const t of agListRes.targets || []) {
    if (t.id) targetById.set(t.id, t);
  }

  const doraMap = new Map<string, DoraTier>();
  for (const s of doraRes.bySystem || []) {
    doraMap.set(s.systemSlug, s.tier);
  }

  const assessedAt = new Date().toISOString();
  const results: SystemMaturityRecord[] = [];

  for (const slug of slugs) {
    const tid = CANONICAL_ARCHGATE_TARGETS[slug];
    const targetSummary = targetById.get(tid);
    let scan: ArchGateLatestScanRecord | null = latestScansMap[tid] || targetSummary?.lastScan || null;

    const existingPillars = scan?.pillarScores || scan?.pillar_scores;
    const hasExistingPillars = Boolean(existingPillars && Object.keys(existingPillars).length > 0);
    const needsRescan = Boolean(opts.rescanArchgate) || !hasExistingPillars;

    if (needsRescan && config.observability.archgateMcpApiKey && tid) {
      try {
        const scanned = await callArchGateMcpTool<Record<string, unknown>>(
          "archgate_scan_target",
          { targetId: tid, pipeline: "full_system", mode: "deterministic" },
          { timeoutMs: 120_000 }
        );
        const summary = (scanned.summary as Record<string, unknown> | undefined) || {};
        const rawFindings = Array.isArray(scanned.findings) ? (scanned.findings as Array<Record<string, unknown>>) : [];
        const mappedFindings: FleetFindingItem[] = rawFindings
          .filter((f) => String(f.status || "open") === "open")
          .slice(0, 4)
          .map((f) => ({
            ruleId: String(f.ruleId || f.rule_id || "ARCHGATE"),
            severity: (String(f.severity || "WARNING").toUpperCase() === "BLOCKER"
              ? "BLOCKER"
              : String(f.severity || "WARNING").toUpperCase() === "INFO"
              ? "INFO"
              : "WARNING") as FleetFindingItem["severity"],
            title: String(f.lawOrPattern || f.title || f.ruleId || "ArchGate finding"),
            detail: String(f.message || "").slice(0, 200),
            resource: String(f.filePath || f.file_path || "")
          }));
        scan = {
          id: String(scanned.scanId || scanned.id || ""),
          commitOrVersion: String(scanned.commitOrVersion || scanned.commit_or_version || ""),
          status: String(scanned.status || "completed"),
          blockerCount: Number(summary.blockers ?? scanned.blockerCount ?? scanned.blocker_count ?? 0),
          warningCount: Number(summary.warnings ?? scanned.warningCount ?? scanned.warning_count ?? 0),
          infoCount: Number(summary.infos ?? summary.info ?? scanned.infoCount ?? scanned.info_count ?? 0),
          pillarScores: (scanned.pillarScores || scanned.pillar_scores || {}) as Record<string, number>,
          findings: mappedFindings
        };
      } catch {
        // Keep existing scan summary if live MCP rescan timed out or errored
      }
    }

    const pillarScoresRaw = scan?.pillarScores || scan?.pillar_scores || null;
    const rec = computeSystemMaturity360({
      systemSlug: slug,
      archgateTargetId: tid,
      archgateScanId: String(scan?.id || ""),
      commitOrVersion: String(scan?.commitOrVersion || ""),
      archgatePillars: pillarScoresRaw,
      archgateBlockers: Number(scan?.blockerCount ?? scan?.blocker_count ?? 0),
      archgateWarnings: Number(scan?.warningCount ?? scan?.warning_count ?? 0),
      archgateInfo: Number(scan?.infoCount ?? scan?.info_count ?? 0),
      archgateFindings: Array.isArray(scan?.findings) ? scan.findings : [],
      pillarG: gRes.available ? gRes.data?.systems?.[slug] || null : null,
      pillarH: hRes.available ? hRes.data?.systems?.[slug] || null : null,
      doraTier: doraMap.get(slug) || "Low",
      assessedAt
    });
    results.push(rec);

    if (pool) {
      await pool.query(
        `INSERT INTO system_maturity_assessments (
          tenant_id, system_slug, archgate_target_id, archgate_scan_id, commit_or_version,
          maturity_score, maturity_grade, pillar_scores, sub_scores,
          blocker_count, warning_count, info_count, top_findings, runtime_metrics,
          release_gate_passed, assessed_at
        ) VALUES (
          app_active_tenant_id(), $1, $2, $3, $4,
          $5, $6, $7::jsonb, $8::jsonb,
          $9, $10, $11, $12::jsonb, $13::jsonb,
          $14, $15::timestamptz
        )`,
        [
          rec.systemSlug,
          rec.archgateTargetId,
          rec.archgateScanId,
          rec.commitOrVersion,
          rec.maturityScore,
          rec.maturityGrade,
          JSON.stringify(rec.pillarScores),
          JSON.stringify(rec.subScores),
          rec.blockerCount,
          rec.warningCount,
          rec.infoCount,
          JSON.stringify(rec.topFindings),
          JSON.stringify(rec.runtimeMetrics),
          rec.releaseGatePassed,
          rec.assessedAt
        ]
      );
    }
  }

  return summarizeScorecard(results, true);
}

export async function getLatestFleetMaturityScorecard(): Promise<FleetMaturityScorecard> {
  if (!pool) {
    return summarizeScorecard([], false);
  }
  const res = await pool.query(
    `SELECT DISTINCT ON (system_slug)
            system_slug, archgate_target_id, archgate_scan_id, commit_or_version,
            maturity_score, maturity_grade, pillar_scores, sub_scores,
            blocker_count, warning_count, info_count, top_findings, runtime_metrics,
            release_gate_passed, assessed_at
     FROM system_maturity_assessments
     ORDER BY system_slug, assessed_at DESC`
  );
  if (!res.rowCount) {
    if (opsAgentConfigured()) {
      return runFleetMaturityAssessment({ rescanArchgate: false });
    }
    return summarizeScorecard([], true);
  }
  return summarizeScorecard(res.rows.map((r) => mapDbRowToRecord(r as Record<string, unknown>)), true);
}

export async function getLatestSystemMaturityGate(systemSlug: string): Promise<{
  assessed: boolean;
  releaseGatePassed: boolean;
  maturityScore: number;
  criticalBlockers: string[];
}> {
  if (!pool) {
    return { assessed: false, releaseGatePassed: true, maturityScore: 0, criticalBlockers: [] };
  }
  try {
    const res = await pool.query(
      `SELECT maturity_score, release_gate_passed, top_findings
       FROM system_maturity_assessments
       WHERE system_slug = $1
       ORDER BY assessed_at DESC
       LIMIT 1`,
      [systemSlug]
    );
    if (!res.rowCount) {
      return { assessed: false, releaseGatePassed: true, maturityScore: 0, criticalBlockers: [] };
    }
    const row = res.rows[0] as Record<string, unknown>;
    const findings = Array.isArray(row.top_findings) ? (row.top_findings as FleetFindingItem[]) : [];
    const criticalBlockers = findings
      .filter((f) => f.severity === "BLOCKER" && CRITICAL_GATE_RULES.has(f.ruleId))
      .map((f) => `${f.ruleId}: ${f.title}`);
    return {
      assessed: true,
      releaseGatePassed: Boolean(row.release_gate_passed),
      maturityScore: Number(row.maturity_score || 0),
      criticalBlockers
    };
  } catch {
    return { assessed: false, releaseGatePassed: true, maturityScore: 0, criticalBlockers: [] };
  }
}
