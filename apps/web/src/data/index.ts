import {
  type AgedData,
  type AppError,
  type ForecastTile,
  type ForecastTileId,
  type Freshness,
  type GeocodeAnswer,
  type LatLon,
  type Meta,
  type Result,
  type SatelliteTile,
  type Schema,
  type TideSeries,
  type UtcMs,
  type WarningsReport,
  API,
  EUROPE_BOUNDS,
  FORECAST_GROUPS,
  FRESHNESS_LEVELS,
  appError,
  decodeForecastTile,
  err,
  forecastTileAt,
  freshnessOf,
  gunzipBytes,
  inBounds,
  joinSpots,
  ok,
  parseWith,
  utcMs,
  zGazetteer,
  zGeocodeAnswer,
  zMeta,
  zSatelliteTile,
  zSpeciesRecords,
  zSpotsCoast,
  zSpotsConfig,
  zSpotsSeafloor,
  zTideSeries,
  zWarningsReport,
  nodeAt,
  nodeCentre,
} from '@marea/shared';
import { nearestTidePort } from '@marea/tides';
import { siteFetch } from '../app/site.ts';
import { useApp } from '../app/store.ts';
import { type DataClient, type Loaded } from '../contracts.ts';
import { pruneCopies } from '../offline/copies.ts';
import { type Spec, AgedLoader } from './aged.ts';
import {
  type FetchLike,
  type RequestOptions,
  ABORTED,
  GROUND_TIMEOUT_MS,
  Shared,
  parseJson,
  request,
} from './request.ts';
import { DAYS_BACK, PAGE_DAYS, coversNow, coversWeek, mergeTides, tideNode, utcDay } from './tides.ts';

/** Replaced in tests. */
export interface DataClientOptions {
  readonly fetch?: FetchLike;
  readonly now?: () => UtcMs;
  readonly online?: () => boolean;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly mode?: () => Meta['mode'] | null;
}

export const META_KEY = 'marea.meta';
const AEMET_PAGE = 'https://www.aemet.es/es/eltiempo/prediccion/avisos?k=gal';
const SEARCHES_KEPT = 50;
const invalid = err(appError('upstreamInvalid'));

interface Forecast {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly tile: ForecastTile;
}
type AvailableWarnings = Extract<WarningsReport, { status: 'available' }>;

const oldest = (f: Forecast): UtcMs =>
  utcMs(Math.min(...FORECAST_GROUPS.map((g) => f.tile.header.groups[g].fetchedAt ?? Infinity)));
const missing = (f: Forecast) =>
  FORECAST_GROUPS.filter((g) => f.tile.header.groups[g].fetchedAt === null).length;

/** The worst of the three groups: wind of an hour ago does not make currents of three days ago new. */
function forecastFreshness(f: Forecast, now: UtcMs, late: number, via: Freshness['via']): Freshness {
  const all = FORECAST_GROUPS.flatMap((g) => {
    const { fetchedAt } = f.tile.header.groups[g];
    return fetchedAt === null ? [] : [freshnessOf(g, utcMs(fetchedAt - late), now, via)];
  });
  const rank = (x: Freshness) => FRESHNESS_LEVELS.indexOf(x.level);
  return all.reduce((a, b) => (rank(b) > rank(a) || (rank(b) === rank(a) && b.ageMs > a.ageMs) ? b : a));
}

async function openForecast(id: ForecastTileId, bytes: Uint8Array<ArrayBuffer>): Promise<Forecast | null> {
  try {
    const tile = decodeForecastTile(await gunzipBytes(bytes));
    const f = { bytes, tile };
    return tile.header.id === id && missing(f) < FORECAST_GROUPS.length ? f : null;
  } catch {
    return null;
  }
}

function readSavedMeta(): Meta | null {
  try {
    const r = parseWith(zMeta, JSON.parse(localStorage.getItem(META_KEY) ?? 'null'));
    return r.ok ? r.value : null;
  } catch {
    return null;
  }
}

