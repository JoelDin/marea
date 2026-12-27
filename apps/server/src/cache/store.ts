import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type UtcMs, HOUR, utcMs } from '@marea/shared';

/**
 * Every kind has its own room, so one cannot push out another. Copies for Galicia are what the app lives on
 * during an outage: places elsewhere, however many are asked for, never evict them.
 */
const MB = 1024 * 1024;
export const QUOTAS = {
  forecastGalicia: { bytes: 60 * MB, files: 400 },
  forecastElsewhere: { bytes: 100 * MB, files: 6000 },
  tides: { bytes: 10 * MB, files: 1000 },
  tideModel: { bytes: 20 * MB, files: 2000 },
  satellite: { bytes: 20 * MB, files: 2000 },
  geocode: { bytes: 10 * MB, files: 5000 },
  groundElsewhere: { bytes: 270 * MB, files: 4000 },
  warnings: { bytes: 2 * MB, files: 10 },
  system: { bytes: 8 * MB, files: 50 },
} as const;
export type CacheKind = keyof typeof QUOTAS;
export type Quotas = Readonly<Record<CacheKind, { readonly bytes: number; readonly files: number }>>;
export const MEMORY_BYTES = 64 * MB;

export interface Entry {
  readonly fetchedAt: UtcMs;
  readonly body: Uint8Array<ArrayBuffer>;
}
interface FileInfo {
  readonly size: number;
  usedAt: number;
}

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const isMissing = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code === 'ENOENT';

export interface StoreOptions {
  /** null = memory only: demo and mock modes leave nothing behind. */
  readonly dir: string | null;
  readonly quotas?: Quotas;
  readonly memoryBytes?: number;
  readonly log?: (message: string) => void;
}

/**
 * Memory in front of disk, both least recently used first. A file is one line of JSON (key, time, checksum)
 * and then the bytes; it is written under another name and renamed, so a crash never leaves half a file under
 * the real one. A file that does not match its checksum is deleted and counts as missing.
 */
/** How a copy is called in the log. What somebody typed in the search does not belong there. */
export const logName = (kind: string, key: string): string => (kind === 'geocode' ? kind : `${kind}/${key}`);

export class CacheStore {
  readonly #dir: string | null;
  readonly #quotas: Quotas;
  readonly #memoryLimit: number;
  readonly #log: (message: string) => void;
  readonly #memory = new Map<string, Entry>();
  #memoryUsed = 0;
  readonly #files = new Map<CacheKind, Promise<Map<string, FileInfo>>>();
  #sequence = 0;

  constructor({ dir, quotas = QUOTAS, memoryBytes = MEMORY_BYTES, log = () => undefined }: StoreOptions) {
    this.#dir = dir;
    this.#quotas = quotas;
    this.#memoryLimit = memoryBytes;
    this.#log = log;
  }

