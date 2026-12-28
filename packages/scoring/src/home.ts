import { scoringConfig } from '@marea/config';
import {
  type BlockReason,
  type LessExposedPlace,
  type RankedSpot,
  type ScoringApi,
  BLOCK_REASONS,
} from '@marea/shared';

const MAX_LESS_EXPOSED = 5;
/** Reasons that mean "the sea or the forecast does not let us", as opposed to "nothing to suggest". */
const UNSAFE: readonly BlockReason[] = ['danger', 'safetyUnknown'];
/** While the sea is dangerous at some spots, doubts about the others are doubts about that same sea. */
const DOUBTS: readonly BlockReason[] = ['lowConfidence', 'missingKeyInput'];

/**
 * Shape of the coast only: named shore places behind land, by distance. It has no index and no hour on purpose
 * (section 5.11). `Spot` does not say which names are ports or inlets, so exposure decides.
 */
function lessExposed(input: Parameters<ScoringApi['homeAnswer']>[0]): readonly LessExposedPlace[] {
  if (input.coastalWarning || input.outlook.mode === 'boat') return [];
  const limit = scoringConfig().confidence.enclosedExposure;
  return input.candidates
    .flatMap(({ spot, ground, distanceKm }) =>
      spot.mode === 'shore' && spot.label.kind === 'place' && ground.zone === 'none' && ground.exposure <= limit
        ? [
            {
              spotId: spot.id,
              name: spot.label.name,
              near: spot.near,
              point: { lat: spot.lat, lon: spot.lon },
              exposure: ground.exposure,
              distanceKm,
            },
          ]
        : [],
    )
    .sort((a, b) => a.distanceKm - b.distanceKm || (a.spotId < b.spotId ? -1 : 1))
    .slice(0, MAX_LESS_EXPOSED);
} // prettier-ignore

/** The first screen, in the order of precedence of HomeAnswer. */
export const homeAnswer: ScoringApi['homeAnswer'] = (input) => {
  const { ranked, groupSizes, excluded, outlook, candidates, now } = input;
  if (candidates.length === 0) return { kind: 'noSpots' };
  // Nothing that is not allowed can be proposed, whatever the list holds.
  const allowed = ranked.filter((r) => r.recommendation.allowed);
  const first = allowed[0];
  if (first) {
    const equal = (r: RankedSpot) => groupSizes[r.tieGroup - 1] ?? 1;
    // Inside the best group the spots are equivalent, so one with a clear window is the better proposal.
    const go = allowed.find((r) => r.tieGroup === first.tieGroup && r.search.kind === 'windows');
    const window = go?.search.kind === 'windows' ? go.search.windows.find((w) => w.end > now) : undefined;
    if (go && window) {
      return { kind: 'go', spot: go.spot, window, isNow: window.start <= now, equivalentSpots: equal(go) };
    }
    const flat = allowed.find((r) => r.tieGroup === first.tieGroup && r.search.kind === 'flat');
    if (flat?.search.kind === 'flat')
      return { kind: 'flat', spot: flat.spot, level: flat.search.level, equivalentSpots: equal(flat) };
    // Only an odd hour in the best group. "Any time is as good" is said of a place where it is true, or not at all.
    const later = allowed.find((r) => r.search.kind === 'windows');
    const next = later?.search.kind === 'windows' ? later.search.windows.find((w) => w.end > now) : undefined;
    if (later && next)
      return {
        kind: 'go',
        spot: later.spot,
        window: next,
        isNow: next.start <= now,
        equivalentSpots: equal(later),
      };
    return { kind: 'nothingSuitable', blocked: ['poorConditions'], outlook };
  }
  const reasons = BLOCK_REASONS.filter((r) => (excluded[r] ?? 0) > 0).sort(
    (a, b) => (excluded[b] ?? 0) - (excluded[a] ?? 0),
  );
  const rough = (excluded.danger ?? 0) > 0;
  const other = reasons.filter((r) => !UNSAFE.includes(r) && !(rough && DOUBTS.includes(r)));
  if (other.includes('poorConditions')) other.unshift(...other.splice(other.indexOf('poorConditions'), 1));
  return other.length > 0
    ? { kind: 'nothingSuitable', blocked: other, outlook }
    : { kind: 'noSafeWindow', outlook, lessExposed: lessExposed(input) };
};
