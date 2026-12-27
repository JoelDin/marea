import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

export const ROOT = join(import.meta.dirname, '../..');
export const DATA = join(ROOT, 'data/v1');
export const TILES = join(ROOT, 'data/tiles/v1');

export interface Options {
  /** Folder of the raw downloads. They are only read, never run. */
  readonly raw: string;
  /** Ask the services again instead of using the files already there. */
  readonly refresh: boolean;
}
export function readOptions(): Options {
  const { values } = parseArgs({
    options: { raw: { type: 'string' }, refresh: { type: 'boolean', default: false } },
  });
  return { raw: values.raw ?? join(ROOT, '.cache/ground-sources'), refresh: values.refresh };
}

/** Overpass refuses unnamed clients. This says what the script is and nothing about who runs it. */
const USER_AGENT = 'coastline-research-script/1.0';
const refreshed = new Set<string>();

export interface RawFile {
  readonly bytes: Buffer<ArrayBuffer>;
  /** When it was downloaded. Used as the build time, so that the same downloads give the same files. */
  readonly at: number;
}

/** Reads a download, or makes it. `check` throws when the content is not what was asked for. */
export async function rawFile(
  { raw, refresh }: Options,
  name: string,
  request: { readonly url: string; readonly body?: string },
  check: (bytes: Buffer) => void,
): Promise<RawFile> {
  const path = join(raw, name);
  if (!refresh || refreshed.has(path)) {
    try {
      return { bytes: await readFile(path), at: Math.floor((await stat(path)).mtimeMs / 1000) * 1000 };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  await mkdir(dirname(path), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      console.log(`  download ${name}`);
      const answer = await fetch(request.url, {
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(300_000),
        ...(request.body === undefined
          ? {}
          : { method: 'POST', body: new URLSearchParams({ data: request.body }) }),
      });
      const bytes = Buffer.from(await answer.arrayBuffer());
      if (!answer.ok) throw new Error(`HTTP ${answer.status}: ${bytes.toString('utf8', 0, 200)}`);
      check(bytes);
      await writeFile(`${path}.part`, bytes);
      await rename(`${path}.part`, path);
      break;
    } catch (e) {
      if (attempt === 3) throw new Error(`${name} could not be downloaded`, { cause: e });
      await sleep(attempt * 10_000);
    }
  }
  refreshed.add(path);
  return rawFile({ raw, refresh: false }, name, request, check);
}

export const json = (bytes: Buffer): unknown => JSON.parse(bytes.toString('utf8'));
