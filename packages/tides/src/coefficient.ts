import { tidePorts } from '@marea/config';
import { type TideCoefficient, type TideTurn, type TidesApi } from '@marea/shared';

/** High water minus the mean of the lows on both sides. */
function rangeAt(turns: readonly TideTurn[], i: number): number | null {
  const high = turns[i];
  const before = turns[i - 1];
  const after = turns[i + 1];
  return high && before && after ? high.height - (before.height + after.height) / 2 : null;
}

/** Range evened out over three high waters: the two tides of a day differ. Null at the ends of the series. */
export function smoothedRange(turns: readonly TideTurn[], i: number): number | null {
  const [a, b, c] = [rangeAt(turns, i - 2), rangeAt(turns, i), rangeAt(turns, i + 2)];
  return a === null || b === null || c === null ? null : (a + 2 * b + c) / 4;
}

const bandOf = (value: number): TideCoefficient['band'] =>
  value < 45 ? 'veryNeap' : value < 70 ? 'neap' : value < 95 ? 'spring' : 'verySpring';

/**
 * Also null for the first and last high waters of a series, whose neighbours are not known: a number made from
 * half the data would change when more of the table arrives.
 */
export const tideCoefficient: TidesApi['tideCoefficient'] = (series, t) => {
  const { source, turns } = series;
  if (source.kind !== 'port') return null;
  const unit = tidePorts().find((p) => p.id === source.portId)?.coefficientUnit;
  if (!unit) return null;
  let nearest = -1;
  turns.forEach((x, i) => {
    if (x.kind === 'high' && (nearest < 0 || Math.abs(x.t - t) < Math.abs(turns[nearest]!.t - t)))
      nearest = i;
  });
  const range = smoothedRange(turns, nearest);
  if (range === null) return null;
  const value = Math.round((100 * range) / unit / 5) * 5;
  return { value, band: bandOf(value), rangeM: rangeAt(turns, nearest)! };
};
