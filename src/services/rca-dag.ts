import { createHash } from "node:crypto";
import { z } from "zod";
import { pool } from "../db/index.js";
import { computeBubbleUpRanking, type BubbleUpRankedItem, type DimensionObservation } from "./bubbleup.js";
import { getSystemEgressPolicy, ReadOnlyMcpRegistry } from "./egress-mcp-guard.js";
import { MultiProviderModelRouter } from "./model-router.js";
import { normalizeCanonicalSystemSlug } from "./observability.js";
import { scrubText } from "./privacy-scrubber.js";
import { hashPayload } from "./query-guard.js";

const LlmClaimSynthesisSchema = z.object({
  statement: z.string().min(10).max(160),
  confidence: z.number().min(0).max(1),
  cited_evidence_ids: z.array(z.string().min(8)).min(1),
  recommendation: z.string().min(10).max(400)
});

export type EvidenceKind =
  | "prometheus_probe"
  | "loki_logs"
  | "deploy_marker"
  | "git_diff"
  | "rum_error"
  | "bubbleup_cohort"
  | "ebpf_alert"
  | "qdrant_drift"
  | "llm_telemetry";

export type RcaVerdictStatus = "confirmed" | "probable" | "inconclusive";

export interface EvidenceArtifact {
  evidenceId: string;
  incidentId: number;
  systemSlug: string;
  kind: EvidenceKind;
  sourceAgent: string;
  originKey: string;
  summary: string;
  payloadHash: string;
  rawReference: Record<string, unknown>;
}

export interface CandidateCausalClaim {
  statement: string;
  rawConfidence: number; // 0.0 to 1.0
  citedEvidenceIds: string[];
  requiresDeployConfirmation?: boolean;
  recommendation: string;
}

export interface ValidatedRcaSynthesis {
  verdictStatus: RcaVerdictStatus;
  confidencePercent: number; // 0 to 99 (<= 84 for single independent source; 0 when inconclusive)
  probableCause: string;
  recommendation: string;
  citedEvidenceIds: string[];
  independentSourcesCount: number;
  hypotheses: Array<{
    statement: string;
    confidencePercent: number;
    verdictStatus: RcaVerdictStatus;
    citedEvidenceIds: string[];
  }>;
  inconclusiveReason?: string;
}

/**
 * Generates a deterministic UUID v4-shaped identifier from `(incidentId, originKey, payloadHash)`
 * so re-running or resuming the DAG yields stable, idempotent `evidence_id` references (E13).
 */
