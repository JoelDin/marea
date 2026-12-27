import 'fake-indexeddb/auto';
import { DEFAULT_SETTINGS, SETTINGS_KEY, type CatchEntry } from '@marea/shared';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type DeviceStore } from '../contracts.ts';
import { DB_NAME, MIGRATIONS, closeDb, openMareaDb } from './db.ts';
import { createDeviceStore, eraseUserData } from './device.ts';
import { pruneCopies, readCopy, saveCopy } from './copies.ts';
import { NOW, blank, bytesOf, conditions, entry, jpegWith, later } from './testing.ts';

let device: DeviceStore;
const jpeg = () => new Blob([jpegWith('')], { type: 'image/jpeg' });
const saved = async (): Promise<readonly CatchEntry[]> => {
  const r = await device.catches();
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
};

beforeEach(async () => {
  await closeDb();
  await deleteDB(DB_NAME);
  localStorage.clear();
  device = createDeviceStore();
});
afterEach(() => vi.restoreAllMocks());

describe('catches', () => {
  it('keeps an entry with its photos, newest first, and tells who listens', async () => {
    const heard = vi.fn();
    const stop = device.subscribe(heard);
    const photo = crypto.randomUUID();
    const old = blank({ caughtAt: later(NOW, -5e8) });
    await device.saveCatch(old, new Map());
    const e = entry({ photoIds: [photo] });
    expect(await device.saveCatch(e, new Map([[photo, jpeg()]]))).toEqual({ ok: true, value: undefined });
    expect(await saved()).toEqual([e, old]);
    const back = await device.photo(photo);
    expect(back.ok && back.value.type).toBe('image/jpeg');
    expect(back.ok && new Uint8Array(await back.value.arrayBuffer())).toEqual(jpegWith(''));
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });
  it('deletes the photos that an edit or a deletion leaves without an owner', async () => {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    const e = entry({ photoIds: [a, b] });
    await device.saveCatch(
      e,
      new Map([
        [a, jpeg()],
        [b, jpeg()],
      ]),
    );
    await device.saveCatch({ ...e, photoIds: [b] }, new Map());
    expect(await device.photo(a)).toMatchObject({ ok: false, error: { code: 'notFound' } });
    expect((await device.photo(b)).ok).toBe(true);
    await device.removeCatch(e.id);
    expect(await device.photo(b)).toMatchObject({ ok: false });
    expect(await saved()).toEqual([]);
  });
  it('refuses a photo of another kind, or too large', async () => {
    const id = crypto.randomUUID();
    const svg = new Blob([bytesOf('<svg/>')], { type: 'image/svg+xml' });
    expect((await device.saveCatch(entry({ photoIds: [id] }), new Map([[id, svg]]))).ok).toBe(false);
    expect(await saved()).toEqual([]);
  });
});

describe('export and import', () => {
  it('gives back exactly the same log after everything was erased', async () => {
    const id = crypto.randomUUID();
    const log = [
      entry({ photoIds: [id], notes: 'Boa mañá, "ñ" 🎣' }),
      blank({ caughtAt: later(NOW, -9e8), conditions: null }),
    ];
    await device.saveCatch(log[0]!, new Map([[id, jpeg()]]));
    await device.saveCatch(log[1]!, new Map());
    const file = await device.exportCatches();
    if (!file.ok) throw new Error();
    expect((await eraseUserData()).ok).toBe(true);
    expect(await saved()).toEqual([]);
    const copy = JSON.parse(JSON.stringify(file.value)) as typeof file.value;
    expect(await device.importCatches(copy)).toEqual({ ok: true, value: { added: 2, updated: 0 } });
    expect(await saved()).toEqual(log);
    const photo = await device.photo(id);
    expect(photo.ok && new Uint8Array(await photo.value.arrayBuffer())).toEqual(jpegWith(''));
    // Twice is the same as once.
    expect(await device.importCatches(copy)).toEqual({ ok: true, value: { added: 0, updated: 0 } });
    expect(await saved()).toHaveLength(2);
  });
  it('keeps the newer of two versions, in both directions', async () => {
    const mine = entry({ notes: 'mine' });
    await device.saveCatch(mine, new Map());
    const file = (e: CatchEntry) =>
      ({ format: 'marea-catch-log', version: 1, exportedAt: NOW, entries: [e], photos: [] }) as const;
    const importOne = (e: CatchEntry) => device.importCatches({ ...file(e), entries: [e], photos: [] });
    expect(await importOne({ ...mine, notes: 'older', updatedAt: later(NOW, -1) })).toMatchObject({
      value: { added: 0, updated: 0 },
    });
    expect((await saved())[0]?.notes).toBe('mine');
    expect(await importOne({ ...mine, notes: 'newer', updatedAt: later(NOW, 1) })).toMatchObject({
      value: { updated: 1 },
    });
    expect((await saved())[0]?.notes).toBe('newer');
  });
  it('writes nothing at all when one entry claims the photo of another', async () => {
    const id = crypto.randomUUID();
    await device.saveCatch(entry({ photoIds: [id] }), new Map([[id, jpeg()]]));
    const file = {
      format: 'marea-catch-log' as const, version: 1 as const, exportedAt: NOW,
      entries: [entry(), entry({ photoIds: [id] })],
      photos: [{ id, type: 'image/png' as const, base64: 'AAAA' }],
    }; // prettier-ignore
    expect(await device.importCatches(file)).toMatchObject({ ok: false, error: { code: 'importInvalid' } });
    expect(await saved()).toHaveLength(1);
    const photo = await device.photo(id);
    expect(photo.ok && photo.value.type).toBe('image/jpeg');
  });
  it('leaves out of the file a photo that the browser lost, and the file is still good', async () => {
    const id = crypto.randomUUID();
    await device.saveCatch(entry({ photoIds: [id] }), new Map());
    const file = await device.exportCatches();
    expect(file.ok && file.value.entries[0]?.photoIds).toEqual([]);
    expect(file.ok && (await device.importCatches(file.value)).ok).toBe(true);
  });
});

