import {
  type CatchEntry,
  type Result,
  type Settings,
  CATCH_EXPORT_VERSION,
  MAX_PHOTO_BYTES,
  PHOTO_TYPES,
  SETTINGS_KEY,
  appError,
  err,
  ok,
  parseCatchExport,
  parseFavourite,
  parseWith,
  readSettings,
  zCatchEntry,
} from '@marea/shared';
import { type DeviceStore } from '../contracts.ts';
import { useApp } from '../app/store.ts';
import { changed, onChange } from './changes.ts';
import { type StoredPhoto, storageError, withDb } from './db.ts';
import { fromBase64, toBase64 } from './transfer.ts';

/** Asks the browser not to clear our data when space runs out. Some ask the user, so only once there is a catch. */
function keepData(): void {
  if (typeof navigator === 'undefined' || !('storage' in navigator)) return;
  navigator.storage.persist?.().catch(() => undefined);
}
const isPhotoType = (t: string): boolean => (PHOTO_TYPES as readonly string[]).includes(t);

async function photoRecords(photos: ReadonlyMap<string, Blob>): Promise<StoredPhoto[] | null> {
  const out: StoredPhoto[] = [];
  for (const [id, blob] of photos) {
    if (!isPhotoType(blob.type) || blob.size > MAX_PHOTO_BYTES) return null;
    out.push({ id, type: blob.type, bytes: await blob.arrayBuffer() });
  }
  return out;
}

export const createDeviceStore = (): DeviceStore => {
  const store: DeviceStore = {
    readSettings: () => {
      try {
        return readSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
      } catch {
        return readSettings(null);
      }
    },
    writeSettings: (settings: Settings) => {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        return ok(undefined);
      } catch (e) {
        return storageError(e);
      }
    },

    favourites: () =>
      withDb(async (db) =>
        (await db.getAll('favourites'))
          .filter((f) => parseFavourite(f).ok)
          .sort((a, b) => a.addedAt - b.addedAt),
      ),
    saveFavourite: async (f) => {
      if (!parseFavourite(f).ok) return err(appError('internal'));
      return announce(await withDb(async (db) => void (await db.put('favourites', f))));
    },
    removeFavourite: async (id) =>
      announce(await withDb(async (db) => void (await db.delete('favourites', id)))),

    /** Newest first. An entry that no longer passes the check is left out, never deleted. */
    catches: () =>
      withDb(async (db) =>
        (await db.getAll('catches'))
          .filter((e) => parseWith(zCatchEntry, e).ok)
          .sort((a, b) => b.caughtAt - a.caughtAt || b.createdAt - a.createdAt),
      ),
    saveCatch: async (entry, newPhotos) => {
      const photos = await photoRecords(newPhotos);
      if (!photos || !parseWith(zCatchEntry, entry).ok) return err(appError('internal'));
      const r = await withDb(async (db) => {
        const tx = db.transaction(['catches', 'photos'], 'readwrite');
        const before = await tx.objectStore('catches').get(entry.id);
        const work: Promise<unknown>[] = [
          tx.objectStore('catches').put(entry),
          ...photos.filter((p) => entry.photoIds.includes(p.id)).map((p) => tx.objectStore('photos').put(p)),
          ...(before?.photoIds ?? [])
            .filter((id) => !entry.photoIds.includes(id))
            .map((id) => tx.objectStore('photos').delete(id)),
          tx.done,
        ];
        await Promise.all(work);
      });
      if (r.ok) keepData();
      return announce(r);
    },
    removeCatch: async (id) =>
      announce(
        await withDb(async (db) => {
          const tx = db.transaction(['catches', 'photos'], 'readwrite');
          const entry = await tx.objectStore('catches').get(id);
          await Promise.all([
            tx.objectStore('catches').delete(id),
            ...(entry?.photoIds ?? []).map((p) => tx.objectStore('photos').delete(p)),
            tx.done,
          ]);
        }),
      ),
    photo: async (id) => {
      const r = await withDb((db) => db.get('photos', id));
      if (!r.ok) return r;
      return r.value ? ok(new Blob([r.value.bytes], { type: r.value.type })) : err(appError('notFound'));
    },

    exportCatches: async () => {
      const all = await store.catches();
      if (!all.ok) return all;
      const photos: { id: string; type: (typeof PHOTO_TYPES)[number]; base64: string }[] = [];
      const entries: CatchEntry[] = [];
      for (const entry of all.value) {
        const kept: string[] = [];
        for (const id of entry.photoIds) {
          const r = await withDb((db) => db.get('photos', id));
          if (!r.ok) return r;
          // A photo that is gone must not make the whole file unreadable.
          if (!r.value) continue;
          kept.push(id);
          const type = r.value.type as (typeof PHOTO_TYPES)[number];
          photos.push({ id, type, base64: toBase64(new Uint8Array(r.value.bytes)) });
        }
        entries.push(kept.length === entry.photoIds.length ? entry : { ...entry, photoIds: kept });
      }
      return ok({
        format: 'marea-catch-log',
        version: CATCH_EXPORT_VERSION,
        exportedAt: useApp.getState().now,
        entries,
        photos,
      });
    },
    importCatches: async (file) => {
      if (!parseCatchExport(file).ok) return err(appError('importInvalid'));
      const photos = new Map<string, StoredPhoto>();
      for (const p of file.photos) {
        photos.set(p.id, { id: p.id, type: p.type, bytes: fromBase64(p.base64).buffer });
      }
      class Clash extends Error {}
      let clash = false;
      const r = await withDb(async (db) => {
        const tx = db.transaction(['catches', 'photos'], 'readwrite');
        const catches = tx.objectStore('catches');
        const images = tx.objectStore('photos');
        try {
          const saved = new Map((await catches.getAll()).map((e) => [e.id, e]));
          const owner = new Map(
            [...saved.values()].flatMap((e) => e.photoIds.map((p) => [p, e.id] as const)),
          );
          let added = 0;
          let updated = 0;
          for (const entry of file.entries) {
            const mine = saved.get(entry.id);
            if (mine && mine.updatedAt >= entry.updatedAt) continue;
            for (const id of entry.photoIds) {
              // A file may not replace the photo of another catch.
              if ((owner.get(id) ?? entry.id) !== entry.id) throw new Clash();
              await images.put(photos.get(id)!);
            }
            for (const id of mine?.photoIds ?? []) if (!entry.photoIds.includes(id)) await images.delete(id);
            await catches.put(entry);
            if (mine) updated++;
            else added++;
          }
          await tx.done;
          return { added, updated };
        } catch (e) {
          clash = e instanceof Clash;
          tx.done.catch(() => undefined);
          try {
            tx.abort();
          } catch {
            // Already aborted by the error itself, for example a full disk.
          }
          throw e;
        }
      });
      if (clash) return err(appError('importInvalid'));
      if (r.ok && r.value.added > 0) keepData();
      return announce(r);
    },
    subscribe: onChange,
  };
  return store;
};

function announce<T>(r: Result<T>): Result<T> {
  if (r.ok) changed();
  return r;
}

/** Deletes the log, its photos and the favourites. Settings and downloaded data stay. The caller asks first. */
export const eraseUserData = async (): Promise<Result<void>> =>
  announce(
    await withDb(async (db) => {
      const tx = db.transaction(['catches', 'photos', 'favourites'], 'readwrite');
      await Promise.all([
        tx.objectStore('catches').clear(),
        tx.objectStore('photos').clear(),
        tx.objectStore('favourites').clear(),
        tx.done,
      ]);
    }),
  );
