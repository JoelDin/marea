/**
 * The few functions of Node that the services use, for the browser. apps/web/vite.config.ts puts this file in
 * place of the `node:` modules, in the edition without a server only.
 */

/** Files of `data/` published with the app, filled in by the build. */
declare const __SITE_FILES__: readonly string[];

const missing = (name: string) => Object.assign(new Error(`no file ${name}`), { code: 'ENOENT' });

export async function readFile(path: string, encoding?: string): Promise<string | Uint8Array> {
  const name = path.replace(/^data\/tiles\//, 'tiles/');
  // Known beforehand: asking for a file that is not there writes an error to the console.
  if (!__SITE_FILES__.includes(name)) throw missing(name);
  const r = await fetch(import.meta.env.BASE_URL + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return encoding ? r.text() : new Uint8Array(await r.arrayBuffer());
}
const noDisk = () => Promise.reject(new Error('there is no disk in the browser'));
export {
  noDisk as mkdir,
  noDisk as readdir,
  noDisk as rename,
  noDisk as rm,
  noDisk as stat,
  noDisk as utimes,
  noDisk as writeFile,
};

export const join = (...parts: readonly string[]): string => parts.join('/');
export const isIPv6 = (): boolean => false;
export const gunzipSync = (): never => {
  throw new Error('only the server reads packed warnings');
};

/** Not a real SHA-256: here it only tells lists of nodes apart, in memory. FNV-1a, 64 bits. */
interface Hash {
  readonly update: (data: string) => Hash;
  readonly digest: () => string;
}
export function createHash(): Hash {
  let h = 0xcbf29ce484222325n;
  const self: Hash = {
    update: (data) => {
      for (let i = 0; i < data.length; i++)
        h = BigInt.asUintN(64, (h ^ BigInt(data.charCodeAt(i))) * 0x100000001b3n);
      return self;
    },
    digest: () => h.toString(16).padStart(16, '0'),
  };
  return self;
}
