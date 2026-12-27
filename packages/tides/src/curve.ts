import {
  type TideMoment,
  type TidePhase,
  type TideSeries,
  type TideTurn,
  type TidesApi,
  type UtcMs,
  HOUR,
  MINUTE,
  levelAboveLat,
  levelAboveMsl,
} from '@marea/shared';

/** The water hardly moves this close to a turn. */
export const SLACK_MS = 20 * MINUTE;

/** Index of the last turn at or before t, -1 before the first. */
function lastAtOrBefore(turns: readonly TideTurn[], t: UtcMs): number {
  let lo = 0;
  let hi = turns.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (turns[mid]!.t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function phaseOf(t: UtcMs, previous: TideTurn, next: TideTurn): TidePhase {
  const near = t - previous.t <= next.t - t ? previous : next;
  if (Math.abs(t - near.t) <= SLACK_MS) return near.kind === 'high' ? 'slackHigh' : 'slackLow';
  return next.kind === 'high' ? 'rising' : 'falling';
}

export const tideAt: TidesApi['tideAt'] = (series: TideSeries, t: UtcMs): TideMoment | null => {
  const { turns } = series;
  // The very last turn still belongs to the stretch before it.
  const i = Math.min(lastAtOrBefore(turns, t), turns.length - 2);
  const previous = turns[i];
  const next = turns[i + 1];
  if (!previous || !next || t > next.t) return null;

  const span = next.t - previous.t;
  const x = (t - previous.t) / span;
  const drop = previous.height - next.height;
  const height = (previous.height + next.height) / 2 + (drop / 2) * Math.cos(Math.PI * x);
  const rate = (-(drop / 2) * Math.PI * Math.sin(Math.PI * x)) / (span / HOUR);
  return {
    t,
    level:
      series.datum === 'lat'
        ? { datum: 'lat', height: levelAboveLat(height) }
        : { datum: 'msl', height: levelAboveMsl(height) },
    phase: phaseOf(t, previous, next),
    cycle: previous.kind === 'low' ? x / 2 : 0.5 + x / 2,
    previous,
    next,
    rate: rate + 0, // no -0
    rangeM: Math.abs(drop),
  };
};
