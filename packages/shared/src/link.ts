import { EUROPE_BOUNDS, type LatLon, inBounds } from './geo.ts';
import { type FishingMode, type SpeciesChoice, zFishingMode, zSpeciesChoice } from './species.ts';
import { floorHour } from './time.ts';
import { type UtcMs, utcMs } from './units.ts';
import { parseWith } from './zod.ts';

/**
 * Address of a spot and hour: `/?p=43.7300,-7.4800&t=2026-12-27T16&s=lubina&m=shore`.
 * `t` is a UTC hour. Unknown parameters are ignored and bad ones dropped one by one, so an old or cut link
 * still opens. It never carries a score: whoever opens it sees their own forecast and safety check.
 */
export interface SharedView {
  readonly point?: LatLon;
  readonly time?: UtcMs;
  readonly species?: SpeciesChoice;
  readonly mode?: FishingMode;
}

export function encodeView(v: SharedView): string {
  const parts: string[] = [];
  if (v.point) parts.push(`p=${v.point.lat.toFixed(4)},${v.point.lon.toFixed(4)}`);
  if (v.time !== undefined) parts.push(`t=${new Date(floorHour(v.time)).toISOString().slice(0, 13)}`);
  if (v.species) parts.push(`s=${v.species}`);
  if (v.mode) parts.push(`m=${v.mode}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function decodeView(search: string): SharedView {
  const q = new URLSearchParams(search);
  const out: { -readonly [K in keyof SharedView]: SharedView[K] } = {};
  const p = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(q.get('p') ?? '');
  if (p) {
    const point = { lat: Number(p[1]), lon: Number(p[2]) };
    if (inBounds(point, EUROPE_BOUNDS)) out.point = point;
  }
  const t = q.get('t') ?? '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(t)) {
    const ms = Date.parse(`${t}:00:00Z`);
    // Date.parse accepts 30 February and rolls it over; the round trip catches that.
    if (Number.isFinite(ms) && new Date(ms).toISOString().startsWith(t)) out.time = utcMs(ms);
  }
  const s = parseWith(zSpeciesChoice, q.get('s'));
  if (s.ok) out.species = s.value;
  const m = parseWith(zFishingMode, q.get('m'));
  if (m.ok) out.mode = m.value;
  return out;
}
