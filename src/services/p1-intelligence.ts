import { pool } from "../db/index.js";
import { getObservabilityOverview } from "./observability.js";
import { callOpsAgent } from "./ops.js";

export type DoraTier = "Elite" | "High" | "Medium" | "Low";

export interface DoraSystemScorecard {
  systemSlug: string;
  deployments30d: number;
  failedDeployments30d: number;
  deploysPerWeek: number;
  avgLeadTimeSec: number;
  changeFailureRatePct: number;
  avgMttrSec: number | null;
  tier: DoraTier;
}

export interface RcaAnalysisRecord {
  id: number;
  incidentId: number | null;
  systemSlug: string;
  confidenceScore: number;
  probableCause: string;
  correlatedSignals: Array<{ signalType: string; summary: string; severity: string }>;
  recommendation: string;
  analyzedAt: string;
}

export interface CnappFindingRecord {
  systemSlug: string;
  containerName: string;
  controlId: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  title: string;
  remediation: string;
  passed: boolean;
}

export interface CnappScanSummary {
  available: boolean;
  scannedAt: string | null;
  overallScore: number;
  containersChecked: number;
  passedChecks: number;
  failedChecks: number;
  findings: CnappFindingRecord[];
}

function classifyDoraTier(deploysPerWeek: number, cfrPct: number, mttrSec: number | null): DoraTier {
  const mttrH = mttrSec !== null ? mttrSec / 3600 : 0.5;
  if (deploysPerWeek >= 7 && cfrPct <= 5 && mttrH <= 1) return "Elite";
  if (deploysPerWeek >= 1 && cfrPct <= 15 && mttrH <= 24) return "High";
  if (deploysPerWeek >= 0.25 && cfrPct <= 30) return "Medium";
  return "Low";
}

export async function syncAndGetDoraScorecard(): Promise<{
  available: boolean;
  overall: DoraSystemScorecard;
  bySystem: DoraSystemScorecard[];
}> {
  if (!pool) {
    return {
      available: false,
      overall: { systemSlug: "all", deployments30d: 0, failedDeployments30d: 0, deploysPerWeek: 0, avgLeadTimeSec: 0, changeFailureRatePct: 0, avgMttrSec: null, tier: "Low" },
      bySystem: []
    };
  }

  const agentRes = await callOpsAgent<{
    deployments?: Array<{
      deploymentUuid: string;
      systemSlug: string;
      environment: string;
      commitSha: string;
      status: string;
      createdAt: string;
      updatedAt: string;
    }>;
  }>("/v1/ops/dora-deployments", { timeoutMs: 8000 });

  if (agentRes.available && agentRes.data?.deployments) {
    for (const d of agentRes.data.deployments) {
      if (!d.deploymentUuid) continue;
      const createdMs = Date.parse(d.createdAt);
      const updatedMs = Date.parse(d.updatedAt);
      const leadSec = Number.isFinite(createdMs) && Number.isFinite(updatedMs) && updatedMs >= createdMs
        ? Math.round((updatedMs - createdMs) / 1000)
        : 90;
      const deployedIso = Number.isFinite(updatedMs) ? new Date(updatedMs).toISOString() : new Date().toISOString();
      await pool.query(
        `INSERT INTO dora_deployment_events (system_slug, environment, commit_sha, deployment_uuid, status, lead_time_seconds, deployed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (deployment_uuid) DO UPDATE SET
           system_slug = EXCLUDED.system_slug,
           environment = EXCLUDED.environment,
           commit_sha = EXCLUDED.commit_sha,
           status = EXCLUDED.status,
           lead_time_seconds = EXCLUDED.lead_time_seconds`,
        [d.systemSlug, d.environment === "staging" ? "staging" : "production", d.commitSha, d.deploymentUuid, d.status, leadSec, deployedIso]
      );
    }
  }

  const [depRes, incRes] = await Promise.all([
    pool.query(`
      SELECT system_slug,
             COUNT(*) AS total,
             COUNT(*) FILTER (WHERE status = 'failed') AS failed,
             ROUND(AVG(COALESCE(lead_time_seconds, 90)))::INTEGER AS avg_lead
      FROM dora_deployment_events
      WHERE deployed_at >= NOW() - INTERVAL '30 days'
      GROUP BY system_slug
      ORDER BY total DESC
    `),
    pool.query(`
      SELECT system_slug, ROUND(AVG(mttr_seconds))::INTEGER AS avg_mttr
      FROM incidents
      WHERE opened_at >= NOW() - INTERVAL '30 days' AND mttr_seconds IS NOT NULL
      GROUP BY system_slug
    `)
  ]);

  const mttrMap = new Map<string, number>();
  for (const r of incRes.rows) {
    if (r.avg_mttr !== null) mttrMap.set(String(r.system_slug), Number(r.avg_mttr));
  }

  let totalDeploys = 0;
  let totalFailed = 0;
  let leadSum = 0;
  const bySystem: DoraSystemScorecard[] = depRes.rows.map((r: Record<string, unknown>) => {
    const slug = String(r.system_slug);
    const total = Number(r.total || 0);
    const failed = Number(r.failed || 0);
    const avgLead = Number(r.avg_lead || 0);
    const perWeek = Number((total / 4.28).toFixed(2));
    const cfr = total > 0 ? Number(((failed / total) * 100).toFixed(1)) : 0;
    const mttr = mttrMap.get(slug) ?? null;
    totalDeploys += total;
    totalFailed += failed;
    leadSum += avgLead * total;
    return {
      systemSlug: slug,
      deployments30d: total,
      failedDeployments30d: failed,
      deploysPerWeek: perWeek,
      avgLeadTimeSec: avgLead,
      changeFailureRatePct: cfr,
      avgMttrSec: mttr,
      tier: classifyDoraTier(perWeek, cfr, mttr)
    };
  });

  const overallPerWeek = Number((totalDeploys / 4.28).toFixed(2));
  const overallCfr = totalDeploys > 0 ? Number(((totalFailed / totalDeploys) * 100).toFixed(1)) : 0;
  const overallLead = totalDeploys > 0 ? Math.round(leadSum / totalDeploys) : 0;
  const allMttrs = Array.from(mttrMap.values());
  const overallMttr = allMttrs.length ? Math.round(allMttrs.reduce((a, b) => a + b, 0) / allMttrs.length) : null;

  return {
    available: true,
    overall: {
      systemSlug: "all",
      deployments30d: totalDeploys,
      failedDeployments30d: totalFailed,
      deploysPerWeek: overallPerWeek,
      avgLeadTimeSec: overallLead,
      changeFailureRatePct: overallCfr,
      avgMttrSec: overallMttr,
      tier: classifyDoraTier(overallPerWeek, overallCfr, overallMttr)
    },
    bySystem
  };
}

