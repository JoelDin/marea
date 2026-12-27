import {
  type CivilDate,
  type FishingWindow,
  type HourVerdict,
  type LatLon,
  type TideTurn,
  type UtcMs,
  HORIZON_HOURS,
  HOUR,
  MINUTE,
  addHours,
  civilDayBounds,
  clamp,
  floorHour,
  toCivilDate,
  utcMs,
} from '@marea/shared';
import { sunDay } from '@marea/astro';
import { findWindows } from '@marea/scoring';
import { type PointForecast } from '../../contracts.ts';

/** Hours the hand can reach: the same limits the app store enforces. */
export interface Span {
  readonly start: UtcMs;
  readonly end: UtcMs;
}
export const spanFrom = (now: UtcMs): Span => ({
  start: floorHour(now),
  end: addHours(floorHour(now), HORIZON_HOURS - 1),
});
export const withinSpan = (t: number, { start, end }: Span): UtcMs => utcMs(Math.round(clamp(t, start, end)));

/**
 * What the rule draws when the whole week fits: from the first midnight, so that the days have the same width as
 * their tabs below, also late in the evening. The hand still starts at the present.
 */
export const wholeSpan = (span: Span): Span => ({
  start: civilDayBounds(toCivilDate(span.start)).start,
  end: span.end,
});
/** Over this width the whole week fits: then the hand moves and the rule stays. */
const WHOLE_WEEK_PX = 1000;
export const SIDE_PX = 20;
export interface Scale {
  readonly whole: boolean;
  readonly pxPerHour: number;
  readonly width: number;
  readonly handX: number;
}
export function scaleFor(width: number, phone: boolean, hours = HORIZON_HOURS - 1): Scale {
  const whole = width > WHOLE_WEEK_PX;
  return {
    whole,
    width,
    pxPerHour: whole ? (width - 2 * SIDE_PX) / hours : phone ? 20 : 24,
    // More future than past in sight.
    handX: Math.round(width * 0.38),
  };
}
/** Pixel of an instant on the rule while the hand is at `time`. */
export const xOf = (t: number, time: number, s: Scale, span: Span): number =>
  s.whole ? SIDE_PX + ((t - span.start) / HOUR) * s.pxPerHour : s.handX + ((t - time) / HOUR) * s.pxPerHour;
export const timeAtX = (x: number, time: number, s: Scale, span: Span): number =>
  s.whole ? span.start + ((x - SIDE_PX) / s.pxPerHour) * HOUR : time + ((x - s.handX) / s.pxPerHour) * HOUR;

const SNAP_MS = 12 * MINUTE;
/** The nearest mark within 12 minutes, or the time itself. */
export function snap(t: number, marks: readonly UtcMs[]): { readonly t: number; readonly snapped: boolean } {
  let best: UtcMs | null = null;
  for (const m of marks)
    if (Math.abs(m - t) <= SNAP_MS && (best === null || Math.abs(m - t) < Math.abs(best - t))) best = m;
  return best === null ? { t, snapped: false } : { t: best, snapped: true };
}
/** Next multiple of `step` in the direction of `by`, so keys land on round times. */
export function stepTime(t: number, by: number): number {
  const step = Math.abs(by);
  return by > 0 ? Math.floor(t / step + 1e-9) * step + step : Math.ceil(t / step - 1e-9) * step - step;
}

