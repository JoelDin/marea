import {
  type ForecastTileId,
  type LatLon,
  type SatelliteTile,
  type Schema,
  type UtcMs,
  AGE_LIMITS,
  DAY,
  HOUR,
  distanceKm,
  forecastTileBounds,
  nodeCentre,
  parseOrThrow,
  utcMs,
  z,
  zSatelliteTile,
} from '@marea/shared';
import { type Cached, type RevalidatingCache } from '../cache/revalidate.ts';
import { type Entry, bytesJson, jsonBytes } from '../cache/store.ts';
import {
  type GridValue,
  MAX_AGE,
  SST_STEP,
  fetchChlorophyllDays,
  fetchChlorophyllWeek,
  fetchSeaSurface,
} from '../upstream/erddap.ts';
import { ServiceError } from '../upstream/errors.ts';
import { type Upstream } from '../upstream/http.ts';
import { type Nodes } from './nodes.ts';

/** Turbid water and foam next to the coast read as chlorophyll; no real bloom here gets near this. */
const MAX_CHLOROPHYLL = 20;
/** About a 5 x 5 window of the 4 km grid. */
const CHLOROPHYLL_KM = 10;
const MIN_WEEK_CELLS = 3;
const MIN_DAY_CELLS = 5;
const FRONT_KM = 10;
/** Slope is measured over four cells, about 4.5 km each way: a front, not one odd cell. */
const FRONT_CELLS = 2;
const PAD_DEGREES = 0.16;

type Found = { readonly value: number; readonly date: UtcMs };

