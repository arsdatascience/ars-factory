export interface DimensionObservation {
  dimension: string;
  value: string;
  baselineMatching: number;
  baselineTotal: number;
  affectedMatching: number;
  affectedTotal: number;
}

export interface BubbleUpRankedItem {
  dimension: string;
  value: string;
  baselineRate: number;
  affectedRate: number;
  rateDelta: number;
  lift: number;
  zScore: number;
  pValue: number;
  qValue: number;
  affectedSupport: number;
  affectedTotal: number;
  significant: boolean;
}

export interface BubbleUpResult {
  status: "ranked" | "inconclusive";
  reason?: string;
  rankings: BubbleUpRankedItem[];
}

export interface BubbleUpOptions {
  minTotalSamples?: number;
  minAffectedSupport?: number;
  fdrAlpha?: number;
}

/**
 * Abramowitz & Stegun 7.1.26 complementary error function approximation (max error < 1.5e-7)
 * for exact two-tailed normal p-values without external math dependencies.
 */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2 - res;
}

function twoProportionZAndP(k0: number, n0: number, k1: number, n1: number): { z: number; p: number } {
  if (n0 <= 0 || n1 <= 0) return { z: 0, p: 1 };
  const p0 = k0 / n0;
  const p1 = k1 / n1;
  const pooled = (k0 + k1) / (n0 + n1);
  const denom = Math.sqrt(pooled * (1 - pooled) * (1 / n0 + 1 / n1));
  if (denom <= 1e-12) return { z: 0, p: 1 };
  const z = (p1 - p0) / denom;
  const p = Math.min(1, Math.max(0, erfc(Math.abs(z) / Math.SQRT2)));
  return { z, p };
}

/**
 * Compares baseline vs. affected cohorts across candidate dimensions using relative rates (NEVER raw counts),
 * Laplace-smoothed lift, minimum support gating, and Benjamini-Hochberg FDR multiple-testing correction (E08 / E14).
 */
export function computeBubbleUpRanking(
  observations: DimensionObservation[],
  options: BubbleUpOptions = {}
): BubbleUpResult {
  const minTotal = options.minTotalSamples ?? 10;
  const minSupport = options.minAffectedSupport ?? 2;
  const alpha = options.fdrAlpha ?? 0.05;

  if (!observations.length) {
    return { status: "inconclusive", reason: "no_observations", rankings: [] };
  }

  const eligible = observations.filter(
    (o) =>
      o.baselineTotal >= minTotal &&
      o.affectedTotal >= minTotal &&
      o.affectedMatching >= minSupport &&
      o.baselineMatching >= 0 &&
      o.baselineMatching <= o.baselineTotal &&
      o.affectedMatching <= o.affectedTotal
  );

  if (!eligible.length) {
    return { status: "inconclusive", reason: "insufficient_sample_support", rankings: [] };
  }

  const rawItems: BubbleUpRankedItem[] = eligible.map((o) => {
    const baseRate = o.baselineMatching / o.baselineTotal;
    const affRate = o.affectedMatching / o.affectedTotal;
    const delta = affRate - baseRate;
    // Laplace-smoothed lift prevents division-by-zero when baselineMatching === 0
    const smoothBase = (o.baselineMatching + 0.5) / (o.baselineTotal + 1);
    const smoothAff = (o.affectedMatching + 0.5) / (o.affectedTotal + 1);
    const lift = smoothAff / smoothBase;
    const { z, p } = twoProportionZAndP(o.baselineMatching, o.baselineTotal, o.affectedMatching, o.affectedTotal);

    return {
      dimension: o.dimension,
      value: o.value,
      baselineRate: Number(baseRate.toFixed(6)),
      affectedRate: Number(affRate.toFixed(6)),
      rateDelta: Number(delta.toFixed(6)),
      lift: Number(lift.toFixed(4)),
      zScore: Number(z.toFixed(4)),
      pValue: Number(p.toFixed(8)),
      qValue: 1,
      affectedSupport: o.affectedMatching,
      affectedTotal: o.affectedTotal,
      significant: false
    };
  });

  // Benjamini-Hochberg FDR adjustment across all tested hypotheses m
  const m = rawItems.length;
  const byP = [...rawItems].sort((a, b) => a.pValue - b.pValue);
  let prevQ = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1;
    const bh = Math.min(prevQ, (byP[i].pValue * m) / rank);
    prevQ = bh;
    byP[i].qValue = Number(Math.min(1, bh).toFixed(8));
    byP[i].significant = byP[i].rateDelta > 0 && byP[i].qValue <= alpha;
  }

  // Rank strictly by positive rate divergence & statistical lift (so 500/10,000 beats 1,000/1,000,000 — GAP-008)
  const sorted = byP
    .filter((item) => item.rateDelta > 0)
    .sort((a, b) => {
      if (a.significant !== b.significant) return a.significant ? -1 : 1;
      const scoreA = a.rateDelta * Math.log1p(Math.max(0, a.lift));
      const scoreB = b.rateDelta * Math.log1p(Math.max(0, b.lift));
      return scoreB - scoreA;
    });

  if (!sorted.length) {
    return { status: "inconclusive", reason: "no_positive_divergence", rankings: [] };
  }

  return {
    status: sorted.some((s) => s.significant) ? "ranked" : "inconclusive",
    ...(sorted.some((s) => s.significant) ? {} : { reason: "not_statistically_significant" }),
    rankings: sorted
  };
}

