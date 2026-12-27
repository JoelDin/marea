/** Shape of the week of waves, apart from how it is drawn. */
import { type SafetyOutlook, type UtcMs, HOUR, toCivilDate } from '@marea/shared';
import { type PointForecast } from '../contracts.ts';

export interface SeaHour {
  readonly t: UtcMs;
  readonly height: number | null;
  /** The hour may not be recommended because of the sea or the weather. */
  readonly blocked: boolean;
}
export interface SeaDay {
  readonly t: UtcMs;
  /** Share of the week, 0 to 1: the first and the last day are cut. */
  readonly from: number;
  readonly to: number;
  readonly low: number | null;
  readonly high: number | null;
}
export const seaHours = (forecast: PointForecast): SeaHour[] =>
  forecast.hours.map((h) => {
    const level = h.verdicts[0]?.recommendation.safety.level;
    return { t: h.t, height: h.shown.waveHeightM, blocked: level !== 'ok' && level !== 'caution' };
  });

export function seaDays(hours: readonly SeaHour[]): SeaDay[] {
  const days = new Map<string, SeaHour[]>();
  for (const h of hours) {
    const id = toCivilDate(h.t);
    days.set(id, [...(days.get(id) ?? []), h]);
  }
  let at = 0;
  return [...days.values()].map((list) => {
    const heights = list.flatMap((h) => h.height ?? []);
    const from = at / hours.length;
    at += list.length;
    return {
      t: list[0]!.t,
      from,
      to: at / hours.length,
      low: heights.length ? Math.min(...heights) : null,
      high: heights.length ? Math.max(...heights) : null,
    };
  });
}

/** Top of the drawing in metres, with room over the highest wave and over the limit for their figures. */
export const seaTop = (hours: readonly SeaHour[], limit: number): number =>
  Math.max(limit, ...hours.flatMap((h) => h.height ?? [])) * 1.25;

/** Areas of consecutive hours of the same kind, as polygons in percent for `clip-path`. A gap stays a gap. */
export function seaAreas(hours: readonly SeaHour[], top: number, blocked: boolean): string[] {
  const n = hours.length;
  const x = (i: number) => `${((i / n) * 100).toFixed(2)}%`;
  const y = (h: number) => `${(100 - (h / top) * 100).toFixed(2)}%`;
  const out: string[] = [];
  let run: number[] = [];
  const close = () => {
    if (run.length) {
      const [a, b] = [run[0]!, run.at(-1)!];
      const next = hours[b + 1]?.height ?? hours[b]!.height!;
      const points = run.map((i) => `${x(i)} ${y(hours[i]!.height!)}`);
      out.push(
        `polygon(${[`${x(a)} 100%`, ...points, `${x(b + 1)} ${y(next)}`, `${x(b + 1)} 100%`].join()})`,
      );
    }
    run = [];
  };
  hours.forEach((h, i) => {
    if (h.height !== null && h.blocked === blocked) run.push(i);
    else close();
  });
  close();
  return out;
}
/** Line of the heights in a box of 0..n by 0..top, y down. */
export function seaLine(hours: readonly SeaHour[], top: number): string {
  let pen = 'M';
  return hours
    .map((h, i) => {
      if (h.height === null) {
        pen = 'M';
        return '';
      }
      const p = `${pen}${i} ${(top - h.height).toFixed(2)}`;
      pen = 'L';
      return p;
    })
    .join('');
}

/** Why the calmest hour cannot be recommended either. `around`: it is under the limit and an hour beside it is not. */
export function calmestReason(o: SafetyOutlook, forecast: PointForecast | null) {
  const c = o.calmest;
  if (!c || c.level === 'ok' || c.level === 'caution') return { kind: 'plain' } as const;
  if (c.waveHeightM >= o.waveLimitM) return { kind: 'over' } as const;
  const reasons = forecast?.hours.find((h) => h.t === c.t)?.verdicts[0]?.recommendation.safety.reasons ?? [];
  const main = reasons.find((r) => r.level === 'danger') ?? reasons[0];
  if (!main) return { kind: 'plain' } as const;
  const beside = main.cause === 'waveHeight' && main.decidedBy !== null && Math.abs(main.decidedBy.t - c.t) >= HOUR;
  return beside ? ({ kind: 'around' } as const) : ({ kind: 'other', reason: main } as const);
} // prettier-ignore

/**
 * What the sea does next. The trend compares the ends of the week, so a storm in the middle would pass for "it is
 * easing": when the worst is still to come and clearly over what there is now, that is said instead.
 */
export function seaAhead(o: SafetyOutlook, hours: readonly SeaHour[]) {
  const first = hours.find((h) => h.height !== null);
  if (o.worst && first && o.worst.t > first.t + 6 * HOUR && o.worst.waveHeightM > first.height! * 1.2)
    return { kind: 'worse', worst: o.worst } as const;
  return o.trend === 'unknown' ? null : ({ kind: o.trend } as const);
}