export function deterministicEvidenceUuid(incidentId: number, originKey: string, payloadHash: string): string {
  const hex = createHash("sha256")
    .update(`evidence:${incidentId}:${originKey}:${payloadHash}`, "utf8")
    .digest("hex")
    .slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function buildEvidenceArtifact(input: {
  incidentId: number;
  systemSlug: string;
  kind: EvidenceKind;
  sourceAgent: string;
  originKey: string;
  summary: string;
  rawReference: Record<string, unknown>;
}): EvidenceArtifact {
  const slug = normalizeCanonicalSystemSlug(input.systemSlug);
  const cleanSummary = scrubText(input.summary).slice(0, 400);
  const pHash = hashPayload(input.rawReference);
  const evidenceId = deterministicEvidenceUuid(input.incidentId, input.originKey, pHash);

  return {
    evidenceId,
    incidentId: input.incidentId,
    systemSlug: slug,
    kind: input.kind,
    sourceAgent: input.sourceAgent,
    originKey: input.originKey.slice(0, 160),
    summary: cleanSummary,
    payloadHash: pHash,
    rawReference: input.rawReference
  };
}

/**
 * Enforces Observability-V2 E13 & E14 anti-hallucination invariants:
 * 1. Every `cited_evidence_id` MUST exist in the store AND belong to `incidentId` (cross-incident or unknown IDs throw).
 * 2. Duplicate copies of the same `(originKey)` or `(payloadHash)` count ONLY ONCE as an independent source.
 * 3. Single independent evidence source caps confidence strictly at `84%` (`probable`).
 * 4. Deploy regression claims WITHOUT a `deploy_marker` evidence artifact CANNOT be marked `confirmed` (capped at `probable` <= 84%).
 * 5. Empty claims or zero valid evidence yields `verdictStatus = 'inconclusive'` and `confidencePercent = 0` (never arbitrary 45%).
 */
export function validateAndCalibrateClaims(
  incidentId: number,
  evidenceStore: EvidenceArtifact[],
  claims: CandidateCausalClaim[],
  inconclusiveReason = "Evidências insuficientes ou ausentes na janela do incidente."
): ValidatedRcaSynthesis {
  const byId = new Map<string, EvidenceArtifact>();
  for (const ev of evidenceStore) {
    byId.set(ev.evidenceId, ev);
  }

  if (!claims.length || !evidenceStore.length) {
    return {
      verdictStatus: "inconclusive",
      confidencePercent: 0,
      probableCause: `Diagnóstico inconclusivo: ${inconclusiveReason}`,
      recommendation: "Coletar amostras adicionais de sondas/logs ou aguardar próxima janela de avaliação antes de intervir.",
      citedEvidenceIds: [],
      independentSourcesCount: 0,
      hypotheses: [],
      inconclusiveReason
    };
  }

  const evaluatedHypotheses: Array<{
    statement: string;
    recommendation: string;
    confidencePercent: number;
    verdictStatus: RcaVerdictStatus;
    citedEvidenceIds: string[];
    independentCount: number;
  }> = [];

  for (const claim of claims) {
    if (!claim.citedEvidenceIds.length) {
      throw new Error("EvidenceValidator rejected: claim must cite at least 1 evidence_id");
    }

    const uniqueCitedIds = Array.from(new Set(claim.citedEvidenceIds));
    const independentOrigins = new Set<string>();
    const independentHashes = new Set<string>();
    let hasDeployMarker = false;

    for (const cid of uniqueCitedIds) {
      const artifact = byId.get(cid);
      if (!artifact) {
        throw new Error(`EvidenceValidator rejected: unknown evidence_id '${cid}'`);
      }
      if (artifact.incidentId !== incidentId) {
        throw new Error(
          `EvidenceValidator rejected: cross-incident evidence_id '${cid}' belongs to INC #${artifact.incidentId}, not INC #${incidentId}`
        );
      }
      if (artifact.kind === "deploy_marker") hasDeployMarker = true;
      // Deduplicate by originKey AND payloadHash so two copies of the same origin count once (E13)
      const originRoot = artifact.originKey.split("#")[0];
      if (!independentHashes.has(artifact.payloadHash)) {
        independentHashes.add(artifact.payloadHash);
        independentOrigins.add(originRoot);
      }
    }

    const independentCount = independentOrigins.size;
    const boundedRawPct = Math.max(1, Math.min(99, Math.round(claim.rawConfidence * 100)));

    let calibratedPct = boundedRawPct;
    let verdict: RcaVerdictStatus = "probable";

    if (independentCount === 0) {
      verdict = "inconclusive";
      calibratedPct = 0;
    } else if (independentCount === 1) {
      // Rule 5 / core_agents.py: single evidence strictly capped at 84%
      calibratedPct = Math.min(boundedRawPct, 84);
      verdict = "probable";
    } else {
      // 2+ independent sources: check E14 deploy confirmation invariant
      if (claim.requiresDeployConfirmation && !hasDeployMarker) {
        calibratedPct = Math.min(boundedRawPct, 84);
        verdict = "probable";
      } else {
        calibratedPct = Math.min(98, Math.max(85, boundedRawPct));
        verdict = "confirmed";
      }
    }

    evaluatedHypotheses.push({
      statement: scrubText(claim.statement).slice(0, 160),
      recommendation: scrubText(claim.recommendation).slice(0, 400),
      confidencePercent: calibratedPct,
      verdictStatus: verdict,
      citedEvidenceIds: uniqueCitedIds,
      independentCount
    });
  }

  evaluatedHypotheses.sort((a, b) => b.confidencePercent - a.confidencePercent);
  const top = evaluatedHypotheses[0];

  if (!top || top.verdictStatus === "inconclusive") {
    return {
      verdictStatus: "inconclusive",
      confidencePercent: 0,
      probableCause: `Diagnóstico inconclusivo: ${inconclusiveReason}`,
      recommendation: "Monitorar evolução das sondas e logs sem aplicar rollback especulativo.",
      citedEvidenceIds: [],
      independentSourcesCount: 0,
      hypotheses: [],
      inconclusiveReason
    };
  }

  return {
    verdictStatus: top.verdictStatus,
    confidencePercent: top.confidencePercent,
    probableCause: top.statement,
    recommendation: top.recommendation,
    citedEvidenceIds: top.citedEvidenceIds,
    independentSourcesCount: top.independentCount,
    hypotheses: evaluatedHypotheses.map((h) => ({
      statement: h.statement,
      confidencePercent: h.confidencePercent,
      verdictStatus: h.verdictStatus,
      citedEvidenceIds: h.citedEvidenceIds
    }))
  };
}

/**
 * Executes the deterministic, checkpointed Causal RCA DAG for open incidents against real PostgreSQL + Probe + Deploy + RUM + eBPF signals.
 */
export async function executeIncidentRcaDag(input: {
  incident: { id: number; systemSlug: string; title: string; severity: string; source: string; openedAt: string };
  probes: Array<{ system?: string | null; up: boolean; instance: string; httpStatus: number | null; latencyMs?: number | null }>;
}): Promise<{
  synthesis: ValidatedRcaSynthesis;
  artifacts: EvidenceArtifact[];
  bubbleupRanking: BubbleUpRankedItem[];
  correlatedSignals: Array<{ signalType: string; summary: string; severity: string }>;
}> {
  const incId = input.incident.id;
  const slug = normalizeCanonicalSystemSlug(input.incident.systemSlug);
  const artifacts: EvidenceArtifact[] = [];
  const signals: Array<{ signalType: string; summary: string; severity: string }> = [];
  let bubbleupRanking: BubbleUpRankedItem[] = [];

  // Load existing checkpoints & persisted artifacts for this incident (E13 resume support)
  const completedSteps = new Set<string>();
  if (pool) {
    const [ckptRes, evRes] = await Promise.all([
      pool.query<{ step_name: string }>(
        `SELECT step_name FROM incident_dag_checkpoints WHERE incident_id = $1 AND status = 'completed'`,
        [incId]
      ),
      pool.query<{
        evidence_id: string;
        kind: EvidenceKind;
        source_agent: string;
        origin_key: string;
        summary: string;
        payload_hash: string;
        raw_reference: Record<string, unknown>;
      }>(
        `SELECT evidence_id, kind, source_agent, origin_key, summary, payload_hash, raw_reference
         FROM incident_evidence_artifacts WHERE incident_id = $1 ORDER BY created_at ASC`,
        [incId]
      )
    ]);
    for (const r of ckptRes.rows) completedSteps.add(r.step_name);
    for (const e of evRes.rows) {
      artifacts.push({
        evidenceId: e.evidence_id,
        incidentId: incId,
        systemSlug: slug,
        kind: e.kind,
        sourceAgent: e.source_agent,
        originKey: e.origin_key,
        summary: e.summary,
        payloadHash: e.payload_hash,
        rawReference: e.raw_reference || {}
      });
    }
  }

  const persistStepArtifacts = async (stepName: string, newArts: EvidenceArtifact[]) => {
    if (!pool) return;
    for (const art of newArts) {
      await pool.query(
        `INSERT INTO incident_evidence_artifacts
           (evidence_id, incident_id, system_slug, kind, source_agent, origin_key, summary, payload_hash, raw_reference)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         ON CONFLICT (incident_id, origin_key, payload_hash) DO NOTHING`,
        [
          art.evidenceId,
          art.incidentId,
          art.systemSlug,
          art.kind,
          art.sourceAgent,
          art.originKey,
          art.summary,
          art.payloadHash,
          JSON.stringify(art.rawReference)
        ]
      );
    }
    await pool.query(
      `INSERT INTO incident_dag_checkpoints (incident_id, step_name, status, evidence_ids, output_hash, tokens_used)
       VALUES ($1, $2, 'completed', $3::jsonb, $4, 0)
       ON CONFLICT (incident_id, step_name) DO UPDATE SET
         evidence_ids = EXCLUDED.evidence_ids,
         output_hash = EXCLUDED.output_hash,
         completed_at = NOW()`,
      [incId, stepName, JSON.stringify(newArts.map((a) => a.evidenceId)), hashPayload(newArts.map((a) => a.payloadHash))]
    );
  };

  // STEP 1: Live Blackbox Probes & Active SLO Burn Rate
  const sysProbes = input.probes.filter((p) => p.system === slug);
  const downProbes = sysProbes.filter((p) => !p.up);
  if (downProbes.length > 0) {
    const evProbe = buildEvidenceArtifact({
      incidentId: incId,
      systemSlug: slug,
      kind: "prometheus_probe",
      sourceAgent: "telemetry_agent",
      originKey: `prometheus:blackbox:${slug}`,
      summary: `${downProbes.length}/${sysProbes.length} sonda(s) Blackbox DOWN: ${downProbes.slice(0, 3).map((p) => p.instance).join(", ")}`,
      rawReference: {
        downCount: downProbes.length,
        totalProbes: sysProbes.length,
        instances: downProbes.slice(0, 5).map((p) => ({ instance: p.instance, httpStatus: p.httpStatus }))
      }
    });
    if (!artifacts.some((a) => a.evidenceId === evProbe.evidenceId)) {
      artifacts.push(evProbe);
      await persistStepArtifacts("telemetry_probes", [evProbe]);
    }
  }

  if (pool) {
    // Active SLO fast burn check in last 30 minutes
    const burnRes = await pool.query<{ burn_rate_1h: string; sli_current_percent: string; evaluated_at: string }>(
      `SELECT e.burn_rate_1h, e.sli_current_percent, e.evaluated_at
       FROM slo_evaluations e
       JOIN service_slos s ON s.id = e.slo_id
       WHERE s.system_slug = $1 AND e.evaluated_at >= NOW() - INTERVAL '30 minutes' AND e.burn_rate_1h >= 2.0
       ORDER BY e.evaluated_at DESC LIMIT 1`,
      [slug]
    );
    if (burnRes.rowCount) {
      const b = burnRes.rows[0];
      const evBurn = buildEvidenceArtifact({
        incidentId: incId,
        systemSlug: slug,
        kind: "prometheus_probe",
        sourceAgent: "telemetry_agent",
        originKey: `slo:burn:${slug}`,
        summary: `Queima ativa de Error Budget (burn_rate_1h=${b.burn_rate_1h}x, SLI=${Number(b.sli_current_percent).toFixed(2)}%)`,
        rawReference: { burnRate1h: Number(b.burn_rate_1h), sliPercent: Number(b.sli_current_percent) }
      });
      if (!artifacts.some((a) => a.evidenceId === evBurn.evidenceId)) {
        artifacts.push(evBurn);
        await persistStepArtifacts("slo_burn_telemetry", [evBurn]);
      }
    }

    // STEP 2: Deploy Markers, Git Diff (`changed_files`) & Pre/Post Deploy BubbleUp Rate Comparison (E08 / E14)
    if (!completedSteps.has("deploy_archaeology")) {
      const depRes = await pool.query<{
        commit_sha: string;
        status: string;
        deployed_at: string;
        author: string;
        branch: string;
        changed_files: string[];
      }>(
        `SELECT commit_sha, status, deployed_at, author, branch, changed_files
         FROM dora_deployment_events
         WHERE system_slug = $1 AND deployed_at >= NOW() - INTERVAL '24 hours'
         ORDER BY deployed_at DESC LIMIT 2`,
        [slug]
      );

      const stepArts: EvidenceArtifact[] = [];
      if (depRes.rowCount) {
        const latestDep = depRes.rows[0];
        const shortSha = String(latestDep.commit_sha || "").slice(0, 10);
        const evDep = buildEvidenceArtifact({
          incidentId: incId,
          systemSlug: slug,
          kind: "deploy_marker",
          sourceAgent: "code_agent",
          originKey: `deploy:marker:${slug}:${shortSha}`,
          summary: `Deploy ${shortSha} (status=${latestDep.status}${latestDep.author ? ", autor=" + latestDep.author : ""}) em ${new Date(String(latestDep.deployed_at)).toISOString().slice(0, 16)}Z`,
          rawReference: {
            commitSha: latestDep.commit_sha,
            status: latestDep.status,
            author: latestDep.author || "",
            branch: latestDep.branch || "",
            deployedAt: new Date(String(latestDep.deployed_at)).toISOString()
          }
        });
        stepArts.push(evDep);

        const changedFiles = Array.isArray(latestDep.changed_files) ? latestDep.changed_files : [];
        if (changedFiles.length > 0) {
          // Recorded separately from deploy query as required by E14 ("Registrar consulta e diff separadamente")
          const evDiff = buildEvidenceArtifact({
            incidentId: incId,
            systemSlug: slug,
            kind: "git_diff",
            sourceAgent: "code_agent",
            originKey: `git:diff:${slug}:${shortSha}`,
            summary: `Diff do commit ${shortSha} alterou ${changedFiles.length} arquivo(s): ${changedFiles.slice(0, 4).join(", ")}`,
            rawReference: { commitSha: latestDep.commit_sha, changedFiles: changedFiles.slice(0, 25) }
          });
          stepArts.push(evDiff);
        } else if (/^[0-9a-f]{7,40}$/i.test(String(latestDep.commit_sha || ""))) {
          // Attempt read-only MCP GitHub diff lookup for authorized system repository (E12 / core_agents.py)
          const repoRes = await pool.query<{ repo_full_name: string }>(
            `SELECT repo_full_name FROM git_repositories WHERE system_slug = $1 ORDER BY id ASC LIMIT 1`,
            [slug]
          );
          const repoFullName = repoRes.rows[0]?.repo_full_name;
          if (repoFullName) {
            try {
              const mcp = new ReadOnlyMcpRegistry({ allowedRepos: [repoFullName] });
              const diffRes = await mcp.invoke({
                toolName: "github.get_commit_diff",
                rawArgs: { repo_url: `https://github.com/${repoFullName}`, commit_sha: latestDep.commit_sha },
                systemSlug: slug,
                incidentId: String(incId)
              });
              const files = Array.isArray(diffRes.payload.files) ? diffRes.payload.files : [];
              stepArts.push(
                buildEvidenceArtifact({
                  incidentId: incId,
                  systemSlug: slug,
                  kind: "git_diff",
                  sourceAgent: "code_agent",
                  originKey: `git:mcp_diff:${slug}:${shortSha}`,
                  summary: `MCP GitHub diff read-only (${repoFullName}@${shortSha}): ${files.length} arquivo(s) inspecionado(s)`,
                  rawReference: { repository: repoFullName, commitSha: latestDep.commit_sha, outputHash: diffRes.outputHash }
                })
              );
            } catch {
              // Offline / rate-limited / private repo without token: proceed deterministically without failing DAG
            }
          }
        }

        // Pre- vs Post-deploy SLO failure rate BubbleUp comparison
        const prePostRes = await pool.query<{
          pre_total: string;
          pre_bad: string;
          post_total: string;
          post_bad: string;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE e.evaluated_at < $2::timestamptz AND e.evaluated_at >= $2::timestamptz - INTERVAL '6 hours') AS pre_total,
             COUNT(*) FILTER (WHERE e.evaluated_at < $2::timestamptz AND e.evaluated_at >= $2::timestamptz - INTERVAL '6 hours' AND e.sli_current_percent < 99.9) AS pre_bad,
             COUNT(*) FILTER (WHERE e.evaluated_at >= $2::timestamptz) AS post_total,
             COUNT(*) FILTER (WHERE e.evaluated_at >= $2::timestamptz AND e.sli_current_percent < 99.9) AS post_bad
           FROM slo_evaluations e
           JOIN service_slos s ON s.id = e.slo_id
           WHERE s.system_slug = $1`,
          [slug, latestDep.deployed_at]
        );
        const pp = prePostRes.rows[0];
        if (pp && Number(pp.pre_total) >= 3 && Number(pp.post_total) >= 2 && Number(pp.post_bad) >= 1) {
          const obs: DimensionObservation[] = [
            {
              dimension: "commit_sha",
              value: shortSha || "latest",
              baselineMatching: Number(pp.pre_bad),
              baselineTotal: Number(pp.pre_total),
              affectedMatching: Number(pp.post_bad),
              affectedTotal: Number(pp.post_total)
            }
          ];
          const bup = computeBubbleUpRanking(obs, { minTotalSamples: 2, minAffectedSupport: 1 });
          if (bup.rankings.length) {
            bubbleupRanking = bup.rankings;
            const topB = bup.rankings[0];
            stepArts.push(
              buildEvidenceArtifact({
                incidentId: incId,
                systemSlug: slug,
                kind: "bubbleup_cohort",
                sourceAgent: "telemetry_agent",
                originKey: `bubbleup:deploy:${slug}:${shortSha}`,
                summary: `BubbleUp pós-deploy ${shortSha}: taxa de degradação subiu de ${(topB.baselineRate * 100).toFixed(1)}% para ${(topB.affectedRate * 100).toFixed(1)}% (lift=${topB.lift}x)`,
                rawReference: { topRanking: topB }
              })
            );
          }
        }
      }

      for (const a of stepArts) {
        if (!artifacts.some((x) => x.evidenceId === a.evidenceId)) artifacts.push(a);
      }
      if (stepArts.length) {
        await persistStepArtifacts("deploy_archaeology", stepArts);
      }
    }

    // STEP 3: Symbolicated RUM Errors & eBPF Runtime Alerts
    if (!completedSteps.has("runtime_rum_ebpf")) {
      const [rumErrRes, ebpfRes] = await Promise.all([
        pool.query<{
          error_fingerprint: string;
          error_type: string;
          message_scrubbed: string;
          route_path: string;
          release_sha: string;
          occurrences: string;
        }>(
          `SELECT error_fingerprint, error_type, message_scrubbed, route_path, release_sha, occurrences
           FROM rum_error_events
           WHERE system_slug = $1 AND last_seen_at >= NOW() - INTERVAL '6 hours'
           ORDER BY occurrences DESC LIMIT 3`,
          [slug]
        ),
        pool.query<{ rule_name: string; priority: string; container_name: string; cnt: string }>(
          `SELECT rule_name, priority, container_name, COUNT(*)::text AS cnt
           FROM ebpf_runtime_events
           WHERE system_slug = $1 AND acknowledged = FALSE AND occurred_at >= NOW() - INTERVAL '6 hours'
           GROUP BY rule_name, priority, container_name
           ORDER BY COUNT(*) DESC LIMIT 2`,
          [slug]
        )
      ]);

      const step3Arts: EvidenceArtifact[] = [];
      if (rumErrRes.rowCount) {
        const topErr = rumErrRes.rows[0];
        step3Arts.push(
          buildEvidenceArtifact({
            incidentId: incId,
            systemSlug: slug,
            kind: "rum_error",
            sourceAgent: "telemetry_agent",
            originKey: `rum:error:${slug}:${topErr.error_fingerprint}`,
            summary: `Exceção RUM (${topErr.occurrences}x em ${topErr.route_path}): ${topErr.error_type}: ${topErr.message_scrubbed.slice(0, 110)}`,
            rawReference: topErr as unknown as Record<string, unknown>
          })
        );
      }
      if (ebpfRes.rowCount) {
        const topSec = ebpfRes.rows[0];
        step3Arts.push(
          buildEvidenceArtifact({
            incidentId: incId,
            systemSlug: slug,
            kind: "ebpf_alert",
            sourceAgent: "security_agent",
            originKey: `ebpf:falco:${slug}:${topSec.rule_name}`,
            summary: `Alerta runtime eBPF/Falco (${topSec.priority}, ${topSec.cnt}x) em ${topSec.container_name}: ${topSec.rule_name}`,
            rawReference: topSec as unknown as Record<string, unknown>
          })
        );
      }

      for (const a of step3Arts) {
        if (!artifacts.some((x) => x.evidenceId === a.evidenceId)) artifacts.push(a);
      }
      if (step3Arts.length) {
        await persistStepArtifacts("runtime_rum_ebpf", step3Arts);
      }
    }
  }

  // Build correlatedSignals summary & candidate claims anchored strictly to collected EvidenceArtifact IDs
  for (const art of artifacts) {
    signals.push({
      signalType: art.kind,
      summary: `[${art.evidenceId.slice(0, 8)}] ${art.summary}`,
      severity: art.kind === "prometheus_probe" || art.kind === "ebpf_alert" ? "high" : "medium"
    });
  }

  const probeArts = artifacts.filter((a) => a.kind === "prometheus_probe");
  const deployArts = artifacts.filter((a) => a.kind === "deploy_marker" || a.kind === "git_diff" || a.kind === "bubbleup_cohort");
  const rumArts = artifacts.filter((a) => a.kind === "rum_error");
  const ebpfArts = artifacts.filter((a) => a.kind === "ebpf_alert");

  const candidateClaims: CandidateCausalClaim[] = [];

  if (deployArts.length > 0 && (probeArts.length > 0 || rumArts.length > 0)) {
    const cited = [...deployArts, ...probeArts, ...rumArts].map((a) => a.evidenceId);
    candidateClaims.push({
      statement: "Regressão pós-deploy correlacionada com degradação ativa de telemetria",
      rawConfidence: 0.92,
      citedEvidenceIds: cited,
      requiresDeployConfirmation: true,
      recommendation: "Inspecionar arquivos alterados no commit do deploy marker e acionar rollback para a imagem anterior no Coolify."
    });
  }

  if (probeArts.length > 0) {
    candidateClaims.push({
      statement: "Indisponibilidade ativa de endpoint ou queima rápida de SLO confirmada por sonda",
      rawConfidence: probeArts.length >= 2 ? 0.88 : 0.80,
      citedEvidenceIds: probeArts.map((a) => a.evidenceId),
      recommendation: "Verificar saúde dos containers do sistema, conexões de banco e logs recentes no Loki."
    });
  }

  if (rumArts.length > 0) {
    candidateClaims.push({
      statement: "Pico de exceções de aplicação/frontend capturado por telemetria RUM simbolicada",
      rawConfidence: 0.78,
      citedEvidenceIds: rumArts.map((a) => a.evidenceId),
      recommendation: "Analisar stack trace simbolicado pelo fingerprint de erro e corrigir rota afetada."
    });
  }

  if (ebpfArts.length > 0) {
    candidateClaims.push({
      statement: "Anomalia de execução em container detectada via eBPF/Falco durante janela do incidente",
      rawConfidence: 0.76,
      citedEvidenceIds: ebpfArts.map((a) => a.evidenceId),
      recommendation: "Isolar container sinalizado pelo Falco e auditar processos ativos no Container Inspector."
    });
  }

  if (deployArts.length > 0 && candidateClaims.length === 0) {
    candidateClaims.push({
      statement: "Mudança recente de release registrada na janela do incidente (sem sonda ativa DOWN no momento)",
      rawConfidence: 0.72,
      citedEvidenceIds: deployArts.map((a) => a.evidenceId),
      requiresDeployConfirmation: true,
      recommendation: "Conferir se a oscilação ocorreu apenas durante o rollover do container no deploy e encerrar incidente caso estável."
    });
  }

  // STEP 4: Optional Multi-Provider Model Router Synthesis (with Egress Guard + Privacy Scrubber + Transactional Budget Ledger)
  if (artifacts.length > 0 && !completedSteps.has("llm_causal_synthesis")) {
    try {
      const egressPolicy = await getSystemEgressPolicy(slug);
      const router = new MultiProviderModelRouter();
      const llmResp = await router.completeStructured({
        idempotencyPrefix: `rca-inc-${incId}-${artifacts.length}`,
        scopeKey: `system:${slug}`,
        systemSlug: slug,
        incidentId: incId,
        egressPolicy,
        tier: artifacts.length >= 2 ? "tier_2_reasoning" : "tier_1_fast",
        systemPrompt:
          "Você é um engenheiro Staff SRE analisando a causa raiz de um incidente em produção. " +
          "Sintetize a causa mais provável em português citando EXCLUSIVAMENTE IDs reais presentes em available_evidence_ids.",
        untrustedUserPayload: {
          incident_title: input.incident.title,
          system_slug: slug,
          available_evidence_ids: artifacts.map((a) => a.evidenceId),
          evidence_facts: artifacts.map((a) => ({
            evidence_id: a.evidenceId,
            kind: a.kind,
            summary: a.summary
          }))
        },
        responseSchema: LlmClaimSynthesisSchema,
        schemaDescriptionJson:
          '{"type":"object","required":["statement","confidence","cited_evidence_ids","recommendation"],"properties":{"statement":{"type":"string"},"confidence":{"type":"number"},"cited_evidence_ids":{"type":"array","items":{"type":"string"}},"recommendation":{"type":"string"}}}',
        maxOutputTokens: 450,
        allowDegradedFallback: true
      });

      if (!llmResp.degradedMode && llmResp.parsed) {
        const llmClaim: CandidateCausalClaim = {
          statement: llmResp.parsed.statement,
          rawConfidence: llmResp.parsed.confidence,
          citedEvidenceIds: llmResp.parsed.cited_evidence_ids,
          requiresDeployConfirmation: /deploy|commit|release|rollback/i.test(llmResp.parsed.statement),
          recommendation: llmResp.parsed.recommendation
        };
        // Validate strictly against EvidenceValidator before accepting; any hallucinated ID is rejected cleanly!
        validateAndCalibrateClaims(incId, artifacts, [llmClaim]);
        candidateClaims.unshift(llmClaim);
        if (pool) {
          await pool.query(
            `INSERT INTO incident_dag_checkpoints (incident_id, step_name, status, evidence_ids, output_hash, tokens_used)
             VALUES ($1, 'llm_causal_synthesis', 'completed', $2::jsonb, $3, $4)
             ON CONFLICT (incident_id, step_name) DO UPDATE SET tokens_used = EXCLUDED.tokens_used, completed_at = NOW()`,
            [
              incId,
              JSON.stringify(llmClaim.citedEvidenceIds),
              hashPayload(llmClaim),
              llmResp.totalTokens
            ]
          );
        }
      }
    } catch {
      // Never block deterministic RCA if LLM budget is exhausted or model hallucinates an invalid citation
    }
  }

  const synthesis = validateAndCalibrateClaims(
    incId,
    artifacts,
    candidateClaims,
    "Sondas 100% UP, burn rate zerado e sem regressão de deploy ou erro RUM ativo na janela atual."
  );

  return {
    synthesis,
    artifacts,
    bubbleupRanking,
    correlatedSignals: signals
  };
}