/**
 * Builds `DimensionObservation[]` from raw attribute records of baseline vs. affected cohorts.
 */
export function buildCohortObservationsFromRecords(
  baselineRecords: Array<Record<string, string | number | null | undefined>>,
  affectedRecords: Array<Record<string, string | number | null | undefined>>,
  dimensionKeys: string[]
): DimensionObservation[] {
  const n0 = baselineRecords.length;
  const n1 = affectedRecords.length;
  const observations: DimensionObservation[] = [];

  for (const dim of dimensionKeys) {
    const baseCounts = new Map<string, number>();
    const affCounts = new Map<string, number>();
    const values = new Set<string>();

    for (const r of baselineRecords) {
      const v = r[dim];
      if (v === null || v === undefined || v === "") continue;
      const sv = String(v);
      values.add(sv);
      baseCounts.set(sv, (baseCounts.get(sv) || 0) + 1);
    }
    for (const r of affectedRecords) {
      const v = r[dim];
      if (v === null || v === undefined || v === "") continue;
      const sv = String(v);
      values.add(sv);
      affCounts.set(sv, (affCounts.get(sv) || 0) + 1);
    }

    for (const val of values) {
      observations.push({
        dimension: dim,
        value: val,
        baselineMatching: baseCounts.get(val) || 0,
        baselineTotal: n0,
        affectedMatching: affCounts.get(val) || 0,
        affectedTotal: n1
      });
    }
  }

  return observations;
}

/**
 * Compares candidate versions/services by error RATE (`errors / totalRequests`) rather than raw error volume (E14 / GAP-008).
 * Guarantees e.g. B (`500 / 10_000 = 5%`) strictly outranks A (`1_000 / 1_000_000 = 0.1%`).
 */
export function rankCandidatesByErrorRate(
  candidates: Array<{
    key: string;
    errorsBefore: number;
    requestsBefore: number;
    errorsAfter: number;
    requestsAfter: number;
  }>,
  options: BubbleUpOptions = {}
): BubbleUpResult {
  const obs: DimensionObservation[] = candidates.map((c) => ({
    dimension: "release_candidate",
    value: c.key,
    baselineMatching: c.errorsBefore,
    baselineTotal: c.requestsBefore,
    affectedMatching: c.errorsAfter,
    affectedTotal: c.requestsAfter
  }));
  return computeBubbleUpRanking(obs, options);
}