const median = (list: readonly number[]): number => {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Median on a logarithmic scale of the believable cells around a point; null with too few. */
export function chlorophyllAt(values: readonly GridValue[], at: LatLon, atLeast: number): Found | null {
  const near = values.filter(
    (v) => v.value > 0 && v.value <= MAX_CHLOROPHYLL && distanceKm(at, v) <= CHLOROPHYLL_KM,
  );
  if (near.length < atLeast) return null;
  return {
    value: Math.exp(median(near.map((v) => Math.log(v.value)))),
    date: utcMs(Math.max(...near.map((v) => v.t))),
  };
}

/** Steepest temperature change near a point, degrees per km. */
export function frontAt(slopes: readonly GridValue[], at: LatLon): Found | null {
  const near = slopes.filter((v) => distanceKm(at, v) <= FRONT_KM);
  if (near.length === 0) return null;
  const top = near.reduce((a, b) => (b.value > a.value ? b : a));
  return { value: top.value, date: top.t };
}
export function temperatureSlopes(values: readonly GridValue[]): GridValue[] {
  const key = (lat: number, lon: number) => `${Math.round(lat / SST_STEP)} ${Math.round(lon / SST_STEP)}`;
  const grid = new Map(values.map((v) => [key(v.lat, v.lon), v.value]));
  const d = FRONT_CELLS * SST_STEP;
  return values.flatMap((v) => {
    const [n, s, e, w] = [
      grid.get(key(v.lat + d, v.lon)),
      grid.get(key(v.lat - d, v.lon)),
      grid.get(key(v.lat, v.lon + d)),
      grid.get(key(v.lat, v.lon - d)),
    ];
    if (n === undefined || s === undefined || e === undefined || w === undefined) return [];
    const north = (n - s) / distanceKm({ lat: v.lat + d, lon: v.lon }, { lat: v.lat - d, lon: v.lon });
    const east = (e - w) / distanceKm({ lat: v.lat, lon: v.lon + d }, { lat: v.lat, lon: v.lon - d });
    return [{ ...v, value: Math.hypot(north, east) }];
  });
}

const zSaved = z.object({ tile: zSatelliteTile, incomplete: z.boolean() });
type Saved = z.infer<typeof zSaved>;
const read = (e: Entry): Saved =>
  parseOrThrow(zSaved as Schema<Saved>, bytesJson(e.body), 'cached satellite tile');
/** A tile made while one source was down is worth asking for again soon. */
const PARTIAL_SOFT = HOUR;

export interface SatelliteOptions {
  readonly cache: RevalidatingCache;
  readonly upstream: Upstream;
  readonly nodes: Nodes;
  readonly now: () => UtcMs;
  readonly origin: 'live' | 'sample';
  readonly log: (message: string) => void;
}
export class SatelliteService {
  readonly #o: SatelliteOptions;
  constructor(options: SatelliteOptions) {
    this.#o = options;
  }

  async tile(
    id: ForecastTileId,
    beforeLoad?: () => void,
  ): Promise<{ readonly tile: SatelliteTile; readonly outcome: Cached['outcome'] }> {
    const saved = await this.#o.cache.peek('satellite', id, zSaved);
    const partial = saved !== null && read(saved).incomplete;
    const { body, fetchedAt, outcome } = await this.#o.cache.get({
      kind: 'satellite',
      // The first number changes when the nodes of a tile do.
      key: `2:${id}`,
      schema: zSaved,
      soft: partial ? PARTIAL_SOFT : AGE_LIMITS.satellite.soft,
      hard: AGE_LIMITS.satellite.hard,
      beforeLoad,
      load: async (old) => jsonBytes(await this.#build(id, old ? read(old).tile : null)),
    });
    const { tile } = read({ body, fetchedAt });
    return { tile: { ...tile, fetchedAt }, outcome };
  }

  async #build(id: ForecastTileId, old: SatelliteTile | null): Promise<Saved> {
    const { upstream, now, log, origin } = this.#o;
    const { nodes, elsewhere } = await this.#o.nodes.of(id);
    const b = forecastTileBounds(id)!;
    const box = {
      south: b.south - PAD_DEGREES,
      north: b.north + PAD_DEGREES,
      west: b.west - PAD_DEGREES,
      east: b.east + PAD_DEGREES,
    };
    const t = now();
    const settled =
      nodes.length === 0
        ? []
        : await Promise.allSettled([
            fetchChlorophyllWeek(upstream, box, t, elsewhere),
            fetchChlorophyllDays(upstream, box, t, elsewhere),
            fetchSeaSurface(upstream, box, t, elsewhere),
          ]);
    const failed = settled.flatMap((r) => (r.status === 'rejected' ? [r] : []));
    for (const f of failed) log(`satellite ${id}: ${String(f.reason)}`);
    if (settled.length > 0 && failed.length === settled.length) {
      throw new ServiceError('upstreamDown', `satellite ${id}: no source answered`);
    }
    const [week = [], days = [], sea = []] = settled.map((r) => (r.status === 'fulfilled' ? r.value : []));
    const recent = days.filter((v) => t - v.t <= 5.5 * DAY);
    const slopes = temperatureSlopes(sea);
    // What a silent source said last time still counts while it is recent enough, with its own date.
    const [weekFailed, daysFailed, seaFailed] = settled.map((r) => r.status === 'rejected');
    const usable = (date: UtcMs | null | undefined) => typeof date === 'number' && t - date <= MAX_AGE;
    const tile: SatelliteTile = {
      id,
      fetchedAt: t,
      nodes: nodes.map((n) => {
        const at = nodeCentre(n);
        const before = old?.nodes.find((o) => o.row === n.row && o.col === n.col);
        const chlorophyll =
          chlorophyllAt(recent, at, MIN_DAY_CELLS) ?? chlorophyllAt(week, at, MIN_WEEK_CELLS);
        const front = frontAt(slopes, at);
        const keepChlorophyll =
          !chlorophyll && (weekFailed || daysFailed) && usable(before?.chlorophyllDate) ? before : undefined;
        const keepFront = !front && seaFailed && usable(before?.frontDate) ? before : undefined;
        return {
          row: n.row,
          col: n.col,
          chlorophyll: chlorophyll?.value ?? keepChlorophyll?.chlorophyll ?? null,
          chlorophyllDate: chlorophyll?.date ?? keepChlorophyll?.chlorophyllDate ?? null,
          front: front?.value ?? keepFront?.front ?? null,
          frontDate: front?.date ?? keepFront?.frontDate ?? null,
        };
      }),
      attribution: ['NOAA CoastWatch', 'Contains modified Copernicus Sentinel data', 'NASA JPL MUR SST'],
      origin,
    };
    return { tile, incomplete: failed.length > 0 };
  }
}
