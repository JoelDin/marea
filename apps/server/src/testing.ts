/** Shared by the tests. Never imported by the server. */
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type UtcMs, parseInstant, utcMs } from '@marea/shared';
import { onTestFinished } from 'vitest';
import { CacheStore } from './cache/store.ts';
import { type FetchLike, Upstream } from './upstream/http.ts';
import { Ledger } from './upstream/ledger.ts';

export const ROOT = resolve(import.meta.dirname, '../../..');
export const NOW = parseInstant('2026-12-27T10:00Z');
export const fixture = (path: string) => readFileSync(join(ROOT, 'fixtures', path), 'utf8');
export const quiet = () => undefined;

export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'marea-test-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** A clock moved by hand. Sleeping moves it too. */
export function clock(start: UtcMs = NOW) {
  let t: number = start;
  const slept: number[] = [];
  return {
    now: () => utcMs(t),
    advance: (ms: number) => void (t += ms),
    slept,
    sleep: (ms: number) => {
      slept.push(ms);
      t += ms;
      return Promise.resolve();
    },
  };
}
export async function upstreamWith(fetch: FetchLike, time = clock(), timeoutMs?: number) {
  const ledger = await Ledger.open(new CacheStore({ dir: null }), time.now);
  const upstream = new Upstream({
    fetch,
    now: time.now,
    ledger,
    log: quiet,
    sleep: time.sleep,
    random: () => 0.5,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  return { upstream, ledger, time };
}

export const json = (value: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' }, ...init });

/** A small ustar archive, compressed. */
export function tarGz(files: Readonly<Record<string, string>>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    const head = Buffer.alloc(512);
    head.write(name, 0);
    head.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    head.write('0', 156);
    head.write('ustar\0', 257);
    parts.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return new Uint8Array(gzipSync(Buffer.concat(parts)));
}