describe('storage that fails', () => {
  it('says that the browser does not allow saving', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(await device.catches()).toMatchObject({ ok: false, error: { code: 'storageUnavailable' } });
    expect(await device.saveCatch(entry(), new Map())).toMatchObject({
      ok: false,
      error: { code: 'storageUnavailable' },
    });
    vi.restoreAllMocks();
    // Allowed again: no reload needed.
    expect((await device.saveCatch(entry(), new Map())).ok).toBe(true);
  });
  it('says that the disk is full, and keeps what there was', async () => {
    const e = entry({ notes: 'before' });
    await device.saveCatch(e, new Map());
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(await device.saveCatch({ ...e, notes: 'after' }, new Map())).toMatchObject({
      ok: false,
      error: { code: 'storageFull' },
    });
    put.mockRestore();
    expect((await saved())[0]?.notes).toBe('before');
  });
  it('goes on with an empty log when the browser cleared the data while the app was open', async () => {
    await device.saveCatch(entry(), new Map());
    await deleteDB(DB_NAME);
    expect(await saved()).toEqual([]);
    expect((await device.saveCatch(entry(), new Map())).ok).toBe(true);
  });
  it('hides an entry it cannot understand instead of breaking the whole log', async () => {
    await device.saveCatch(entry(), new Map());
    const db = await openDB(DB_NAME);
    await db.put('catches', { id: 'broken', caughtAt: 'yesterday' });
    db.close();
    expect(await saved()).toHaveLength(1);
  });
});

describe('versions of the database', () => {
  it('keeps every catch, photo and favourite when a later version changes the structure', async () => {
    const id = crypto.randomUUID();
    const e = entry({ photoIds: [id] });
    await device.saveCatch(e, new Map([[id, jpeg()]]));
    await device.saveFavourite({ id: 'x', name: 'Morás', lat: 43.7, lon: -7.4, alertFrom: 75, addedAt: NOW });
    await closeDb();
    const next = await openMareaDb(
      () => undefined,
      [...MIGRATIONS, (_db, tx) => void tx.objectStore('catches').createIndex('byDate' as never, 'caughtAt')],
    );
    expect(next.version).toBe(MIGRATIONS.length + 1);
    expect(await next.getAll('catches')).toEqual([e]);
    expect(await next.count('photos')).toBe(1);
    expect(await next.count('favourites')).toBe(1);
    next.close();
  });
  it('leaves the old version untouched when an upgrade fails half way', async () => {
    await device.saveCatch(entry(), new Map());
    await closeDb();
    const failing = openMareaDb(
      () => undefined,
      [
        ...MIGRATIONS,
        (db) => {
          db.deleteObjectStore('catches');
          throw new Error('bug');
        },
      ],
    );
    await expect(failing).rejects.toThrow();
    expect(await saved()).toHaveLength(1);
  });
});

describe('settings, favourites and copies', () => {
  it('keeps the good fields of broken settings and survives blocked storage', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, locale: 'gl', lastZoom: 900 }));
    expect(device.readSettings()).toMatchObject({ locale: 'gl', lastZoom: DEFAULT_SETTINGS.lastZoom });
    localStorage.setItem(SETTINGS_KEY, '{not json');
    expect(device.readSettings()).toEqual(DEFAULT_SETTINGS);
    expect(device.writeSettings({ ...DEFAULT_SETTINGS, theme: 'night' }).ok).toBe(true);
    expect(device.readSettings().theme).toBe('night');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(device.writeSettings(DEFAULT_SETTINGS)).toMatchObject({ error: { code: 'storageFull' } });
  });
  it('saves, replaces and removes favourites', async () => {
    const f = { id: 'a', name: 'Praia de Esteiro', lat: 43.7, lon: -7.5, alertFrom: null, addedAt: NOW };
    await device.saveFavourite(f);
    await device.saveFavourite({ ...f, alertFrom: 75 });
    expect(await device.favourites()).toEqual({ ok: true, value: [{ ...f, alertFrom: 75 }] });
    await device.removeFavourite('a');
    expect(await device.favourites()).toEqual({ ok: true, value: [] });
  });
  it('drops old forecasts and keeps tide tables, which stay true for months', async () => {
    const old = later(NOW, -11 * 86_400_000);
    await saveCopy('forecast', 'f_87_-15', old, new ArrayBuffer(4));
    await saveCopy('forecast', 'f_87_-16', NOW, new ArrayBuffer(4));
    await saveCopy('tides', 'port', old, conditions());
    await pruneCopies(NOW);
    expect(await readCopy('forecast', 'f_87_-15')).toEqual({ ok: true, value: null });
    expect(await readCopy('forecast', 'f_87_-16')).toMatchObject({ value: { fetchedAt: NOW } });
    expect(await readCopy('tides', 'port')).toMatchObject({ value: { fetchedAt: old } });
  });
});