export async function runCausalRca(): Promise<RcaAnalysisRecord[]> {
  if (!pool) return [];
  const [incRes, depRes, overview] = await Promise.all([
    pool.query(`SELECT id, system_slug, title, severity, source, opened_at FROM incidents WHERE status <> 'resolved' ORDER BY opened_at DESC LIMIT 20`),
    pool.query(`SELECT system_slug, commit_sha, status, deployed_at FROM dora_deployment_events WHERE deployed_at >= NOW() - INTERVAL '24 hours' ORDER BY deployed_at DESC`),
    getObservabilityOverview() as Promise<{ systems?: Array<{ slug: string; status?: string; cpuPct?: number; memPct?: number; httpErrorRatePercent?: number; unhealthyContainers?: number }> }>
  ]);

  const sysMap = new Map((overview.systems || []).map((s) => [s.slug, s]));
  const recentDeploysBySys = new Map<string, { commitSha: string; status: string; deployedAt: string }>();
  for (const d of depRes.rows) {
    const slug = String(d.system_slug);
    if (!recentDeploysBySys.has(slug)) {
      recentDeploysBySys.set(slug, {
        commitSha: String(d.commit_sha || "").slice(0, 8),
        status: String(d.status),
        deployedAt: new Date(String(d.deployed_at)).toISOString()
      });
    }
  }

  for (const inc of incRes.rows) {
    const incId = Number(inc.id);
    const slug = String(inc.system_slug);
    const sys = sysMap.get(slug);
    const dep = recentDeploysBySys.get(slug);
    const signals: Array<{ signalType: string; summary: string; severity: string }> = [];
    let score = 45;
    let cause = "Degradação operacional / Indisponibilidade de endpoint";
    let rec = "Inspecionar logs no Loki e executar runbook padrão de triagem.";

    if (dep) {
      signals.push({ signalType: "deploy_coolify", summary: `Deploy recente (${dep.commitSha}, status=${dep.status}) em ${dep.deployedAt.slice(0, 16)}`, severity: dep.status === "failed" ? "high" : "medium" });
      score += dep.status === "failed" ? 30 : 20;
      cause = "Regressão ou falha pós-deploy recente no Coolify";
      rec = `Comparar diff do commit ${dep.commitSha} e avaliar rollback imediato no Coolify.`;
    }
    if (sys && (sys.memPct ?? 0) >= 85) {
      signals.push({ signalType: "memory_pressure", summary: `Uso elevado de memória (${(sys.memPct ?? 0).toFixed(1)}%)`, severity: "high" });
      score += 20;
      cause = "Pressão de memória / Risco de OOM Kill";
      rec = "Ajustar teto cgroup em Memoria Server 1 e verificar vazamento de heap.";
    }
    if (sys && (sys.httpErrorRatePercent ?? 0) >= 2) {
      signals.push({ signalType: "http_5xx", summary: `Taxa de erro HTTP ${(sys.httpErrorRatePercent ?? 0).toFixed(2)}%`, severity: "high" });
      score += 15;
    }
    if (sys && (sys.unhealthyContainers ?? 0) > 0) {
      signals.push({ signalType: "container_unhealthy", summary: `${sys.unhealthyContainers} container(s) unhealthy`, severity: "high" });
      score += 15;
    }

    const finalScore = Math.min(99, score);
    await pool.query(
      `INSERT INTO aiops_rca_analyses (incident_id, system_slug, confidence_score, probable_cause, correlated_signals, recommendation)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [incId, slug, finalScore, cause, JSON.stringify(signals), rec]
    );
  }

  return listRecentRca();
}

export async function listRecentRca(limit = 20): Promise<RcaAnalysisRecord[]> {
  if (!pool) return [];
  const res = await pool.query(
    `SELECT DISTINCT ON (COALESCE(incident_id::text, system_slug))
            id, incident_id, system_slug, confidence_score, probable_cause, correlated_signals, recommendation, analyzed_at
     FROM aiops_rca_analyses
     ORDER BY COALESCE(incident_id::text, system_slug), analyzed_at DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    incidentId: r.incident_id !== null ? Number(r.incident_id) : null,
    systemSlug: String(r.system_slug),
    confidenceScore: Number(r.confidence_score),
    probableCause: String(r.probable_cause),
    correlatedSignals: Array.isArray(r.correlated_signals) ? r.correlated_signals : [],
    recommendation: String(r.recommendation),
    analyzedAt: new Date(String(r.analyzed_at)).toISOString()
  }));
}

