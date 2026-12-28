import {
  type AppError,
  type Bounds,
  type LatLon,
  API,
  EUROPE_BOUNDS,
  HOUR,
  appError,
  err,
  forecastTilesFor,
  groundTilesFor,
  inBounds,
  ok,
} from '@marea/shared';
import { sitePath, siteFetch } from '../app/site.ts';
import { useApp } from '../app/store.ts';
import { type DataClient, type OfflineAreas, type SavedArea } from '../contracts.ts';
import { createDataClient } from '../data/index.ts';
import { setBusy } from './busy.ts';
import { AREA_CACHE, SAVED_TILEJSON_KEY, savedTileKey } from './cacheKeys.ts';
import { changed } from './changes.ts';
import { type StoredArea, storageError, withDb } from './db.ts';
import { AREA_MAX_ZOOM, AREA_MIN_ZOOM, countTiles, tilesFor } from './tiles.ts';

/** OpenFreeMap's terms for one offline download. */
export const MAX_TILES = 3000;
export const MAX_BASEMAP_BYTES = 50_000_000;
export const MAX_PARALLEL = 4;
export const MAX_AREAS = 3;

/** Mean size of an unpacked base map tile, measured on the Galician coast on 2026-12-27, half of it sea. */
const TILE_BYTES: Readonly<Record<number, number>> = {
  5: 260_000, 6: 145_000, 7: 110_000, 8: 125_000, 9: 46_000, 10: 54_000, 11: 19_000, 12: 16_000, 13: 9_000, 14: 6_000,
}; // prettier-ignore
/** Seafloor and coast together, and one forecast tile. Upper end of what the architecture expects. */
const GROUND_PAIR_BYTES = 110_000;
const FORECAST_BYTES = 118_000;
const TIDES_AND_NAMES_BYTES = 200_000;

/** A crash or a closed tab leaves an unfinished area. After this long nobody can still be writing it. */
const ABANDONED_MS = HOUR;
/** Tiles that fail twice are left blank, but not many: a map with holes is not a saved map. */
const MAX_MISSING_SHARE = 0.02;

const valid = (b: Bounds): boolean =>
  b.west < b.east &&
  b.south < b.north &&
  inBounds({ lat: b.south, lon: b.west }, EUROPE_BOUNDS) &&
  inBounds({ lat: b.north, lon: b.east }, EUROPE_BOUNDS);

export interface Plan {
  readonly tiles: number;
  readonly basemapBytes: number;
  readonly bytes: number;
  readonly tooLarge: boolean;
}
/** Arithmetic only: nothing is downloaded to make an estimate. */
export function planArea(b: Bounds): Plan {
  let tiles = 0;
  let basemapBytes = 0;
  for (let z = AREA_MIN_ZOOM; z <= AREA_MAX_ZOOM; z++) {
    const n = countTiles(b, z);
    tiles += n;
    basemapBytes += n * (TILE_BYTES[z] ?? 0);
  }
  const tooLarge = tiles > MAX_TILES || basemapBytes > MAX_BASEMAP_BYTES;
  const own = tooLarge
    ? 0
    : (groundTilesFor(b, 0).length + groundTilesFor(b, 1).length) * GROUND_PAIR_BYTES +
      forecastTilesFor(b).length * FORECAST_BYTES +
      TIDES_AND_NAMES_BYTES;
  return { tiles, basemapBytes, bytes: basemapBytes + own, tooLarge };
}

class Stop extends Error {
  readonly reason: AppError;
  constructor(reason: AppError) {
    super(reason.code);
    this.reason = reason;
  }
}

