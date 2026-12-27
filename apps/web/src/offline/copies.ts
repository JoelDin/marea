/**
 * Saved copies of server answers: forecast, tides, warnings and satellite. The data client writes and reads
 * them here and decides what their age means; this file only keeps them.
 */
import { type Result, DAY, type UtcMs, ok } from '@marea/shared';
import { type CopyStore, type StoredCopy, COPY_STORES, withDb } from './db.ts';

/** Copies older than this are deleted. Tide tables stay useful for months, and warnings are one small list. */
const KEEP: Record<CopyStore, number> = {
  forecast: 10 * DAY,
  satellite: 21 * DAY,
  tides: 120 * DAY,
  warnings: 10 * DAY,
};

export const saveCopy = async (
  store: CopyStore,
  key: string,
  fetchedAt: UtcMs,
  value: unknown,
): Promise<Result<void>> =>
  withDb(async (db) => {
    await db.put(store, { key, fetchedAt, value });
  });

/** `null` = nothing saved. The value comes from our own database, but check it: an old version wrote it. */
export const readCopy = async (store: CopyStore, key: string): Promise<Result<StoredCopy | null>> =>
  withDb(async (db) => (await db.get(store, key)) ?? null);

export async function pruneCopies(now: UtcMs): Promise<Result<void>> {
  for (const store of COPY_STORES) {
    const r = await withDb(async (db) => {
      const tx = db.transaction(store, 'readwrite');
      for await (const cursor of tx.store) {
        if (now - cursor.value.fetchedAt > KEEP[store]) await cursor.delete();
      }
      await tx.done;
    });
    if (!r.ok) return r;
  }
  return ok(undefined);
}
