import 'fake-indexeddb/auto';
import { DEFAULT_POINT, type Meta, type Result, appError, err, ok } from '@marea/shared';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApp } from '../app/store.ts';
import { type DataClient, type Loaded } from '../contracts.ts';
import { MAX_PARALLEL, MAX_TILES, createOfflineAreas, planArea } from './areas.ts';
import { AREA_CACHE } from './cacheKeys.ts';
import { DB_NAME, closeDb } from './db.ts';
import { boundsAround } from './SavedAreas.tsx';
import { NOW } from './testing.ts';

/** Cache Storage in memory: just what the areas use. */
class MemoryCaches {
  readonly stores = new Map<string, Map<string, Response>>();
  open = (name: string) => {
    const store = this.stores.get(name) ?? new Map<string, Response>();
    this.stores.set(name, store);
    return Promise.resolve({ put: (key: string, r: Response) => Promise.resolve(void store.set(key, r)) });
  };
  keys = () => Promise.resolve([...this.stores.keys()]);
  delete = (name: string) => Promise.resolve(this.stores.delete(name));
}
const small = boundsAround(DEFAULT_POINT, 5);
const meta: Meta = {
  version: 't', mode: 'live', now: NOW, fixedNow: NOW, budgetExhausted: false, basemapTiles: 'https://tiles.openfreemap.org/planet',
}; // prettier-ignore
const loaded = <T>(value: T): Result<Loaded<T>> =>
  ok({ value, freshness: { level: 'fresh', fetchedAt: NOW, ageMs: 0, via: 'network' } });
const data = {
  forecastBytes: vi.fn(() => Promise.resolve(loaded(new ArrayBuffer(100)))),
  tides: vi.fn(() => Promise.resolve(loaded({}))),
};
const makeData = () => data as unknown as DataClient;
let memory: MemoryCaches;
let asked: string[];
let running: number;
let most: number;
const serve = (tile: (url: string) => Response) =>
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const url = input;
    init?.signal?.throwIfAborted();
    asked.push(url);
    if (url.endsWith('/planet'))
      return new Response(
        JSON.stringify({ tiles: ['https://tiles.openfreemap.org/planet/20261220_pt/{z}/{x}/{y}.pbf'] }),
      );
    if (!url.includes('openfreemap'))
      return new Response('data', { headers: { 'content-type': 'application/octet-stream' } });
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r));
    running--;
    return tile(url);
  });
const good = () => new Response('tile');
const save = (
  signal = new AbortController().signal,
  onProgress: (done: number, total: number) => void = () => undefined,
) => createOfflineAreas(makeData).save('Casa', small, onProgress, signal);

beforeEach(async () => {
  await closeDb();
  await deleteDB(DB_NAME);
  memory = new MemoryCaches();
  asked = [];
  running = most = 0;
  vi.stubGlobal('caches', memory);
  useApp.getState().setMeta(meta);
  useApp.getState().setOnline(true);
  serve(good);
});
afterEach(() => vi.unstubAllGlobals());

describe('saving an area', () => {
  it('downloads nothing to make the estimate, and refuses more than the terms allow', async () => {
    const areas = createOfflineAreas(makeData);
    const fits = await areas.estimate(boundsAround(DEFAULT_POINT, 30));
    expect(fits.ok && fits.value.tiles).toBeLessThanOrEqual(MAX_TILES);
    expect(await areas.estimate(boundsAround(DEFAULT_POINT, 100))).toMatchObject({
      ok: false,
      error: { code: 'badRequest' },
    });
    expect(await areas.estimate({ west: 1, east: 0, south: 1, north: 0 })).toMatchObject({ ok: false });
    expect(asked).toEqual([]);
    expect(
      await areas.save('x', boundsAround(DEFAULT_POINT, 100), () => undefined, new AbortController().signal),
    ).toMatchObject({ ok: false });
    expect(asked).toEqual([]);
  });
  it('stores map, ground, forecast and tides, at most four at a time, and lists the area', async () => {
    const steps: number[] = [];
    let total = 0;
    const r = await save(undefined, (done, all) => {
      steps.push(done);
      total = all;
    });
    expect(r).toMatchObject({ ok: true, value: { name: 'Casa', basemapTiles: planArea(small).tiles } });
    expect(most).toBeLessThanOrEqual(MAX_PARALLEL);
    expect(steps.at(-1)).toBe(total);
    const keys = [...[...memory.stores.values()][0]!.keys()];
    expect(keys).toContain('/saved-basemap/tiles.json');
    expect(keys.some((k) => /^\/saved-basemap\/14\/\d+\/\d+$/.test(k))).toBe(true);
    expect(keys.some((k) => k.startsWith('/tiles/v1/coast/0_'))).toBe(true);
    expect(data.forecastBytes).toHaveBeenCalled();
    expect(data.tides).toHaveBeenCalled();
    expect(await createOfflineAreas(makeData).list()).toEqual([r.ok && r.value]);
  });
  it('treats 200 without bytes as a failure: one hole is left blank, a map full of them is not saved', async () => {
    let holes = 0;
    serve((url) => (url.includes('/5/') && holes++ < 2 ? new Response('') : good()));
    const r = await save();
    expect(r).toMatchObject({ ok: true, value: { basemapTiles: planArea(small).tiles - 1 } });
    for (const stored of memory.stores.values())
      for (const [, v] of stored) expect((await v.clone().arrayBuffer()).byteLength).toBeGreaterThan(0);
    serve(() => new Response(''));
    expect(await save()).toMatchObject({ ok: false, error: { code: 'upstreamDown' } });
    expect(memory.stores.size).toBe(1);
  });
  it('leaves nothing behind when it is cancelled', async () => {
    const abort = new AbortController();
    const r = await save(abort.signal, (done) => done === 10 && abort.abort());
    expect(r.ok).toBe(false);
    expect(memory.stores.size).toBe(0);
    expect(await createOfflineAreas(makeData).list()).toEqual([]);
  });
  it('leaves nothing behind when the forecast fails', async () => {
    data.forecastBytes.mockResolvedValueOnce(err(appError('upstreamDown')));
    expect(await save()).toMatchObject({ ok: false, error: { code: 'upstreamDown' } });
    expect(memory.stores.size).toBe(0);
  });
  it('keeps three at most, removes one with all its files, and forgets one the browser cleared', async () => {
    for (let i = 0; i < 3; i++) expect((await save()).ok).toBe(true);
    expect(await save()).toMatchObject({ ok: false, error: { code: 'storageFull' } });
    const areas = createOfflineAreas(makeData);
    const [first, second] = await areas.list();
    await areas.remove(first!.id);
    expect(memory.stores.has(AREA_CACHE + first!.id)).toBe(false);
    memory.stores.delete(AREA_CACHE + second!.id);
    expect(await areas.list()).toHaveLength(1);
  });
});
