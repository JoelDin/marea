import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DAY, HOUR, SECOND, z } from '@marea/shared';
import { describe, expect, it, vi } from 'vitest';
import { NOW, clock, quiet, tempDir } from '../testing.ts';
import { ServiceError } from '../upstream/errors.ts';
import { RevalidatingCache } from './revalidate.ts';
import { type Quotas, CacheStore, QUOTAS, jsonBytes } from './store.ts';

const bytes = (n: number, fill = 1) => new Uint8Array(n).fill(fill);
const entry = (n: number, fill = 1) => ({ fetchedAt: NOW, body: bytes(n, fill) });
const small: Quotas = { ...QUOTAS, forecastElsewhere: { bytes: 3000, files: 100 } };

describe('store', () => {
  it('survives a restart, with its dates', async () => {
    const dir = await tempDir();
    await new CacheStore({ dir }).put('tides', 'a', entry(10, 7));
    expect(await new CacheStore({ dir }).get('tides', 'a')).toEqual(entry(10, 7));
  });
  it('places elsewhere push out each other, never Galicia', async () => {
    const dir = await tempDir();
    const store = new CacheStore({ dir, quotas: small, memoryBytes: 0 });
    await store.put('forecastGalicia', 'xove', entry(2000));
    for (let i = 0; i < 20; i++) await store.put('forecastElsewhere', `t${i}`, entry(1000));
    expect((await store.usage('forecastElsewhere')).bytes).toBeLessThanOrEqual(3000);
    expect(await store.get('forecastElsewhere', 't0')).toBeNull();
    expect(await store.get('forecastElsewhere', 't19')).not.toBeNull();
    expect(await store.get('forecastGalicia', 'xove')).not.toBeNull();
  });
  it('all rooms together fit in 500 MB', () => {
    const total = Object.values(QUOTAS).reduce((n, q) => n + q.bytes, 0);
    expect(total).toBeLessThanOrEqual(500 * 1024 * 1024);
  });
  it('deletes a damaged file and counts it as missing', async () => {
    const dir = await tempDir();
    await new CacheStore({ dir }).put('tides', 'a', entry(100));
    const [name] = await readdir(join(dir, 'tides'));
    const path = join(dir, 'tides', name!);
    const data = await readFile(path);
    data[data.length - 1] = 99;
    await writeFile(path, data);
    expect(await new CacheStore({ dir }).get('tides', 'a')).toBeNull();
    expect(await readdir(join(dir, 'tides'))).toEqual([]);
  });
  it('works in memory when the disk cannot be used', async () => {
    const file = join(await tempDir(), 'file');
    await writeFile(file, 'not a folder');
    const store = new CacheStore({ dir: file });
    await store.put('tides', 'a', entry(5));
    expect(await store.get('tides', 'a')).toEqual(entry(5));
  });
});

describe('revalidation', () => {
  const setup = () => {
    const time = clock();
    const cache = new RevalidatingCache(new CacheStore({ dir: null }), time.now, quiet);
    const load = vi.fn((): Promise<Uint8Array<ArrayBuffer>> => Promise.resolve(bytes(1, 1)));
    const get = (beforeLoad?: () => void) =>
      cache.get({ kind: 'tides', key: 'k', soft: HOUR, hard: 5 * HOUR, load, beforeLoad });
    return { time, load, get };
  };
  it('a copy in the format of another version counts as missing', async () => {
    const store = new CacheStore({ dir: null });
    const cache = new RevalidatingCache(store, clock().now, quiet);
    const good = jsonBytes({ list: [] });
    const load = vi.fn(() => Promise.resolve(good));
    for (const body of [jsonBytes({ older: 1 }), bytes(4)]) {
      await store.put('satellite', 'k', { fetchedAt: NOW, body });
      const schema = z.object({ list: z.array(z.number()) });
      const got = await cache.get({ kind: 'satellite', key: 'k', soft: HOUR, hard: HOUR, schema, load });
      expect(got).toMatchObject({ outcome: 'miss', body: good });
    }
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('ten requests at once make one call', async () => {
    const { load, get } = setup();
    const all = await Promise.all(Array.from({ length: 10 }, () => get()));
    expect(load).toHaveBeenCalledTimes(1);
    expect(all.every((x) => x.body[0] === 1)).toBe(true);
  });
  it('answers with the old copy and renews it behind', async () => {
    const { time, load, get } = setup();
    expect((await get()).outcome).toBe('miss');
    expect((await get()).outcome).toBe('hit');
    time.advance(2 * HOUR);
    load.mockResolvedValueOnce(bytes(1, 2));
    expect(await get()).toMatchObject({ outcome: 'stale', fetchedAt: NOW });
    await vi.waitFor(async () => expect((await get()).body[0]).toBe(2));
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('past the hard limit waits, and a failure still gives the copy up to seven days', async () => {
    const { time, load, get } = setup();
    await get();
    load.mockRejectedValue(new ServiceError('upstreamDown', 'down'));
    time.advance(6 * HOUR);
    expect(await get()).toMatchObject({ outcome: 'stale', fetchedAt: NOW });
    time.advance(7 * DAY);
    await expect(get()).rejects.toMatchObject({ code: 'upstreamDown' });
  });
  it('leaves a failing key alone, longer each time, and says how long', async () => {
    const { time, load, get } = setup();
    load.mockRejectedValue(new ServiceError('upstreamInvalid', 'bad'));
    await expect(get()).rejects.toMatchObject({ code: 'upstreamInvalid' });
    await expect(get()).rejects.toMatchObject({ code: 'upstreamInvalid', retryAfter: 15 });
    expect(load).toHaveBeenCalledTimes(1);
    time.advance(15 * SECOND);
    await expect(get()).rejects.toThrow();
    await expect(get()).rejects.toMatchObject({ retryAfter: 30 });
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('a visitor over the limit gets saved copies but no new calls', async () => {
    const { load, get } = setup();
    const refuse = () => {
      throw new ServiceError('rateLimited', 'too many', 5);
    };
    await expect(get(refuse)).rejects.toMatchObject({ code: 'rateLimited' });
    expect(load).not.toHaveBeenCalled();
    await get();
    expect((await get(refuse)).outcome).toBe('hit');
  });
});