export function createDataClient(options: DataClientOptions = {}): DataClient {
  const now = options.now ?? (() => useApp.getState().now);
  const online = options.online ?? (() => useApp.getState().online);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const mode = options.mode ?? (() => (useApp.getState().meta ?? readSavedMeta())?.mode ?? null);
  const net: RequestOptions = { fetch: options.fetch ?? siteFetch, online, sleep };
  const aged = new AgedLoader({ now, online, sleep });
  const shared = new Shared();
  let pruned = false;

  /** Samples and real data never share a copy: their clocks are different. */
  const sampled = () => (mode() ?? 'live') !== 'live';
  /** Of the grid of the sea model. A new grid takes new keys, or a saved copy would be read half a cell away. */
  const GRID = '2:';
  const keyed = (key: string) => (sampled() ? `sample:${key}` : key);
  const rightOrigin = (origin: 'live' | 'sample') => mode() === null || (origin === 'sample') === sampled();

  /** A JSON answer that carries its own date. */
  const dated = <T extends { readonly fetchedAt: UtcMs; readonly origin: 'live' | 'sample' }>(
    kind: AgedData,
    schema: Schema<T>,
    url: string,
  ): Pick<Spec<T>, 'load' | 'revive' | 'pack' | 'fetchedAt' | 'freshness'> => ({
    load: async (signal) => {
      const r = await request(net, url, signal);
      if (!r.ok) return r;
      // The satellite service did not answer in time. The server says it without an error status.
      if (r.value.status === 204) return err(appError('upstreamDown'));
      const value = parseJson(schema, r.value.bytes);
      return value.ok ? ok({ value: value.value, answer: r.value }) : value;
    },
    revive: (saved) => {
      const r = parseWith(schema, saved);
      return r.ok && rightOrigin(r.value.origin) ? r.value : null;
    },
    pack: (value) => value,
    fetchedAt: (value) => value.fetchedAt,
    freshness: (value, t, late, via) => freshnessOf(kind, utcMs(value.fetchedAt - late), t, via),
  });

  const forecast = (id: ForecastTileId, signal?: AbortSignal): Promise<Result<Loaded<Forecast>>> =>
    aged.load<Forecast>(
      {
        store: 'forecast',
        key: keyed(GRID + id),
        load: async (stop) => {
          const r = await request(net, API.forecast(id), stop);
          if (!r.ok) return r;
          const value = await openForecast(id, r.value.bytes);
          return value ? ok({ value, answer: r.value }) : invalid;
        },
        revive: async (saved) => {
          // Checked by its tag: bytes that come back from the database may belong to another realm.
          if (Object.prototype.toString.call(saved) !== '[object ArrayBuffer]') return null;
          const f = await openForecast(id, new Uint8Array(saved as ArrayBuffer));
          return f && rightOrigin(f.tile.header.origin) ? f : null;
        },
        pack: (f) => f.bytes.slice().buffer,
        fetchedAt: oldest,
        freshness: forecastFreshness,
        poorer: (fresh, saved) => missing(fresh) > missing(saved),
      },
      signal,
    );

  const portTides = (portId: number, signal?: AbortSignal): Promise<Result<Loaded<TideSeries>>> => {
    const page = (n: number) =>
      dated('tides', zTideSeries, API.tidePort(portId, utcDay(now(), n * PAGE_DAYS - DAYS_BACK), PAGE_DAYS));
    const first = page(0);
    return aged.load(
      {
        ...first,
        store: 'tides',
        key: keyed(`port:${portId}`),
        load: async (stop) => {
          const a = await first.load(stop);
          // A table that ends inside the first page has nothing after it either.
          if (!a.ok || a.value.value.source.kind !== 'port') return a;
          if (a.value.value.to < utcMs(Date.parse(utcDay(now(), PAGE_DAYS - DAYS_BACK)))) return a;
          const b = await page(1).load(stop);
          return b.ok ? ok({ ...a.value, value: mergeTides(a.value.value, b.value.value) }) : a;
        },
        freshness: tideFreshness,
        covers: coversWeek,
      },
      signal,
    );
  };
  const modelTides = async (point: LatLon, signal?: AbortSignal): Promise<Result<Loaded<TideSeries>>> => {
    const id = forecastTileAt(point);
    const spec = (row: number, col: number): Spec<TideSeries> => ({
      ...dated('ocean', zTideSeries, API.tideModel(row, col)),
      store: 'tides',
      key: keyed(`model:${id}`),
      freshness: tideFreshness,
      covers: coversWeek,
    });
    const tile = await forecast(id, signal);
    if (!tile.ok) {
      const saved = await aged.peek(spec(0, 0));
      if (signal?.aborted || !saved || !coversNow(saved, now())) return tile;
      return ok({ value: saved, freshness: tideFreshness(saved, now(), 0, 'device') });
    }
    const node = tideNode(tile.value.value.tile, id);
    if (node) return aged.load(spec(node.row, node.col), signal);
    const failed = tile.value.value.tile.header.groups.ocean.fetchedAt === null;
    return err(appError(failed ? 'upstreamDown' : 'outsideCoverage'));
  };

  /** A committed file: read once, and again only if that failed. */
  const files = new Map<string, unknown>();
  const file = async <T>(url: string, schema: Schema<T>): Promise<Result<T>> => {
    if (files.has(url)) return ok(files.get(url) as T);
    return shared.run<T>(`file ${url}`, undefined, async (stop) => {
      const r = await request(net, url, stop);
      if (!r.ok) return r;
      const value = parseJson(schema, r.value.bytes);
      if (value.ok) files.set(url, value.value);
      return value;
    });
  };
  let spots: ReturnType<typeof joinSpots> | null = null;
  const searches = new Map<string, GeocodeAnswer>();

  const map = <A, B>(r: Result<Loaded<A>>, f: (a: A) => B): Result<Loaded<B>> =>
    r.ok ? ok({ value: f(r.value.value), freshness: r.value.freshness }) : r;

  return {
    meta: () =>
      shared.run<Meta>('meta', undefined, async (stop) => {
        const r = await request(net, API.meta(), stop);
        const meta = r.ok ? parseJson(zMeta, r.value.bytes) : r;
        if (!meta.ok) {
          // Without the server, the last one says which clock and which map to use.
          const saved = isAway(meta.error) ? readSavedMeta() : null;
          return saved ? ok({ ...saved, budgetExhausted: false }) : meta;
        }
        try {
          localStorage.setItem(META_KEY, JSON.stringify(meta.value));
        } catch {
          // Blocked storage: it will be asked for again next time.
        }
        if (!pruned) void pruneCopies(meta.value.fixedNow ?? now());
        pruned = true;
        return meta;
      }),

    forecast: async (id, signal) => map(await forecast(id, signal), (f) => f.tile),
    // A copy: the workers take the bytes away with them.
    forecastBytes: async (id, signal) => map(await forecast(id, signal), (f) => f.bytes.slice().buffer),

    groundBytes: async (kind, id, signal) => {
      const url = kind === 'seafloor' ? API.seafloor(id) : API.coast(id);
      const r = await shared.run<Uint8Array<ArrayBuffer>>(`ground ${url}`, signal, async (stop) => {
        const a = await request(net, url, stop, GROUND_TIMEOUT_MS);
        if (!a.ok) return a;
        // 204: the server knows that there is no sea to score there.
        if (a.value.status === 204) return err(appError('notFound'));
        const { bytes } = a.value;
        return bytes[0] === 0x1f && bytes[1] === 0x8b ? ok(bytes) : invalid;
      });
      return r.ok ? ok(r.value.slice().buffer) : r;
    },

    tides: (point, signal) => {
      if (!inBounds(point, EUROPE_BOUNDS)) return Promise.resolve(err(appError('outsideCoverage')));
      // At the edge of Galicia the point may be outside and its node inside: the server has no model tide for it.
      const port = nearestTidePort(point) ?? nearestTidePort(nodeCentre(nodeAt(point)));
      return port ? portTides(port.id, signal) : modelTides(point, signal);
    },

    warnings: async (signal) => {
      const spec: Spec<AvailableWarnings> = {
        ...dated('warnings', zWarningsReport as unknown as Schema<AvailableWarnings>, API.warnings()),
        store: 'warnings',
        key: keyed('galicia'),
        load: async (stop) => {
          const r = await request(net, API.warnings(), stop);
          if (!r.ok) return r;
          const report = parseJson(zWarningsReport, r.value.bytes);
          if (!report.ok) return report;
          if (report.value.status === 'available') return ok({ value: report.value, answer: r.value });
          // What the server knew last is saved here as well, with its date, unless ours is newer.
          const { lastKnown } = report.value;
          const mine = await aged.peek(spec);
          if (!lastKnown || (mine && mine.fetchedAt >= lastKnown.fetchedAt))
            return err(appError('upstreamDown'));
          const value: AvailableWarnings = {
            status: 'available',
            source: lastKnown.warnings[0]?.source ?? 'aemet',
            ...lastKnown,
            origin: sampled() ? 'sample' : 'live',
          };
          return ok({ value, answer: r.value });
        },
        revive: (saved) => {
          const r = parseWith(zWarningsReport, saved);
          return r.ok && r.value.status === 'available' && rightOrigin(r.value.origin) ? r.value : null;
        },
      };
      const r = await aged.load(spec, signal);
      if (signal?.aborted) return ABORTED;
      // Up to two hours old the list may still say "none"; after that it only proves the ones it has.
      if (r.ok && r.value.freshness.level !== 'expired') return r;
      const saved = r.ok ? r.value.value : null;
      const value: WarningsReport = {
        status: 'unavailable',
        reason: 'upstream',
        officialUrl: AEMET_PAGE,
        lastKnown: saved && { fetchedAt: saved.fetchedAt, warnings: saved.warnings },
      };
      return ok({
        value,
        freshness: r.ok ? r.value.freshness : freshnessOf('warnings', now(), now(), 'network'),
      });
    },

    satellite: (id, signal) =>
      aged.load<SatelliteTile>(
        {
          ...dated('satellite', zSatelliteTile, API.satellite(id)),
          store: 'satellite',
          key: keyed(GRID + id),
        },
        signal,
      ),

    spots: async () => {
      if (spots) return ok(spots);
      const [config, seafloor, coast] = await Promise.all([
        file(API.spots(), zSpotsConfig),
        file(API.spotsSeafloor(), zSpotsSeafloor),
        file(API.spotsCoast(), zSpotsCoast),
      ]);
      if (!config.ok) return config;
      if (!seafloor.ok) return seafloor;
      if (!coast.ok) return coast;
      const joined = joinSpots(config.value, seafloor.value, coast.value);
      if (joined.length === 0) return invalid;
      return ok((spots = joined));
    },
    gazetteer: () => file(API.gazetteer(), zGazetteer),
    speciesRecords: () => file(API.speciesRecords(), zSpeciesRecords),

    geocode: async (q, near, signal) => {
      const text = q
        .replace(/\p{Cc}/gu, ' ')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 80);
      if ([...text].length < 2) return ok({ results: [] });
      const url = API.geocode(text, near.lat, near.lon);
      const known = searches.get(url);
      if (known) return ok(known);
      return shared.run<GeocodeAnswer>(`geocode ${url}`, signal, async (stop) => {
        const r = await request(net, url, stop);
        if (!r.ok) return r;
        const value = parseJson(zGeocodeAnswer, r.value.bytes);
        if (value.ok) searches.set(url, value.value);
        if (searches.size > SEARCHES_KEPT) searches.delete(searches.keys().next().value!);
        return value;
      });
    },
  };
}

/** The table is good for a year; a series worked out from the model is as old as its forecast. */
const tideFreshness = (s: TideSeries, now: UtcMs, late: number, via: Freshness['via']): Freshness => {
  const f = freshnessOf(s.source.kind === 'port' ? 'tides' : 'ocean', utcMs(s.fetchedAt - late), now, via);
  // Whatever its age, a table that does not reach this moment says nothing about it.
  return coversNow(s, now) ? f : { ...f, level: 'expired' };
};
const isAway = (e: AppError): boolean => ['offline', 'serverUnreachable', 'timeout'].includes(e.code);