export async function runCnappPostureScan(): Promise<CnappScanSummary> {
  const res = await callOpsAgent<{
    available?: boolean;
    scannedAt?: string;
    overallScore?: number;
    containersChecked?: number;
    passedChecks?: number;
    failedChecks?: number;
    findings?: CnappFindingRecord[];
  }>("/v1/ops/cnapp-posture", { timeoutMs: 15000 });

  if (!res.available || !res.data) {
    return { available: false, scannedAt: null, overallScore: 0, containersChecked: 0, passedChecks: 0, failedChecks: 0, findings: [] };
  }

  const data = res.data;
  const findings = data.findings || [];
  if (pool) {
    const scanIns = await pool.query(
      `INSERT INTO cnapp_posture_scans (overall_score, containers_checked, passed_checks, failed_checks)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [data.overallScore ?? 0, data.containersChecked ?? 0, data.passedChecks ?? 0, data.failedChecks ?? 0]
    );
    const scanId = Number(scanIns.rows[0].id);
    for (const f of findings.slice(0, 200)) {
      await pool.query(
        `INSERT INTO cnapp_posture_findings (scan_id, system_slug, container_name, control_id, severity, title, remediation, passed)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [scanId, f.systemSlug, f.containerName, f.controlId, f.severity, f.title, f.remediation, f.passed]
      );
    }
  }

  return {
    available: true,
    scannedAt: data.scannedAt || new Date().toISOString(),
    overallScore: data.overallScore ?? 0,
    containersChecked: data.containersChecked ?? 0,
    passedChecks: data.passedChecks ?? 0,
    failedChecks: data.failedChecks ?? 0,
    findings
  };
}

export async function getLatestCnappPosture(): Promise<CnappScanSummary> {
  if (!pool) {
    return { available: false, scannedAt: null, overallScore: 0, containersChecked: 0, passedChecks: 0, failedChecks: 0, findings: [] };
  }
  const scanRes = await pool.query(`SELECT * FROM cnapp_posture_scans ORDER BY scanned_at DESC LIMIT 1`);
  if (!scanRes.rowCount) {
    return runCnappPostureScan();
  }
  const s = scanRes.rows[0];
  const fRes = await pool.query(
    `SELECT system_slug, container_name, control_id, severity, title, remediation, passed
     FROM cnapp_posture_findings WHERE scan_id = $1 ORDER BY id ASC LIMIT 250`,
    [s.id]
  );
  return {
    available: true,
    scannedAt: new Date(String(s.scanned_at)).toISOString(),
    overallScore: Number(s.overall_score),
    containersChecked: Number(s.containers_checked),
    passedChecks: Number(s.passed_checks),
    failedChecks: Number(s.failed_checks),
    findings: fRes.rows.map((r: Record<string, unknown>) => ({
      systemSlug: String(r.system_slug),
      containerName: String(r.container_name),
      controlId: String(r.control_id),
      severity: r.severity as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
      title: String(r.title),
      remediation: String(r.remediation),
      passed: Boolean(r.passed)
    }))
  };
}
