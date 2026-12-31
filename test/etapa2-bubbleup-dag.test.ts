import test from "node:test";
import assert from "node:assert/strict";
import {
  assertSafeReadOnlySql,
  canonicalSerialize,
  compileTelemetryQueryPlan,
  hashPayload
} from "../dist/services/query-guard.js";
import {
  buildCohortObservationsFromRecords,
  computeBubbleUpRanking,
  rankCandidatesByErrorRate
} from "../dist/services/bubbleup.js";
import {
  buildEvidenceArtifact,
  validateAndCalibrateClaims
} from "../dist/services/rca-dag.js";

test("Etapa 2: QueryGuard enforces allowed metrics/dimensions, UTC window, read-only SQL, and stable canonical hashes", () => {
  const planA = compileTelemetryQueryPlan({
    systemSlug: "contdigital",
    metric: "probe_success",
    dimensions: ["route_path", "status_code"],
    windowStartIso: "2026-12-31T10:00:00Z",
    windowEndIso: "2026-12-31T11:00:00Z"
  });
  const planB = compileTelemetryQueryPlan({
    systemSlug: "contdigital",
    metric: "probe_success",
    dimensions: ["status_code", "route_path"],
    windowStartIso: "2026-12-31T10:00:00.000Z",
    windowEndIso: "2026-12-31T11:00:00.000Z"
  });
  assert.equal(planA.planHash, planB.planHash);

  // Reject unauthorized metric, dimension, or inverted window
  assert.throws(() =>
    compileTelemetryQueryPlan({
      systemSlug: "contdigital",
      metric: "evil_metric",
      dimensions: ["route_path"],
      windowStartIso: "2026-12-31T10:00:00Z",
      windowEndIso: "2026-12-31T11:00:00Z"
    })
  );
  assert.throws(() =>
    compileTelemetryQueryPlan({
      systemSlug: "contdigital",
      metric: "probe_success",
      dimensions: ["secret_token"],
      windowStartIso: "2026-12-31T10:00:00Z",
      windowEndIso: "2026-12-31T11:00:00Z"
    })
  );
  assert.throws(() =>
    compileTelemetryQueryPlan({
      systemSlug: "contdigital",
      metric: "probe_success",
      dimensions: [],
      windowStartIso: "2026-12-31T12:00:00Z",
      windowEndIso: "2026-12-31T11:00:00Z"
    })
  );

  // SQL Guard blocks DDL/DML/stacked statements and enforces system_slug binding
  assert.ok(assertSafeReadOnlySql("SELECT count(*) FROM incidents WHERE system_slug = $1", "contdigital"));
  assert.throws(() => assertSafeReadOnlySql("SELECT 1; DROP TABLE incidents", "contdigital"));
  assert.throws(() => assertSafeReadOnlySql("DELETE FROM incidents WHERE system_slug = $1", "contdigital"));
  assert.throws(() => assertSafeReadOnlySql("SELECT count(*) FROM incidents", "contdigital"));

  // Canonical serialization normalizes key order, BigInt, Date, and non-finite floats
  const h1 = hashPayload({ b: 10n, a: new Date("2026-12-31T00:00:00Z"), bad: Number.NaN });
  const h2 = hashPayload({ a: "2026-12-31T00:00:00.000Z", bad: Number.POSITIVE_INFINITY, b: "10" });
  assert.equal(h1, h2);
  assert.ok(!canonicalSerialize({ x: Number.NaN }).includes("NaN"));
});

test("Etapa 2: BubbleUp ranks injected dimension first, ranks 500/10000 above 1000/1000000 by rate, and returns inconclusive on small samples", () => {
  // E08: Injected anomalous dimension (`route_path = /api/checkout`) leads ranking
  const baseline = Array.from({ length: 200 }, (_, i) => ({
    route_path: i % 2 === 0 ? "/api/health" : "/api/list",
    status_code: "200"
  }));
  const affected = [
    ...Array.from({ length: 140 }, () => ({ route_path: "/api/checkout", status_code: "500" })),
    ...Array.from({ length: 60 }, () => ({ route_path: "/api/health", status_code: "200" }))
  ];
  const obs = buildCohortObservationsFromRecords(baseline, affected, ["route_path", "status_code"]);
  const res = computeBubbleUpRanking(obs);
  assert.equal(res.status, "ranked");
  assert.ok(res.rankings.length >= 2);
  assert.ok(
    (res.rankings[0].dimension === "route_path" && res.rankings[0].value === "/api/checkout") ||
      (res.rankings[0].dimension === "status_code" && res.rankings[0].value === "500")
  );
  assert.equal(res.rankings[0].significant, true);

  // E14 / GAP-008: B with 500/10,000 (5% error rate) MUST outrank A with 1,000/1,000,000 (0.1% error rate)
  const rateCmp = rankCandidatesByErrorRate([
    { key: "service-A-high-volume", errorsBefore: 900, requestsBefore: 1_000_000, errorsAfter: 1_000, requestsAfter: 1_000_000 },
    { key: "service-B-high-rate", errorsBefore: 10, requestsBefore: 10_000, errorsAfter: 500, requestsAfter: 10_000 }
  ]);
  assert.equal(rateCmp.status, "ranked");
  assert.equal(rateCmp.rankings[0].value, "service-B-high-rate");

  // E08: Insufficient sample support returns inconclusive
  const tiny = computeBubbleUpRanking([
    { dimension: "route_path", value: "/x", baselineMatching: 0, baselineTotal: 3, affectedMatching: 1, affectedTotal: 3 }
  ]);
  assert.equal(tiny.status, "inconclusive");
});