  async get(kind: CacheKind, key: string): Promise<Entry | null> {
    const id = `${kind}/${key}`;
    const kept = this.#memory.get(id);
    if (kept) {
      this.#remember(id, kept);
      if (this.#dir !== null) await this.#touch(kind, key);
      return kept;
    }
    if (this.#dir === null) return null;
    const read = await this.#readFile(kind, key);
    if (read) {
      this.#remember(id, read);
      await this.#touch(kind, key);
    }
    return read;
  }

  /** Never rejects: a full or read-only disk leaves the copy in memory. */
  async put(kind: CacheKind, key: string, entry: Entry): Promise<void> {
    this.#remember(`${kind}/${key}`, entry);
    if (this.#dir === null) return;
    const files = await this.#index(kind);
    const name = this.#name(key);
    const head = `${JSON.stringify({ key, fetchedAt: entry.fetchedAt, sha: sha(entry.body) })}\n`;
    const path = join(this.#dir, kind, name);
    const temporary = `${path}.${process.pid}.${this.#sequence++}.tmp`;
    try {
      const data = Buffer.concat([Buffer.from(head), entry.body]);
      await writeFile(temporary, data);
      await rename(temporary, path);
      files.set(name, { size: data.length, usedAt: Date.now() });
      await this.#evict(kind, files, name);
    } catch (e) {
      this.#log(`cache: could not write ${logName(kind, key)}: ${String(e)}`);
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  }

  async usage(kind: CacheKind): Promise<{ readonly bytes: number; readonly files: number }> {
    const files = await this.#index(kind);
    return { bytes: [...files.values()].reduce((n, f) => n + f.size, 0), files: files.size };
  }

  #name = (key: string) => `${sha(key).slice(0, 40)}.bin`;

  #remember(id: string, entry: Entry): void {
    const old = this.#memory.get(id);
    if (old) {
      this.#memory.delete(id);
      this.#memoryUsed -= old.body.length;
    }
    if (entry.body.length > this.#memoryLimit / 4) return;
    this.#memory.set(id, entry);
    this.#memoryUsed += entry.body.length;
    for (const [k, v] of this.#memory) {
      if (this.#memoryUsed <= this.#memoryLimit) break;
      // Without a disk, memory is the only copy: the kinds that must survive stay.
      if (this.#dir === null && /^(warnings|system)\//.test(k)) continue;
      this.#memory.delete(k);
      this.#memoryUsed -= v.body.length;
    }
  }

  async #readFile(kind: CacheKind, key: string): Promise<Entry | null> {
    const files = await this.#index(kind);
    const name = this.#name(key);
    if (!files.has(name)) return null;
    const path = join(this.#dir!, kind, name);
    try {
      const data = await readFile(path);
      const end = data.indexOf(10);
      const head = JSON.parse(data.subarray(0, Math.max(0, end)).toString('utf8')) as Record<string, unknown>;
      const body = new Uint8Array(data.subarray(end + 1));
      if (head['key'] !== key || head['sha'] !== sha(body)) throw new Error('checksum does not match');
      return { fetchedAt: utcMs(head['fetchedAt'] as number), body };
    } catch (e) {
      if (!isMissing(e)) this.#log(`cache: dropped damaged file ${logName(kind, key)}: ${String(e)}`);
      files.delete(name);
      await rm(path, { force: true }).catch(() => undefined);
      return null;
    }
  }

  async #touch(kind: CacheKind, key: string): Promise<void> {
    const files = await this.#index(kind);
    const name = this.#name(key);
    const info = files.get(name);
    if (!info) return;
    const now = Date.now();
    const seen = info.usedAt;
    info.usedAt = now;
    // Kept on disk too, so that the order survives a restart, but not on every read.
    if (now - seen > HOUR) {
      await utimes(join(this.#dir!, kind, name), new Date(now), new Date(now)).catch(() => undefined);
    }
  }

  async #evict(kind: CacheKind, files: Map<string, FileInfo>, keep: string): Promise<void> {
    const quota = this.#quotas[kind];
    let bytes = [...files.values()].reduce((n, f) => n + f.size, 0);
    if (bytes <= quota.bytes && files.size <= quota.files) return;
    for (const [name, info] of [...files].sort((a, b) => a[1].usedAt - b[1].usedAt)) {
      if (bytes <= quota.bytes && files.size <= quota.files) return;
      if (name === keep) continue;
      files.delete(name);
      bytes -= info.size;
      await rm(join(this.#dir!, kind, name), { force: true }).catch(() => undefined);
    }
  }

  #index(kind: CacheKind): Promise<Map<string, FileInfo>> {
    let index = this.#files.get(kind);
    if (!index) {
      index = this.#scan(kind);
      this.#files.set(kind, index);
    }
    return index;
  }
  async #scan(kind: CacheKind): Promise<Map<string, FileInfo>> {
    const files = new Map<string, FileInfo>();
    if (this.#dir === null) return files;
    const dir = join(this.#dir, kind);
    try {
      await mkdir(dir, { recursive: true });
      for (const name of await readdir(dir)) {
        if (name.endsWith('.bin')) {
          const s = await stat(join(dir, name));
          files.set(name, { size: s.size, usedAt: s.mtimeMs });
        } else if (name.endsWith('.tmp')) {
          await rm(join(dir, name), { force: true }); // left by a crash
        }
      }
    } catch (e) {
      this.#log(`cache: cannot use ${dir}: ${String(e)}`);
    }
    return files;
  }
}

export const jsonBytes = (value: unknown): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(JSON.stringify(value));
export const bytesJson = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));
