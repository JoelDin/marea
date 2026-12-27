import { type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { type Encoding, chooseEncoding, compress, send } from './respond.ts';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pbf': 'application/x-protobuf',
};
const PACKABLE = /^(text\/|application\/(json|manifest)|image\/svg)/;
const KEPT_BYTES = 16 * 1024 * 1024;

interface Packed {
  readonly mtime: number;
  readonly body: Uint8Array;
}

/** Files of one folder. Everything is resolved first and then checked to be inside. */
export class StaticFiles {
  readonly #root: string;
  readonly #packed = new Map<string, Packed>();
  readonly #packing = new Map<string, Promise<Uint8Array>>();
  #kept = 0;
  readonly #edit: ((name: string, bytes: Buffer) => Buffer) | undefined;
  /** `edit` changes a file before it is sent, always in the same way: the result is kept. */
  constructor(root: string, edit?: (name: string, bytes: Buffer) => Buffer) {
    this.#root = root;
    this.#edit = edit;
  }

  /** False when there is no such file. `path` starts with "/" and is still percent-encoded. */
  async serve(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    cacheControl: string,
  ): Promise<boolean> {
    let name: string;
    try {
      name = decodeURIComponent(path);
    } catch {
      return false;
    }
    const parts = name.split('/').slice(1);
    if (parts.some((p) => p === '' || p.startsWith('.') || /[\\\0:]/.test(p))) return false;
    const type = TYPES[extname(name).toLowerCase()];
    if (!type) return false;
    let file: string;
    let mtime: number;
    try {
      const root = await realpath(this.#root);
      file = await realpath(join(root, ...parts));
      if (!file.startsWith(root + sep)) return false;
      const s = await stat(file);
      if (!s.isFile()) return false;
      mtime = s.mtimeMs;
    } catch {
      return false;
    }
    const encoding = PACKABLE.test(type) ? chooseEncoding(req) : null;
    send(req, res, {
      type,
      body: await this.#read(file, name, mtime, encoding),
      headers: {
        'cache-control': cacheControl,
        ...(PACKABLE.test(type) ? { vary: 'accept-encoding' } : {}),
        ...(encoding ? { 'content-encoding': encoding } : {}),
      },
    });
    return true;
  }

  async #read(file: string, name: string, mtime: number, encoding: Encoding): Promise<Uint8Array> {
    const id = `${encoding ?? '-'} ${file}`;
    const kept = this.#packed.get(id);
    if (kept?.mtime === mtime) return kept.body;
    // Requests that arrive together share the work, and the file is counted once.
    const job = `${mtime} ${id}`;
    let work = this.#packing.get(job);
    if (!work) {
      work = this.#pack(file, name, mtime, encoding, id).finally(() => this.#packing.delete(job));
      this.#packing.set(job, work);
    }
    return work;
  }

  async #pack(
    file: string,
    name: string,
    mtime: number,
    encoding: Encoding,
    id: string,
  ): Promise<Uint8Array> {
    const bytes = await readFile(file);
    const body = await compress(this.#edit?.(name, bytes) ?? bytes, encoding, 9);
    this.#kept -= this.#packed.get(id)?.body.length ?? 0;
    this.#packed.delete(id);
    this.#packed.set(id, { mtime, body });
    this.#kept += body.length;
    for (const [k, v] of this.#packed) {
      if (this.#kept <= KEPT_BYTES) break;
      this.#packed.delete(k);
      this.#kept -= v.body.length;
    }
    return body;
  }
}
