import {
  type Bounds,
  type LatLon,
  type Schema,
  type UtcMs,
  DAY,
  parseInstant,
  parseWith,
  z,
} from '@marea/shared';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';

export interface GridValue extends LatLon {
  readonly t: UtcMs;
  readonly value: number;
}
const zTable = z.object({
  table: z.object({ columnNames: z.array(z.string()), rows: z.array(z.array(z.unknown())) }),
});
type Table = z.infer<typeof zTable>;

/** Satellite data older than this says nothing about today. */
export const MAX_AGE = 21 * DAY;

/**
 * Values that exist and are recent. An answer whose cells are all empty is normal under clouds and gives an
 * empty list; a wrong table, or one from another time, throws.
 */
export function readGrid(json: unknown, variable: string, now: UtcMs): GridValue[] {
  const invalid = (why: string) => new ServiceError('upstreamInvalid', `ERDDAP ${variable}: ${why}`);
  const r = parseWith(zTable as Schema<Table>, json);
  if (!r.ok) throw invalid('not a table');
  const { columnNames, rows } = r.value.table;
  const [ti, la, lo, vi] = ['time', 'latitude', 'longitude', variable].map((n) => columnNames.indexOf(n));
  if ([ti, la, lo, vi].some((i) => i === undefined || i < 0) || rows.length === 0)
    throw invalid('columns missing');
  const times = new Map<string, UtcMs>();
  const out: GridValue[] = [];
  for (const row of rows) {
    const [time, lat, lon, value] = [row[ti!], row[la!], row[lo!], row[vi!]];
    if (typeof time !== 'string' || typeof lat !== 'number' || typeof lon !== 'number')
      throw invalid('bad row');
    let t = times.get(time);
    if (t === undefined) {
      try {
        t = parseInstant(time);
      } catch {
        throw invalid(`time ${time.slice(0, 40)}`);
      }
      times.set(time, t);
    }
    if (typeof value === 'number' && Number.isFinite(value) && t <= now + DAY && now - t <= MAX_AGE) {
      out.push({ t, lat, lon, value });
    }
  }
  return out;
}

const range = (a: number, b: number, step = 1) => `%5B(${a.toFixed(2)}):${step}:(${b.toFixed(2)})%5D`;

/** Weekly mean, the main source: a week of passes leaves few holes. */
export async function fetchChlorophyllWeek(upstream: Upstream, b: Bounds, now: UtcMs, elsewhere = false) {
  const answer = await upstream.request({
    source: 'coastwatch',
    elsewhere,
    path: '/erddap/griddap/noaacwN20VIIRSchlaWeekly.json',
    query: `chlor_a%5Blast%5D%5B(0.0)%5D${range(b.north, b.south)}${range(b.west, b.east)}`,
  });
  return readGrid(answer.json(), 'chlor_a', now);
}
/** Last five daily passes: fresher, with holes. */
export async function fetchChlorophyllDays(upstream: Upstream, b: Bounds, now: UtcMs, elsewhere = false) {
  const answer = await upstream.request({
    source: 'coastwatch',
    elsewhere,
    path: '/erddap/griddap/noaacwS3AOLCIchlaDaily.json',
    query: `chlor_a%5Blast-4:1:last%5D%5B(0.0)%5D${range(b.north, b.south)}${range(b.west, b.east)}`,
  });
  return readGrid(answer.json(), 'chlor_a', now);
}
/** One cell of every two, 0.02 degrees: finer would only show the noise of the analysis. */
export const SST_STEP = 0.02;
export async function fetchSeaSurface(upstream: Upstream, b: Bounds, now: UtcMs, elsewhere = false) {
  const answer = await upstream.request({
    source: 'pfeg',
    elsewhere,
    path: '/erddap/griddap/jplMURSST41.json',
    query: `analysed_sst%5Blast%5D${range(b.south, b.north, 2)}${range(b.west, b.east, 2)}`,
  });
  return readGrid(answer.json(), 'analysed_sst', now);
}
