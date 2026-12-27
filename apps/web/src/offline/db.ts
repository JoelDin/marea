/**
 * The one IndexedDB database of the app. This folder owns its stores and versions; the data client keeps its
 * copies here through `copies.ts` and never opens a database of its own with the same name.
 */
import { type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames, openDB } from 'idb';
import {
  type Bounds,
  type CatchEntry,
  type Favourite,
  type Result,
  type UtcMs,
  appError,
  err,
  ok,
} from '@marea/shared';

export const DB_NAME = 'marea';

/** Last good answer of the server for one key. `value` is JSON data or an ArrayBuffer. */
export interface StoredCopy {
  readonly key: string;
  readonly fetchedAt: UtcMs;
  readonly value: unknown;
}
/** Bytes instead of a Blob: some browsers lose Blobs kept in a database. */
export interface StoredPhoto {
  readonly id: string;
  readonly type: string;
  readonly bytes: ArrayBuffer;
}
export interface StoredArea {
  readonly id: string;
  readonly name: string;
  readonly bounds: Bounds;
  readonly savedAt: UtcMs;
  readonly bytes: number;
  readonly basemapTiles: number;
  /** False while its files are arriving. Such an area is never listed. */
  readonly complete: boolean;
}
export const COPY_STORES = ['forecast', 'tides', 'warnings', 'satellite'] as const;
export type CopyStore = (typeof COPY_STORES)[number];

export interface MareaDb extends DBSchema {
  forecast: { key: string; value: StoredCopy };
  tides: { key: string; value: StoredCopy };
  warnings: { key: string; value: StoredCopy };
  satellite: { key: string; value: StoredCopy };
  catches: { key: string; value: CatchEntry };
  photos: { key: string; value: StoredPhoto };
  favourites: { key: string; value: Favourite };
  areas: { key: string; value: StoredArea };
}
type Store = StoreNames<MareaDb>;
type Migration = (
  db: IDBPDatabase<MareaDb>,
  tx: IDBPTransaction<MareaDb, Store[], 'versionchange'>,
) => void | Promise<void>;

/**
 * Step n takes a database from version n to n + 1. Published steps are never edited: a change is a new step at
 * the end, and it must keep every catch, photo and favourite.
 */
export const MIGRATIONS: readonly Migration[] = [
  (db) => {
    for (const name of COPY_STORES) db.createObjectStore(name, { keyPath: 'key' });
    for (const name of ['catches', 'photos', 'favourites', 'areas'] as const) {
      db.createObjectStore(name, { keyPath: 'id' });
    }
  },
];

/** Another tab that does not let go of an old version must not leave this one waiting for ever. */
const BLOCKED_WAIT_MS = 4000;
export function openMareaDb(
  onLost: () => void,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<IDBPDatabase<MareaDb>> {
  return new Promise((resolve, reject) => {
    openDB<MareaDb>(DB_NAME, migrations.length, {
      upgrade: (db, from, _to, tx) => {
        const run = async () => {
          for (const step of migrations.slice(from)) await step(db, tx);
        };
        tx.done.catch(() => undefined);
        // A step that fails leaves the database exactly as it was.
        run().catch(() => tx.abort());
      },
      blocked: () => setTimeout(() => reject(new Error('blocked by another tab')), BLOCKED_WAIT_MS),
      // Another tab brings a newer version: let it through instead of blocking it.
      blocking: (_from, _to, event) => {
        (event.target as IDBDatabase).close();
        onLost();
      },
      // The browser closed it, for example because the user cleared the site data.
      terminated: onLost,
    }).then(resolve, reject);
  });
}

let current: Promise<IDBPDatabase<MareaDb>> | null = null;
function connect(): Promise<IDBPDatabase<MareaDb>> {
  if (current) return current;
  const opening: Promise<IDBPDatabase<MareaDb>> = openMareaDb(() => {
    if (current === opening) current = null;
  });
  current = opening;
  // A failed attempt is not kept: storage may be allowed later.
  opening.catch(() => {
    if (current === opening) current = null;
  });
  return opening;
}
/** For tests, and before the database is deleted. */
export async function closeDb(): Promise<void> {
  const db = await current?.catch(() => null);
  current = null;
  db?.close();
}

const nameOf = (e: unknown): string =>
  typeof e === 'object' && e !== null && 'name' in e ? String(e.name) : '';
export const storageError = (e: unknown) =>
  err(appError(nameOf(e) === 'QuotaExceededError' ? 'storageFull' : 'storageUnavailable'));

/** Runs one piece of storage work. A connection the browser closed meanwhile is opened again, once. */
export async function withDb<T>(work: (db: IDBPDatabase<MareaDb>) => Promise<T>): Promise<Result<T>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return ok(await work(await connect()));
    } catch (e) {
      if (attempt === 0 && nameOf(e) === 'InvalidStateError') {
        current = null;
        continue;
      }
      return storageError(e);
    }
  }
}
