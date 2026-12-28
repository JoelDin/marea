import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type LatLon,
  type UtcMs,
  DAY,
  FORECAST_VARIABLES,
  HOUR,
  MAX_BORROW_KM,
  NODES_PER_DEGREE,
  distanceKm,
  parseInstant,
  parseOpenMeteoGmt,
} from '@marea/shared';
import { type FetchLike } from './http.ts';

/** The day of the samples. Demo and mock modes live in this hour for ever. */
export const SAMPLE_NOW: UtcMs = parseInstant('2026-12-27T10:00:00Z');

export const SCENARIOS = [
  /** The real week: a storm swell. Almost nothing may be recommended. */
  'normal',
  /** Waves and wind scaled down, no storm codes: every mode has good hours. */
  'calm',
  /** Waves and wind scaled up: no hour of any mode is safe. */
  'storm',
  /** Every provider fails to answer. */
  'upstreamDown',
  /** Every provider answers 200 with a "Request Rejected" page. */
  'html200',
  /** The sea model answers 200 with no value at all. */
  'allNull',
  /** Our own answers take three seconds. */
  'slow',
  /** Both warning services fail. */
  'warningsDown',
  /** AEMET fails and MeteoAlarm has an orange coastal warning for today. */
  'orangeWarning',
  /** The daily Open-Meteo budget is used up. */
  'budget',
  /** Every copy is 26 hours old. */
  'staleDay',
] as const;
export type Scenario = (typeof SCENARIOS)[number];
export const isScenario = (s: string): s is Scenario => (SCENARIOS as readonly string[]).includes(s);
export const SCENARIO_HEADER = 'x-marea-scenario';
export const SLOW_MS = 3000;
export const STALE_AGE = 26 * HOUR;

type Column = (number | null)[];
interface Hourly {
  latitude: number;
  longitude: number;
  hourly_units: Record<string, string>;
  hourly: { time: string[] } & Record<string, Column | string[]>;
}
interface SeaLevelSample {
  cells: { latitude: number; longitude: number; start: string; levels: Column }[];
}
interface TideSample {
  ports: Record<string, Record<string, string[]>>;
}

const KMH_TO_MS = 1 / 3.6;
/** The samples were asked for in km/h, the app asks in m/s. Rounded like the provider does. */
const toMs = (v: number | null) => (v === null ? null : Math.round(v * KMH_TO_MS * 100) / 100);

/** Changes to the week of the samples, by name of the Open-Meteo variable. */
const WAVES = ['wave_height', 'swell_wave_height'];
const WINDS = ['wind_speed_10m', 'wind_gusts_10m'];
function adapt(scenario: Scenario, name: string, v: number | null): number | null {
  if (v === null) return null;
  if (scenario === 'calm') {
    if (WAVES.includes(name)) return Math.round(v * 0.15 * 100) / 100;
    if (WINDS.includes(name)) return Math.round(v * 0.35 * 100) / 100;
    if (name === 'weather_code') return Math.min(v, 3);
    if (name === 'cape') return Math.min(v, 100);
    if (name === 'visibility') return Math.max(v, 10_000);
  }
  if (scenario === 'storm') {
    if (WAVES.includes(name)) return Math.round(v * 1.6 * 100) / 100;
    if (WINDS.includes(name)) return Math.round(v * 1.8 * 100) / 100;
  }
  return v;
}

