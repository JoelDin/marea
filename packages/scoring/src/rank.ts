import { scoringConfig } from '@marea/config';
import { type ScoringApi } from '@marea/shared';

/** Not in the frozen signature, which has no confidence; used when the caller has it. */
const confidenceIn = (s: object): number =>
  'confidence' in s && typeof s.confidence === 'number' ? s.confidence : 0;

/** 0 within limits, 1 with a caution. */
const careIn = (s: object): number => ('care' in s && typeof s.care === 'number' ? s.care : 0);

/**
 * Best first, in groups of equals. A group holds every spot within `tiePoints` of ITS BEST, never of the
 * neighbour, so groups cannot grow without end. Inside a group the order is safety, distance, confidence,
 * id: of 46 places as good for squid, the open rock at night must not lead because it is the nearest.
 */
export const rankSpots: ScoringApi['rankSpots'] = (spots) => {
  const { tiePoints } = scoringConfig().ranking;
  const byScore = [...spots].sort((a, b) => b.score - a.score);
  const groupSizes: number[] = [];
  let best = Infinity;
  const grouped = byScore.map((s) => {
    if (groupSizes.length === 0 || best - s.score > tiePoints) {
      best = s.score;
      groupSizes.push(0);
    }
    groupSizes[groupSizes.length - 1]!++;
    return { ...s, tieGroup: groupSizes.length };
  });
  grouped.sort(
    (a, b) =>
      a.tieGroup - b.tieGroup ||
      careIn(a) - careIn(b) ||
      a.distanceKm - b.distanceKm ||
      confidenceIn(b) - confidenceIn(a) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return { spots: grouped, groupSizes };
};