test("Etapa 2: Evidence DAG validator rejects unknown/cross-incident IDs, deduplicates identical origins, caps single proof at 84%, and supports inconclusive", () => {
  const ev1 = buildEvidenceArtifact({
    incidentId: 101,
    systemSlug: "contdigital",
    kind: "prometheus_probe",
    sourceAgent: "telemetry_agent",
    originKey: "prometheus:blackbox:contdigital#copy1",
    summary: "Probe /health returned HTTP 502",
    rawReference: { status: 502 }
  });
  // Exact same origin root & payload hash -> must count ONCE, not twice!
  const ev1Duplicate = buildEvidenceArtifact({
    incidentId: 101,
    systemSlug: "contdigital",
    kind: "prometheus_probe",
    sourceAgent: "telemetry_agent",
    originKey: "prometheus:blackbox:contdigital#copy2",
    summary: "Probe /health returned HTTP 502 (duplicate)",
    rawReference: { status: 502 }
  });
  const evOtherIncident = buildEvidenceArtifact({
    incidentId: 999,
    systemSlug: "contdigital",
    kind: "deploy_marker",
    sourceAgent: "code_agent",
    originKey: "deploy:marker:contdigital:abc123",
    summary: "Deploy abc123",
    rawReference: { sha: "abc123" }
  });

  // 1. Unknown evidence_id rejected
  assert.throws(() =>
    validateAndCalibrateClaims(101, [ev1], [
      { statement: "Fake citation", rawConfidence: 0.9, citedEvidenceIds: ["00000000-0000-4000-a000-000000000000"], recommendation: "nop" }
    ])
  );

  // 2. Cross-incident evidence_id rejected
  assert.throws(() =>
    validateAndCalibrateClaims(101, [ev1, evOtherIncident], [
      { statement: "Cross incident citation", rawConfidence: 0.9, citedEvidenceIds: [evOtherIncident.evidenceId], recommendation: "nop" }
    ])
  );

  // 3. Two copies of same origin count ONCE -> single independent source capped at 84% (`probable`)
  const singleProof = validateAndCalibrateClaims(101, [ev1, ev1Duplicate], [
    {
      statement: "Endpoint /health unavailable",
      rawConfidence: 0.97,
      citedEvidenceIds: [ev1.evidenceId, ev1Duplicate.evidenceId],
      recommendation: "Inspect container"
    }
  ]);
  assert.equal(singleProof.independentSourcesCount, 1);
  assert.equal(singleProof.confidencePercent, 84);
  assert.equal(singleProof.verdictStatus, "probable");

  // 4. Deploy regression without deploy_marker evidence cannot be marked `confirmed` (E14)
  const evRum = buildEvidenceArtifact({
    incidentId: 101,
    systemSlug: "contdigital",
    kind: "rum_error",
    sourceAgent: "telemetry_agent",
    originKey: "rum:error:contdigital:fp1",
    summary: "TypeError on /checkout",
    rawReference: { fp: "fp1" }
  });
  const unconfirmedDeploy = validateAndCalibrateClaims(101, [ev1, evRum], [
    {
      statement: "Deploy regression suspected",
      rawConfidence: 0.95,
      citedEvidenceIds: [ev1.evidenceId, evRum.evidenceId],
      requiresDeployConfirmation: true,
      recommendation: "Check deploy"
    }
  ]);
  assert.equal(unconfirmedDeploy.verdictStatus, "probable");
  assert.ok(unconfirmedDeploy.confidencePercent <= 84);

  // 5. With deploy_marker + probe -> 2 independent sources -> `confirmed` >= 85%
  const evDeploy = buildEvidenceArtifact({
    incidentId: 101,
    systemSlug: "contdigital",
    kind: "deploy_marker",
    sourceAgent: "code_agent",
    originKey: "deploy:marker:contdigital:5e14ef9",
    summary: "Deploy 5e14ef9 finished",
    rawReference: { sha: "5e14ef9" }
  });
  const confirmed = validateAndCalibrateClaims(101, [ev1, evDeploy], [
    {
      statement: "Confirmed post-deploy regression",
      rawConfidence: 0.93,
      citedEvidenceIds: [ev1.evidenceId, evDeploy.evidenceId],
      requiresDeployConfirmation: true,
      recommendation: "Rollback 5e14ef9"
    }
  ]);
  assert.equal(confirmed.independentSourcesCount, 2);
  assert.equal(confirmed.verdictStatus, "confirmed");
  assert.equal(confirmed.confidencePercent, 93);

  // 6. Empty claims or zero evidence -> explicit `inconclusive` (0% confidence, never 45%)
  const inc = validateAndCalibrateClaims(101, [], []);
  assert.equal(inc.verdictStatus, "inconclusive");
  assert.equal(inc.confidencePercent, 0);
});
