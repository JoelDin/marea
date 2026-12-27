/** The log as a file: writing it, and checking one that comes from outside before anything is stored. */
import {
  type AppError,
  type CatchEntry,
  type CatchExport,
  type Result,
  FACTOR_IDS,
  MAX_IMPORT_BYTES,
  appError,
  err,
  ok,
  parseCatchExport,
} from '@marea/shared';
import { stripMetadata } from './photoBytes.ts';

export const toBase64 = (bytes: Uint8Array): string => {
  let out = '';
  // In pieces: a call with a million arguments overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(out);
};
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

const invalid: { readonly ok: false; readonly error: AppError } = {
  ok: false,
  error: appError('importInvalid'),
};
/** 1950 to 2100. Any whole number passes the shared schema, but a date out of range cannot be printed. */
const EARLIEST = Date.UTC(1950, 0, 1);
const LATEST = Date.UTC(2100, 0, 1);
const plausible = (t: number | null): boolean => t === null || (t >= EARLIEST && t <= LATEST);

const datesOk = (e: CatchEntry): boolean =>
  [
    e.caughtAt,
    e.createdAt,
    e.updatedAt,
    e.conditions?.t ?? null,
    e.conditions?.forecastFetchedAt ?? null,
  ].every(plausible);
function onlyKnownFactors(e: CatchEntry): CatchEntry {
  if (!e.conditions) return e;
  const given = e.conditions.factors;
  const factors = Object.fromEntries(
    FACTOR_IDS.flatMap((id) => (Object.hasOwn(given, id) ? [[id, given[id] ?? null]] : [])),
  );
  return { ...e, conditions: { ...e.conditions, factors } };
}

/**
 * Checks a file completely. The shared schema checks shape and sizes; here come the rules it cannot see:
 * printable dates, one owner per photo, and photos that really are the images they claim to be. Anything
 * hidden inside a photo, such as its position, is cut out.
 */
export function checkImport(input: unknown): Result<CatchExport> {
  const parsed = parseCatchExport(input);
  if (!parsed.ok) return invalid;
  const file = parsed.value;
  if (!file.entries.every(datesOk)) return invalid;
  const used = file.entries.flatMap((e) => e.photoIds);
  const ids = file.photos.map((p) => p.id);
  if (new Set(used).size !== used.length || new Set(ids).size !== ids.length) return invalid;
  if (ids.length !== used.length) return invalid;
  const photos: CatchExport['photos'] = [];
  for (const p of file.photos) {
    let clean: Uint8Array | null;
    try {
      clean = stripMetadata(fromBase64(p.base64), p.type);
    } catch {
      clean = null;
    }
    if (!clean) return invalid;
    photos.push({ ...p, base64: toBase64(clean) });
  }
  return ok({ ...file, entries: file.entries.map(onlyKnownFactors), photos });
}

/** Reads a chosen file. The size is checked before a single byte is read. */
export async function readImportFile(file: Blob): Promise<Result<CatchExport>> {
  if (file.size > MAX_IMPORT_BYTES) return invalid;
  try {
    return checkImport(JSON.parse(await file.text()));
  } catch {
    return err(appError('importInvalid'));
  }
}

/** Room for the brackets and names around the lists. */
const ENVELOPE = 1000;
/**
 * One file, unless it would be larger than what `readImportFile` accepts: then as many as needed, each one
 * complete by itself. Built from pieces, because one string of 200 MB may not fit in memory.
 */
export function exportFiles(log: CatchExport, limit = MAX_IMPORT_BYTES): Blob[] {
  const photos = new Map(log.photos.map((p) => [p.id, p]));
  const encoder = new TextEncoder();
  const files: Blob[] = [];
  let entries: string[] = [];
  let images: string[] = [];
  let size = ENVELOPE;
  const close = () => {
    const { format, version, exportedAt } = log;
    const head = JSON.stringify({ format, version, exportedAt }).slice(0, -1);
    const list = (items: string[]) => items.flatMap((s, i) => (i === 0 ? [s] : [',', s]));
    files.push(
      new Blob([head, ',"entries":[', ...list(entries), '],"photos":[', ...list(images), ']}'], {
        type: 'application/json',
      }),
    );
    entries = [];
    images = [];
    size = ENVELOPE;
  };
  for (const e of log.entries) {
    const text = JSON.stringify(e);
    const own = e.photoIds.flatMap((id) => {
      const p = photos.get(id);
      return p ? [JSON.stringify(p)] : [];
    });
    // Photos are plain ASCII; only the entry can hold letters of several bytes.
    const weight = encoder.encode(text).length + 1 + own.reduce((n, s) => n + s.length + 1, 0);
    if (entries.length > 0 && size + weight > limit) close();
    entries.push(text);
    images.push(...own);
    size += weight;
  }
  if (entries.length > 0 || files.length === 0) close();
  return files;
}
