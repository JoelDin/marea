import {
  FACTOR_IDS,
  type FactorId,
  type ScoringConfig,
  type SpeciesProfile,
  distributePoints,
} from '@marea/shared';
import { worstCase } from './factors.ts';

/** Suitability 0 to 1 per factor. null = its input is missing. A factor not listed belongs to another part. */
export type Suitabilities = Readonly<Partial<Record<FactorId, number | null>>>;
export interface Combined {
  /** 0 to 100, whole. */
  readonly score: number;
  /** Over all factors they add up to 100 - score. */
  readonly pointsLost: Readonly<Record<FactorId, number>>;
  /** Share of the weight that had data, 0 to 1. */
  readonly present: number;
  /** Every limiting factor under the threshold at some node in use. */
  readonly limiting: readonly FactorId[];
  readonly unknownLimits: readonly FactorId[];
}

/** Whether a factor nobody knows could be under the threshold for this species. When in doubt, yes. */
export function couldLimit(profile: SpeciesProfile, factor: FactorId, config: ScoringConfig): boolean {
  if (!config.limiter.factors.includes(factor)) return false;
  return factor !== 'seabed' || Math.min(...Object.values(profile.seabed.value)) < config.limiter.threshold;
}

/**
 * Section 5.1 and 5.2 of docs/ARCHITECTURE.md, written to be read. The kernel is a faster version of this and
 * must agree with it. `nodes` carry the factors that change with the sea, `ground` those of the place.
 */
export function combine(
  nodes: readonly { readonly weight: number; readonly factors: Suitabilities }[],
  ground: Suitabilities,
  profile: SpeciesProfile,
  config: ScoringConfig,
): Combined {
  const { threshold } = config.limiter;
  const weightOf = profile.weights.value;
  const parts = [...nodes.filter((n) => n.weight > 0), { weight: 1, factors: ground }];
  const loss = Object.fromEntries(FACTOR_IDS.map((f) => [f, 0])) as Record<FactorId, number>;
  const limiting = new Set<FactorId>();
  const unknown = new Set<FactorId>();
  let present = 0;
  /** Weight in the mean: what is known, and what is missing at its worst. */
  let total = 0;
  /** ln P of each part and the factor that set it. */
  const limits: { readonly lnP: number; readonly factor: FactorId | null }[] = [];

  for (const { weight, factors } of parts) {
    let lnP = 0;
    let worst: FactorId | null = null;
    for (const f of FACTOR_IDS) {
      const raw = factors[f];
      if (raw === undefined) continue;
      if (raw === null) {
        if (couldLimit(profile, f, config)) unknown.add(f);
        const worstValue = worstCase(profile, f, config);
        if (worstValue !== null) {
          total += weight * weightOf[f];
          loss[f] -= weight * weightOf[f] * Math.log(Math.max(worstValue, config.factorFloor));
        }
        continue;
      }
      const value = Math.max(raw, config.factorFloor);
      present += weight * weightOf[f];
      total += weight * weightOf[f];
      loss[f] -= weight * weightOf[f] * Math.log(value);
      if (config.limiter.factors.includes(f) && value < threshold) {
        limiting.add(f);
        const ln = Math.log(value / threshold);
        if (ln < lnP) [lnP, worst] = [ln, f];
      }
    }
    limits.push({ lnP: weight * lnP, factor: worst });
  }

  for (const f of FACTOR_IDS) loss[f] = total > 0 ? loss[f] / total : 0;
  const groundLimit = limits.pop()!;
  const nodeLnP = limits.reduce((sum, l) => sum + l.lnP, 0);
  // Nodes can be held down by different factors: each takes its own share of the loss.
  for (const l of nodeLnP < groundLimit.lnP ? limits : [groundLimit]) if (l.factor) loss[l.factor] -= l.lnP;

  const shares = FACTOR_IDS.map((f) => loss[f]);
  const score = present > 0 ? Math.round(100 * Math.exp(-shares.reduce((a, b) => a + b, 0))) : 0;
  const points = distributePoints(100 - score, shares);
  return {
    score,
    pointsLost: Object.fromEntries(FACTOR_IDS.map((f, i) => [f, points[i]!])) as Record<FactorId, number>,
    present,
    limiting: FACTOR_IDS.filter((f) => limiting.has(f)),
    unknownLimits: FACTOR_IDS.filter((f) => unknown.has(f)),
  };
}