const answer = (body: string | Uint8Array<ArrayBuffer>, type: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': type } });
const json = (value: unknown) => answer(JSON.stringify(value), 'application/json; charset=utf-8');
const gmt = (t: number) => new Date(t).toISOString().slice(0, 16);

/**
 * A `fetch` that never leaves the machine: a table from address to committed sample. The adapters above it are
 * the real ones. An address without a sample is written to `unknown` and fails like a dead network.
 */
export class MockProviders {
  readonly #fixtures: string;
  readonly #scenario: Scenario;
  readonly #today: () => UtcMs;
  readonly #files = new Map<string, unknown>();
  /** Every address asked for. */
  readonly calls: string[] = [];
  /** Addresses without a sample. Must stay empty. */
  readonly unknown: string[] = [];

  /** `today` is the provider's clock; it is a day behind in the scenario with old copies. */
  constructor(fixturesDir: string, scenario: Scenario, today: () => UtcMs) {
    this.#fixtures = fixturesDir;
    this.#scenario = scenario;
    this.#today = today;
  }

  readonly fetch: FetchLike = (address) => {
    const url = new URL(address);
    this.calls.push(address);
    if (this.#scenario === 'upstreamDown') return Promise.reject(new TypeError('fetch failed'));
    if (this.#scenario === 'html200') {
      return Promise.resolve(
        answer(this.#text('basemap/error-aemet-request-rejected-200.html'), 'text/html; charset=utf-8'),
      );
    }
    const found = this.#find(url);
    if (found) return Promise.resolve(found);
    this.unknown.push(address);
    return Promise.reject(new TypeError(`no sample for ${address}`));
  };

  #text = (path: string): string => readFileSync(join(this.#fixtures, path), 'utf8');
  #json<T>(path: string, read = () => this.#text(path)): T {
    if (!this.#files.has(path)) this.#files.set(path, JSON.parse(read()));
    return this.#files.get(path) as T;
  }
  #sample<T>(name: string): T {
    return this.#json<T>(name, () => readFileSync(join(import.meta.dirname, 'samples', name), 'utf8'));
  }

  #find(url: URL): Response | null {
    const q = url.searchParams;
    switch (url.host) {
      case 'marine-api.open-meteo.com':
        return q.get('hourly') === 'sea_level_height_msl'
          ? this.#seaLevel(q)
          : this.#forecast(q, 'open-meteo/marine-hourly-all-vars-xove.json');
      case 'api.open-meteo.com':
        return this.#forecast(q, 'open-meteo/forecast-hourly-xove.json');
      case 'servizos.meteogalicia.gal':
        return this.#tides(q);
      case 'www.aemet.es':
        return this.#aemet(url.pathname);
      case 'feeds.meteoalarm.org':
        return this.#meteoalarm();
      case 'coastwatch.noaa.gov':
        if (url.pathname.endsWith('/noaacwN20VIIRSchlaWeekly.json')) {
          return json(this.#json('erddap/chl-viirs-n20-weekly-amarina.json'));
        }
        return url.pathname.endsWith('/noaacwS3AOLCIchlaDaily.json')
          ? json(this.#json('erddap/chl-olci-s3a-daily-last14-amarina.json'))
          : null;
      case 'coastwatch.pfeg.noaa.gov':
        return json(this.#json('erddap/sst-mur-1km-amarina.json'));
      case 'photon.komoot.io':
        return this.#photon(q.get('q') ?? '');
      default:
        return null;
    }
  }

  #coordinates(q: URLSearchParams): LatLon[] {
    const [lat, lon] = [q.get('latitude'), q.get('longitude')].map((s) => (s ?? '').split(',').map(Number));
    return lat!.map((v, i) => ({ lat: v, lon: lon![i]! }));
  }

  /** The Xove series for every node asked for, on the hours the real service would give today. */
  #forecast(q: URLSearchParams, path: string): Response {
    const source = this.#json<Hourly>(path);
    const names = (q.get('hourly') ?? '').split(',');
    const midnight = Math.floor(this.#today() / DAY) * DAY;
    const start = midnight - Number(q.get('past_days')) * DAY;
    const hours = (Number(q.get('past_days')) + Number(q.get('forecast_days'))) * 24;
    const shift = (start - parseOpenMeteoGmt(source.hourly.time[0]!)) / HOUR;
    const units = Object.values(FORECAST_VARIABLES);
    const hourly: Record<string, unknown> = {
      time: Array.from({ length: hours }, (_, i) => gmt(start + i * HOUR)),
    };
    const hourly_units: Record<string, string> = { time: 'iso8601' };
    const marine = path.includes('marine');
    for (const name of names) {
      const column = source.hourly[name] as Column;
      const speed = source.hourly_units[name] === 'km/h' && q.get('wind_speed_unit') === 'ms';
      hourly_units[name] = speed ? 'm/s' : source.hourly_units[name]!;
      if (!units.some((u) => u.upstream === name)) throw new Error(`sample asked for ${name}`);
      hourly[name] = Array.from({ length: hours }, (_, i) => {
        // Hours before the sample begins stay empty: nothing is made up.
        const v = marine && this.#scenario === 'allNull' ? null : (column[i + shift] ?? null);
        return adapt(this.#scenario, name, speed ? toMs(v) : v);
      });
    }
    // The sample was taken while the provider placed its marine cells half a cell to the north-east.
    const cell = (v: number) => (marine ? Math.floor(v * NODES_PER_DEGREE) / NODES_PER_DEGREE : v);
    const real = { lat: cell(source.latitude), lon: cell(source.longitude) };
    const places = this.#coordinates(q).map((at) => {
      const cell = marine ? this.#marineCell(at, real) : at;
      return { latitude: cell.lat, longitude: cell.lon, hourly_units, hourly };
    });
    return json(places.length === 1 ? places[0] : places);
  }
  /** Near Xove the coastal nodes borrow the real cell off the coast, as they do live. */
  #marineCell(at: LatLon, real: LatLon): LatLon {
    const coastal = at.lat < real.lat - 0.5 / NODES_PER_DEGREE;
    return coastal && distanceKm(at, real) <= MAX_BORROW_KM ? real : at;
  }

  #seaLevel(q: URLSearchParams): Response {
    const name = 'sea_level_height_msl';
    const { cells } = this.#sample<SeaLevelSample>('sea-level.json');
    const midnight = Math.floor(this.#today() / DAY) * DAY;
    const start = midnight - Number(q.get('past_days')) * DAY;
    const hours = (Number(q.get('past_days')) + Number(q.get('forecast_days'))) * 24;
    const places = this.#coordinates(q).map((at) => {
      const near = cells.reduce((a, b) =>
        distanceKm(at, { lat: b.latitude, lon: b.longitude }) <
        distanceKm(at, { lat: a.latitude, lon: a.longitude })
          ? b
          : a,
      );
      const shift = (start - parseOpenMeteoGmt(near.start)) / HOUR;
      const levels = Array.from({ length: hours }, (_, i) =>
        this.#scenario === 'allNull' ? null : (near.levels[i + shift] ?? null),
      );
      return {
        latitude: at.lat,
        longitude: at.lon,
        hourly_units: { time: 'iso8601', [name]: 'm' },
        hourly: { time: levels.map((_, i) => gmt(start + i * HOUR)), [name]: levels },
      };
    });
    return json(places.length === 1 ? places[0] : places);
  }

  #tides(q: URLSearchParams): Response | null {
    const id = q.get('idPorto') ?? '';
    const [, month, year] = (q.get('dataIni') ?? '').split('/');
    const days = this.#sample<TideSample>('tides.json').ports[id]?.[`${year}-${month}`];
    // The real service answers 404 for months it has not published.
    if (!days) return answer('', 'text/html', 404);
    return json({
      mareas: days.map((line, i) => {
        const data = `${year}-${month}-${String(i + 1).padStart(2, '0')}T00:00:00`;
        return {
          data,
          idPorto: Number(id),
          listaMareas: line.split(' ').map((s) => {
            const [, hora, kind, altura] = /^(\d\d:\d\d)([HL])(-?[\d.]+)$/.exec(s)!;
            return { data, hora, idTipoMarea: kind === 'H' ? 1 : 0, altura: Number(altura) };
          }),
        };
      }),
    });
  }

  #aemet(path: string): Response | null {
    if (this.#scenario === 'warningsDown' || this.#scenario === 'orangeWarning') {
      return answer(this.#text('basemap/error-aemet-request-rejected-200.html'), 'text/html');
    }
    return path.endsWith('/CAP_AFAC71_RSS.xml')
      ? answer(this.#text('basemap/aemet-galicia-rss.xml'), 'application/xml')
      : null;
  }

  /** All committed warnings had expired. For the orange scenario one is moved to today and raised a level. */
  #meteoalarm(): Response {
    if (this.#scenario === 'warningsDown') return answer('', 'text/plain', 503);
    const text = this.#text('basemap/meteoalarm-spain-a-marina-subset.json');
    if (this.#scenario !== 'orangeWarning') return answer(text, 'application/json');
    const feed = JSON.parse(text) as { warnings: { alert: { info: Record<string, unknown>[] } }[] };
    const [warning] = feed.warnings;
    for (const info of warning!.alert.info) {
      info['onset'] = info['effective'] = new Date(SAMPLE_NOW - 4 * HOUR).toISOString();
      info['expires'] = new Date(SAMPLE_NOW + 30 * HOUR).toISOString();
      for (const field of ['event', 'headline']) {
        info[field] = String(info[field]).replace('amarillo', 'naranja').replace('Moderate', 'Severe');
      }
      info['parameter'] = [
        { valueName: 'awareness_level', value: '3; orange; Severe' },
        { valueName: 'awareness_type', value: '7; coastalevent' },
      ];
    }
    return json({ warnings: [warning] });
  }

  #photon(q: string): Response {
    const samples = ['xove', 'burela', 'cabo ortegal', 'praia de esteiro', 'san cibrao'];
    const name = q.length < 3 ? undefined : samples.find((s) => s.startsWith(q) || q.startsWith(s));
    return name
      ? json(this.#json(`basemap/geocode-photon-${name.replaceAll(' ', '-')}.json`))
      : json({ type: 'FeatureCollection', features: [] });
  }
}