export interface Night {
  readonly from: UtcMs;
  readonly to: UtcMs;
}
export interface DayOnRule {
  readonly date: CivilDate;
  readonly start: UtcMs;
  readonly end: UtcMs;
  readonly sunrise: UtcMs | null;
  readonly sunset: UtcMs | null;
}
let last: { readonly key: string; readonly days: readonly DayOnRule[] } | null = null;
/** Civil days that touch the span. The rule and the row of days ask for the same ones: kept once. The eighth is only the rest of the last one. */
export function daysIn(span: Span, point: LatLon): readonly DayOnRule[] {
  const key = `${span.start} ${span.end} ${point.lat} ${point.lon}`;
  if (last?.key === key) return last.days;
  const days: DayOnRule[] = [];
  let t: UtcMs = span.start;
  while (t <= span.end) {
    const date = toCivilDate(t);
    const { start, end } = civilDayBounds(date);
    const { sunrise, sunset } = sunDay(point, date);
    days.push({ date, start, end, sunrise, sunset });
    t = end;
  }
  last = { key, days };
  return days;
}
/** From each sunset to the next sunrise, and the ends of the rule. */
export function nightsOf(days: readonly DayOnRule[]): Night[] {
  const nights: Night[] = [];
  let from: UtcMs | null = days[0]?.start ?? null;
  for (const d of days) {
    if (d.sunrise !== null && from !== null) nights.push({ from, to: d.sunrise });
    if (d.sunrise !== null) from = null;
    if (d.sunset !== null) from = d.sunset;
  }
  const last = days.at(-1);
  if (from !== null && last && last.end > from) nights.push({ from, to: last.end });
  return nights;
}

export interface HourMark {
  readonly t: UtcMs;
  /** null = nothing to say about the hour. */
  readonly score: number | null;
  readonly low: boolean;
  readonly state: 'allowed' | 'blocked' | 'danger' | 'unknown';
}
export function markOf({ t, result, recommendation: r }: HourVerdict): HourMark {
  const level = r.safety.level;
  return {
    t,
    score: result.kind === 'scored' ? result.score : null,
    low: result.kind === 'scored' && result.confidence.band === 'low',
    state: level === 'danger' || level === 'unknown' ? level : r.allowed ? 'allowed' : 'blocked',
  };
}
export const marksOf = (f: PointForecast | null): HourMark[] =>
  (f?.hours ?? []).flatMap((h) => (h.verdicts[0] ? [markOf(h.verdicts[0])] : []));

/** What a day tab says. */
export type DaySummary =
  | { readonly kind: 'window'; readonly window: FishingWindow }
  | { readonly kind: 'flat' | 'danger' | 'noData' | 'none' };
/**
 * Each day is searched alone with the same rule as the week, so a day outside the best three still names its
 * hours. The windows of the week win when they fall on the day: the tab and the sheet must agree.
 */
export function summarise(day: DayOnRule, f: PointForecast | null): DaySummary {
  if (!f) return { kind: 'noData' };
  const verdicts = f.hours.flatMap((h) =>
    h.t >= day.start && h.t < day.end && h.verdicts[0] ? [h.verdicts[0]] : [],
  );
  if (verdicts.length === 0) return { kind: 'noData' };
  if (f.windows.kind === 'windows') {
    const known = f.windows.windows.find((w) => w.start >= day.start && w.start < day.end);
    if (known) return { kind: 'window', window: known };
  }
  const own = findWindows(verdicts, f.outlook, 1);
  if (own.kind === 'windows' && own.windows[0]) return { kind: 'window', window: own.windows[0] };
  if (own.kind === 'flat') return { kind: 'flat' };
  const count = (level: string) => verdicts.filter((v) => v.recommendation.safety.level === level).length;
  // One dangerous hour among many unsuitable ones already makes the day one to respect.
  if (count('danger') > 0) return { kind: 'danger' };
  if (count('unknown') * 2 >= verdicts.length) return { kind: 'noData' };
  return { kind: 'none' };
}

/** Where the hand stops by itself. */
export function snapMarks(
  now: UtcMs,
  turns: readonly TideTurn[],
  days: readonly DayOnRule[],
  windows: readonly FishingWindow[],
): UtcMs[] {
  return [
    now,
    ...turns.map((x) => x.t),
    ...days.flatMap((d) => [d.sunrise, d.sunset].filter((x) => x !== null)),
    ...windows.flatMap((w) => [w.start, w.end]),
  ];
}
