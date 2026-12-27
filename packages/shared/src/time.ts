import { type UtcMs, utcMs } from './units.ts';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const APP_TIME_ZONE = 'Europe/Madrid';

export const floorHour = (t: UtcMs): UtcMs => utcMs(Math.floor(t / HOUR) * HOUR);
export const addHours = (t: UtcMs, hours: number): UtcMs => utcMs(Math.round(t + hours * HOUR));

/** Strict ISO instant with zone. Rejects zoneless strings, which JavaScript would read as local time. */
export function parseInstant(iso: string): UtcMs {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(iso)) {
    throw new RangeError(`Instant without a zone or malformed: ${iso}`);
  }
  return utcMs(Date.parse(iso));
}
/** Open-Meteo with timezone=GMT sends "2026-12-27T00:00" and no zone. Only for that source. */
export const parseOpenMeteoGmt = (s: string): UtcMs => parseInstant(`${s}Z`);

export interface CivilTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}
/** Local calendar date, "2026-12-27". */
export type CivilDate = `${number}-${number}-${number}`;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}

function wallClockAsUtc(t: number, zone: string): number {
  const p: Record<string, number> = {};
  for (const { type, value } of formatter(zone).formatToParts(t)) p[type] = Number(value);
  return Date.UTC(p['year']!, p['month']! - 1, p['day'], p['hour'], p['minute'], p['second']);
}

/** Offset of a zone at an instant, in minutes east of UTC. */
export const zoneOffsetMinutes = (t: UtcMs, zone: string = APP_TIME_ZONE): number =>
  Math.round((wallClockAsUtc(t, zone) - Math.floor(t / SECOND) * SECOND) / MINUTE);

export function toCivil(t: UtcMs, zone: string = APP_TIME_ZONE): CivilTime {
  const d = new Date(wallClockAsUtc(t, zone));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}
const pad = (n: number) => String(n).padStart(2, '0');
export const toCivilDate = (t: UtcMs, zone: string = APP_TIME_ZONE): CivilDate => {
  const c = toCivil(t, zone);
  return `${c.year}-${pad(c.month)}-${pad(c.day)}` as CivilDate;
};

/**
 * Every instant that a wall clock shows as this civil time: one normally, two in the repeated autumn hour
 * (earlier first), none in the skipped spring hour. Callers must handle all three.
 */
export function civilToUtc(c: CivilTime, zone: string = APP_TIME_ZONE): UtcMs[] {
  const wall = Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute);
  const back = new Date(wall);
  if (
    back.getUTCMonth() + 1 !== c.month ||
    back.getUTCDate() !== c.day ||
    c.hour > 23 ||
    c.minute > 59 ||
    !Number.isFinite(wall)
  ) {
    throw new RangeError(`Not a civil time: ${JSON.stringify(c)}`);
  }
  const offsets = new Set([wall - DAY, wall + DAY].map((t) => zoneOffsetMinutes(utcMs(t), zone)));
  return [...offsets]
    .map((o) => utcMs(wall - o * MINUTE))
    .filter((t) => wallClockAsUtc(t, zone) === wall)
    .sort((a, b) => a - b);
}

export function parseCivilDate(s: string): CivilTime {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new RangeError(`Not a date: ${s}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: 0, minute: 0 };
}

/** Local midnight that starts a civil day, and the next one. The day lasts 23, 24 or 25 hours. */
export function civilDayBounds(
  date: CivilDate,
  zone: string = APP_TIME_ZONE,
): { readonly start: UtcMs; readonly end: UtcMs } {
  const c = parseCivilDate(date);
  const next = new Date(Date.UTC(c.year, c.month - 1, c.day + 1));
  const start = civilToUtc(c, zone)[0];
  const end = civilToUtc(
    {
      year: next.getUTCFullYear(),
      month: next.getUTCMonth() + 1,
      day: next.getUTCDate(),
      hour: 0,
      minute: 0,
    },
    zone,
  )[0];
  if (start === undefined || end === undefined) throw new RangeError(`No midnight on ${date} in ${zone}`);
  return { start, end };
}