/** Runs the jobs a few at a time. The first error stops the rest. */
export async function inParallel(
  jobs: readonly (() => Promise<void>)[],
  limit: number,
  signal: AbortSignal,
): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < jobs.length && !failed) {
      signal.throwIfAborted();
      try {
        await jobs[next++]!();
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
}

/** Points whose tide series an area needs: a grid fine enough to meet every port or model tile in it. */
function tidePoints(b: Bounds): LatLon[] {
  const steps = (span: number) => Math.max(1, Math.ceil(span / 0.25));
  const ny = steps(b.north - b.south);
  const nx = steps(b.east - b.west);
  const out: LatLon[] = [];
  for (let y = 0; y <= ny; y++)
    for (let x = 0; x <= nx; x++)
      out.push({ lat: b.south + ((b.north - b.south) * y) / ny, lon: b.west + ((b.east - b.west) * x) / nx });
  return out;
}

async function basemapIndex(
  signal: AbortSignal,
): Promise<{ readonly text: string; readonly template: string }> {
  let url = useApp.getState().meta?.basemapTiles;
  if (!url) {
    const r = await siteFetch(API.meta(), { signal });
    url = ((await r.json()) as { basemapTiles?: string }).basemapTiles;
  }
  if (!url) throw new Stop(appError('upstreamInvalid'));
  const answer = await fetch(url, { signal, cache: 'no-cache' });
  if (!answer.ok) throw new Stop(appError('upstreamDown'));
  const text = await answer.text();
  let template: unknown;
  try {
    template = (JSON.parse(text) as { tiles?: unknown[] }).tiles?.[0];
  } catch {
    template = null;
  }
  if (typeof template !== 'string' || !template.includes('{z}')) throw new Stop(appError('upstreamInvalid'));
  // The local test map writes it relative to the site.
  return { text, template: template.startsWith('/') ? location.origin + template : template };
}

export const createOfflineAreas = (makeData: () => DataClient = createDataClient): OfflineAreas => {
  let data: DataClient | null = null;

  const save: OfflineAreas['save'] = async (name, bounds, onProgress, signal) => {
    const plan = planArea(bounds);
    if (!valid(bounds) || plan.tooLarge) return err(appError('badRequest'));
    if (typeof caches === 'undefined') return err(appError('storageUnavailable'));
    if ((await list()).length >= MAX_AREAS) return err(appError('storageFull'));
    if (!useApp.getState().online) return err(appError('offline'));

    const id = crypto.randomUUID();
    const cacheName = AREA_CACHE + id;
    const record: StoredArea = {
      id,
      name: name.trim().slice(0, 120),
      bounds,
      savedAt: useApp.getState().now,
      bytes: 0,
      basemapTiles: 0,
      complete: false,
    };
    const started = await withDb(async (db) => void (await db.put('areas', record)));
    if (!started.ok) return started;
    setBusy('area', true);
    try {
      const cache = await caches.open(cacheName);
      const client = (data ??= makeData());
      let basemapBytes = 0;
      let ownBytes = 0;
      let stored = 0;
      let missing = 0;
      let done = 0;

      const index = await basemapIndex(signal);
      await cache.put(
        SAVED_TILEJSON_KEY,
        new Response(index.text, { headers: { 'content-type': 'application/json' } }),
      );
      const tiles = tilesFor(bounds);
      const ownFiles = [...groundTilesFor(bounds, 1), ...groundTilesFor(bounds, 0)].flatMap((t) => [
        API.seafloor(t),
        API.coast(t),
      ]);
      ownFiles.push(API.spots(), API.spotsSeafloor(), API.spotsCoast(), API.gazetteer());
      const forecasts = forecastTilesFor(bounds);
      const tides = tidePoints(bounds);
      const total = tiles.length + ownFiles.length + forecasts.length + tides.length;
      const step = () => onProgress(++done, total);
      onProgress(0, total);

      const tileJobs = tiles.map(({ z, x, y }) => async () => {
        const url = index.template
          .replace('{z}', String(z))
          .replace('{x}', String(x))
          .replace('{y}', String(y));
        const body = (await tileBytes(url, signal)) ?? (await tileBytes(url, signal));
        if (body) {
          basemapBytes += body.byteLength;
          if (basemapBytes > MAX_BASEMAP_BYTES) throw new Stop(appError('badRequest'));
          await cache.put(
            savedTileKey(z, x, y),
            new Response(body, { headers: { 'content-type': 'application/x-protobuf' } }),
          );
          stored++;
        } else if (++missing > Math.max(2, tiles.length * MAX_MISSING_SHARE)) {
          throw new Stop(appError('upstreamDown'));
        }
        step();
      });
      const ownJobs = ownFiles.map((path) => async () => {
        const answer = await siteFetch(path, { signal });
        // A square with no sea has no ground file: that is an answer, not a failure.
        if (answer.ok && !(answer.headers.get('content-type') ?? '').startsWith('text/html')) {
          const body = await answer.arrayBuffer();
          ownBytes += body.byteLength;
          if (body.byteLength > 0) {
            const type = answer.headers.get('content-type') ?? 'application/octet-stream';
            await cache.put(sitePath(path), new Response(body, { headers: { 'content-type': type } }));
          }
        } else if (answer.status !== 404 && !answer.ok) {
          throw new Stop(appError('serverUnreachable'));
        }
        step();
      });
      // The data client keeps these with their age, as any other forecast.
      const forecastJobs = forecasts.map((tile) => async () => {
        const r = await client.forecastBytes(tile, signal);
        if (r.ok) ownBytes += r.value.value.byteLength;
        else if (!['notFound', 'outsideCoverage'].includes(r.error.code)) throw new Stop(r.error);
        step();
      });
      const tideJobs = tides.map((point) => async () => {
        const r = await client.tides(point, signal);
        if (!r.ok && !['notFound', 'outsideCoverage', 'upstreamDown'].includes(r.error.code))
          throw new Stop(r.error);
        step();
      });

      await inParallel([...forecastJobs, ...tideJobs, ...ownJobs, ...tileJobs], MAX_PARALLEL, signal);
      signal.throwIfAborted();
      const area: StoredArea = {
        ...record,
        bytes: basemapBytes + ownBytes,
        basemapTiles: stored,
        complete: true,
      };
      const finished = await withDb(async (db) => void (await db.put('areas', area)));
      if (!finished.ok) throw new Stop(finished.error);
      changed();
      return ok(publicArea(area));
    } catch (e) {
      await discard(id);
      if (signal.aborted) return err(appError('internal'));
      if (e instanceof Stop) return err(e.reason);
      if (e instanceof TypeError) return err(appError(navigator.onLine ? 'serverUnreachable' : 'offline'));
      return storageError(e);
    } finally {
      setBusy('area', false);
    }
  };

  const discard = async (id: string): Promise<void> => {
    if (typeof caches !== 'undefined') await caches.delete(AREA_CACHE + id).catch(() => false);
    await withDb((db) => db.delete('areas', id));
  };

  const list = async (): Promise<readonly SavedArea[]> => {
    const all = await withDb((db) => db.getAll('areas'));
    if (!all.ok) return [];
    const now = useApp.getState().now;
    const names = typeof caches === 'undefined' ? [] : await caches.keys().catch(() => []);
    const out: StoredArea[] = [];
    for (const a of all.value) {
      const abandoned = !a.complete && Math.abs(now - a.savedAt) > ABANDONED_MS;
      // The browser can clear the files and keep the record: an area without files is not saved.
      const lost = a.complete && !names.includes(AREA_CACHE + a.id);
      if (abandoned || lost) await discard(a.id);
      else if (a.complete) out.push(a);
    }
    return out.sort((a, b) => b.savedAt - a.savedAt).map(publicArea);
  };

  return {
    estimate: (bounds) => {
      const { tiles, bytes, tooLarge } = planArea(bounds);
      return Promise.resolve(valid(bounds) && !tooLarge ? ok({ tiles, bytes }) : err(appError('badRequest')));
    },
    save,
    list,
    remove: async (id) => {
      await discard(id);
      changed();
    },
  };
};

const publicArea = ({ id, name, bounds, savedAt, bytes, basemapTiles }: StoredArea): SavedArea => ({
  id,
  name,
  bounds,
  savedAt,
  bytes,
  basemapTiles,
});

/** null = the tile failed: an error, or OpenFreeMap's 200 without a single byte. */
async function tileBytes(url: string, signal: AbortSignal): Promise<ArrayBuffer | null> {
  try {
    const answer = await fetch(url, { signal });
    if (!answer.ok) return null;
    const body = await answer.arrayBuffer();
    return body.byteLength === 0 ? null : body;
  } catch (e) {
    if (signal.aborted) throw e;
    return null;
  }
}
