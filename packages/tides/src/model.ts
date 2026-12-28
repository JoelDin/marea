import {
  type ModelSeaLevel,
  type TideTurn,
  type TidesApi,
  type UtcMs,
  HOUR,
  MINUTE,
  modelSeaLevel,
  mslToLat,
  removeModelMean,
  utcMs,
} from '@marea/shared';

type Level = { readonly t: UtcMs; readonly level: ModelSeaLevel | null };
type Known = { readonly t: UtcMs; readonly level: ModelSeaLevel };

/** The longest stretch of consecutive hours with data. A turn must never be drawn across a gap. */
function longestRun(levels: readonly Level[]): readonly Known[] {
  let best: Known[] = [];
  let run: Known[] = [];
  for (const { t, level } of levels) {
    const last = run.at(-1);
    if (level === null || (last && t - last.t !== HOUR)) {
      if (run.length > best.length) best = run;
      run = [];
    }
    if (level !== null) run.push({ t, level });
  }
  return run.length > best.length ? run : best;
}

/** Two turns closer than this are ripples (seiche, weak tides), not a tide. */
const RIPPLE_MS = 3 * HOUR;
const RIPPLE_M = 0.02;

/** Removes ripples in pairs, smallest first, so that highs and lows keep alternating. */
function withoutRipples(turns: TideTurn[]): TideTurn[] {
  const list = [...turns];
  for (;;) {
    let at = -1;
    let smallest = Infinity;
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1]!, list[i]!];
      const height = Math.abs(b.height - a.height);
      if ((b.t - a.t < RIPPLE_MS || height < RIPPLE_M) && height < smallest) {
        at = i;
        smallest = height;
      }
    }
    if (at < 0) return list;
    // At an end only the end point goes; inside, both do.
    if (at === 1) list.shift();
    else if (at === list.length - 1) list.pop();
    else list.splice(at - 1, 2);
  }
}

export const turnsFromModel: TidesApi['turnsFromModel'] = (
  levels,
  { mean30d, mslAboveLat, shiftMinutes },
) => {
  const run = longestRun(levels);
  const turns: TideTurn[] = [];
  let i = 1;
  while (i < run.length - 1) {
    const y0 = run[i - 1]!.level;
    const y1 = run[i]!.level;
    // Equal hours at the top or bottom count as one flat extreme.
    let end = i;
    while (end < run.length - 2 && run[end + 1]!.level === y1) end++;
    const y2 = run[end + 1]!.level;
    const high = y1 > y0 && y1 > y2;
    if (high || (y1 < y0 && y1 < y2)) {
      const flat = end - i;
      // Vertex of the parabola through three points one hour apart, in hours from the middle one.
      const curve = y0 - 2 * y1 + y2;
      const offset = flat > 0 ? flat / 2 : (y0 - y2) / (2 * curve);
      const level = flat > 0 ? y1 : y1 - ((y0 - y2) * offset) / 4;
      const above = removeModelMean(modelSeaLevel(level), mean30d);
      turns.push({
        t: utcMs(Math.round(run[i]!.t + offset * HOUR + shiftMinutes * MINUTE)),
        kind: high ? 'high' : 'low',
        height: mslAboveLat === null ? above : mslToLat(above, mslAboveLat),
      });
    }
    i = end + 1;
  }
  return withoutRipples(turns);
};

/** Mean of the last 30 days before `now`; null when a quarter of them or more is missing. */
export function modelMean(levels: readonly Level[], now: UtcMs): ModelSeaLevel | null {
  const from = now - 30 * 24 * HOUR;
  const known = levels.filter((x): x is Known => x.level !== null && x.t > from && x.t <= now);
  return known.length < 540 ? null : modelSeaLevel(known.reduce((sum, x) => sum + x.level, 0) / known.length);
}

/** Used when the shift cannot be measured. It was 29 until the provider corrected its times on 27 December 2026. */
export const DEFAULT_SHIFT_MINUTES = 0;
/** The table and the model differ by a few minutes either way. The old fault gave up to 47, always late. */
const BELIEVABLE_SHIFT = { min: -15, max: 60 };
const MIN_MATCHES = 20;
/** Far more than any believable shift, far less than half a tide. */
const MATCH_WINDOW = 120 * MINUTE;

export const estimateShift: TidesApi['estimateShift'] = (model, table) => {
  const differences: number[] = [];
  for (const m of model) {
    let best: number | null = null;
    for (const x of table) {
      if (x.kind !== m.kind) continue;
      const d = x.t - m.t;
      if (Math.abs(d) <= MATCH_WINDOW && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    if (best !== null) differences.push(best / MINUTE);
  }
  if (differences.length < MIN_MATCHES) return null;
  differences.sort((a, b) => a - b);
  const mid = differences.length >> 1;
  return differences.length % 2 ? differences[mid]! : (differences[mid - 1]! + differences[mid]!) / 2;
};

/** A measured shift that is not believable means the provider changed something: use the default and say so. */
export function chooseShift(measured: readonly (number | null)[]): {
  readonly shiftMinutes: number;
  readonly shiftSource: 'calibrated' | 'default';
} {
  const good = measured.filter(
    (m): m is number => m !== null && m >= BELIEVABLE_SHIFT.min && m <= BELIEVABLE_SHIFT.max,
  );
  if (good.length === 0 || good.length < measured.filter((m) => m !== null).length) {
    return { shiftMinutes: DEFAULT_SHIFT_MINUTES, shiftSource: 'default' };
  }
  return {
    shiftMinutes: Math.round(good.reduce((a, b) => a + b, 0) / good.length),
    shiftSource: 'calibrated',
  };
}
