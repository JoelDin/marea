/** Test helper: the real ground of Galicia with the real week of 27 December 2026. Never imported by the app. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type ForecastTile,
  type ForecastVariable,
  type GroundTileId,
  type LatLon,
  type SatelliteTile,
  type TideSeries,
  type UtcMs,
  FORECAST_TILE_NODES,
  FORECAST_VARIABLES,
  FORECAST_VARIABLE_NAMES,
  HOUR,
  addHours,
  civilToUtc,
  decodeCoastTile,
  decodeSeafloorTile,
  distanceKm,
  gunzipBytes,
  nodeCentre,
  parseInstant,
  parseOpenMeteoGmt,
  quantise,
} from '@marea/shared';
import { ScoreData } from './sea.ts';

/** Tests run from the root of the project, and in jsdom `import.meta.url` is not a file. */
const file = (path: string) => resolve(path);
const json = (path: string): unknown => JSON.parse(readFileSync(file(path), 'utf8'));

export const NOW = parseInstant('2026-12-27T10:00Z');

export function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

interface Hourly {
  readonly hourly: Record<string, (number | null)[]> & { readonly time: string[] };
  readonly hourly_units: Record<string, string>;
}
const sea = json('fixtures/open-meteo/marine-hourly-all-vars-xove.json') as Hourly;
const air = json('fixtures/open-meteo/forecast-hourly-xove.json') as Hourly;
export const FORECAST_START = parseOpenMeteoGmt(sea.hourly.time[0]!);
const HOURS = 264;

export interface SeaOptions {
  /** Multiplies waves and wind: 0.35 gives a calm week. */
  readonly waves?: number;
  readonly wind?: number;
  /** Makes neighbouring nodes differ, 0 to 1. */
  readonly variety?: number;
  readonly fetchedAt?: UtcMs;
  /** Changes any value before it is stored; null hides it. */
  readonly edit?: (v: ForecastVariable, value: number | null, node: number, t: UtcMs) => number | null;
  /** Moves the whole week in time, to try other seasons. */
  readonly start?: UtcMs;
}

/** The tile "f_y_x", with every node taking the values of the Xove cell, changed a little from node to node. */
export function forecastTile(y: number, x: number, o: SeaOptions = {}): ForecastTile {
  const { waves = 1, wind = 1, variety = 0.3, fetchedAt = NOW, edit, start = FORECAST_START } = o;
  const random = rng(1 + Math.abs(y * 1000 + x));
  const nodes = Array.from({ length: FORECAST_TILE_NODES ** 2 }, (_, i) => ({
    row: y * FORECAST_TILE_NODES + Math.floor(i / FORECAST_TILE_NODES),
    col: x * FORECAST_TILE_NODES + (i % FORECAST_TILE_NODES),
  }));
  const factor = nodes.map(() => 1 + variety * (random() - 0.5));
  const turn = nodes.map(() => Math.round(60 * variety * (random() - 0.5)));
  const data = {} as Record<ForecastVariable, Int16Array>;
  for (const name of FORECAST_VARIABLE_NAMES) {
    const { group, upstream, unit } = FORECAST_VARIABLES[name];
    const from = group === 'weather' ? air : sea;
    const column = from.hourly[upstream]!;
    const offset = Math.round((FORECAST_START - parseOpenMeteoGmt(from.hourly.time[0]!)) / HOUR);
    const kmh = from.hourly_units[upstream] === 'km/h' && unit === 'm/s' ? 1 / 3.6 : 1;
    const calm = name.startsWith('wave') || name.startsWith('swell') ? (name.endsWith('Height') ? waves : 1) : name.startsWith('wind') && unit === 'm/s' ? wind : 1; // prettier-ignore
    data[name] = Int16Array.from({ length: nodes.length * HOURS }, (_, i) => {
      const node = Math.floor(i / HOURS);
      const h = i % HOURS;
      let v = column[h + offset] ?? null;
      if (v !== null) {
        if (unit === '°') v = (v + turn[node]! + 360) % 360;
        else if (unit !== 'wmo code' && unit !== 'hPa' && unit !== '°C') v *= kmh * calm * factor[node]!;
        if (unit === '%') v = Math.min(100, v);
      }
      if (edit) v = edit(name, v, node, addHours(start, h));
      return quantise(name, v);
    });
  }
  const sources = nodes.map((n) => {
    const centre = nodeCentre(n);
    const cell = { lat: Math.min(90, centre.lat + 0.08 * random()), lon: centre.lon };
    return { ...cell, km: distanceKm(centre, cell), acrossLand: random() < 0.05 };
  });
  const group = { fetchedAt, sources };
  return {
    header: { kind: 'forecast', id: `f_${y}_${x}`, start, hours: HOURS, nodes, groups: { ocean: group, waves: group, weather: group }, origin: 'sample' },
    data,
  }; // prettier-ignore
}

interface TideTable {
  readonly mareas: readonly {
    readonly data: string;
    readonly listaMareas: readonly { readonly altura: number; readonly hora: string; readonly tipoMarea: string }[];
  }[];
} // prettier-ignore
/** The real table of Foz, given to any port. */
export function tideSeries(portId: number, shiftMs = 0): TideSeries {
  const { mareas } = json('fixtures/meteogalicia/mareas-foz-2026-12-27_2027-01-02.json') as TideTable;
  const turns = mareas.flatMap((d) =>
    d.listaMareas.map((m) => {
      const [year, month, day] = d.data.slice(0, 10).split('-').map(Number) as [number, number, number];
      const [hour, minute] = m.hora.split(':').map(Number) as [number, number];
      const t = civilToUtc({ year, month, day, hour, minute })[0]! + shiftMs;
      return { t: t as UtcMs, kind: m.tipoMarea === 'Preamar' ? 'high' : 'low', height: m.altura } as const;
    }),
  );
  return {
    source: { kind: 'port', portId },
    datum: 'lat',
    turns,
    from: turns[0]!.t,
    to: turns.at(-1)!.t,
    fetchedAt: NOW,
    origin: 'sample',
  };
}

export const satelliteTile = (y: number, x: number): SatelliteTile => ({
  id: `f_${y}_${x}`,
  fetchedAt: NOW,
  nodes: Array.from({ length: 36 }, (_, i) => ({
    row: y * 6 + Math.floor(i / 6),
    col: x * 6 + (i % 6),
    chlorophyll: i % 5 === 0 ? null : 0.3 + i / 20,
    chlorophyllDate: addHours(NOW, -48),
    front: i % 7 === 0 ? null : 0.01 * (i % 15),
    frontDate: addHours(NOW, -48),
  })),
  attribution: [],
  origin: 'sample',
});

/** Forecast tiles of the north coast from Ortegal to Ribadeo. */
export const NORTH: readonly (readonly [number, number])[] = [[86, -17], [86, -16], [86, -15], [87, -17], [87, -16], [87, -15]]; // prettier-ignore
export const PORTS = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

const groundFiles = readdirSync(file('data/tiles/v1/coast/'));
const groundCache = new Map<string, Promise<Pick<ScoreData, 'coast' | 'seafloor'>>>();
/** Committed ground tiles of one level inside a box of ids. */
function ground(level: 0 | 1): Promise<Pick<ScoreData, 'coast' | 'seafloor'>> {
  const key = String(level);
  let p = groundCache.get(key);
  if (!p) {
    p = (async () => {
      const out = { coast: new Map(), seafloor: new Map() } as Pick<ScoreData, 'coast' | 'seafloor'>;
      const bytes = (kind: string, name: string) =>
        gunzipBytes(new Uint8Array(readFileSync(file(`data/tiles/v1/${kind}/${name}`))));
      for (const name of groundFiles.filter((f) => f.startsWith(key))) {
        if (!existsSync(file(`data/tiles/v1/seafloor/${name}`))) continue;
        const id = name.replace('.bin', '') as GroundTileId;
        out.coast.set(id, decodeCoastTile(await bytes('coast', name)));
        out.seafloor.set(id, decodeSeafloorTile(await bytes('seafloor', name)));
      }
      return out;
    })();
    groundCache.set(key, p);
  }
  return p;
}

export async function world(o: SeaOptions = {}, tiles = NORTH): Promise<ScoreData> {
  const data = new ScoreData();
  for (const level of [0, 1] as const) {
    const g = await ground(level);
    for (const [id, t] of g.coast) data.coast.set(id, t);
    for (const [id, t] of g.seafloor) data.seafloor.set(id, t);
  }
  const shift = (o.start ?? FORECAST_START) - FORECAST_START;
  for (const [y, x] of tiles) {
    data.forecast.set(`f_${y}_${x}`, forecastTile(y, x, o));
    data.satellite.set(`f_${y}_${x}`, satelliteTile(y, x));
  }
  for (const id of PORTS) data.tides.set(`port ${id}`, tideSeries(id, shift));
  data.warnings = { status: 'available', source: 'aemet', fetchedAt: NOW, warnings: [], origin: 'sample' };
  return data;
}
export const XOVE: LatLon = { lat: 43.73, lon: -7.48 };
