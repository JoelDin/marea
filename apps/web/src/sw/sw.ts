/// <reference lib="webworker" />
import {
  APP_CACHE,
  AREA_CACHE,
  GROUND_CACHE,
  GROUND_LIMIT_BYTES,
  SAVED_TILEJSON_KEY,
} from '../offline/cacheKeys.ts';
import { type Route, routeFor, storable, trimOldest } from './rules.ts';

declare const self: ServiceWorkerGlobalScope;
/** Filled in by vite-plugins/service-worker.ts. */
declare const __PRECACHE__: readonly { readonly url: string; readonly revision: string }[];
declare const __BUILD_ID__: string;

/** Folder of the site where the app lives: "/" with the server. */
const BASE = import.meta.env.BASE_URL;
const APP = APP_CACHE + __BUILD_ID__;
const PRECACHED = new Set(__PRECACHE__.map((f) => f.url));
/** An answer is the same whoever asks: `Vary` must not hide it. */
const MATCH: CacheQueryOptions = { ignoreVary: true };
/** With a signal this weak, the saved map is better than a blank one. */
const BASEMAP_WAIT_MS = 5000;
/** Which build stored a copy, and its size. */
const BUILD_HEADER = 'x-marea-build';
const SIZE_HEADER = 'x-marea-size';

// ---- Install: everything or nothing. A half-stored app must never replace one that works. ----

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP);
      try {
        // Hashed files may come from the browser's own cache; the others must be the ones of this build.
        await cache.addAll(
          __PRECACHE__.map(
            (f) => new Request(f.url, { cache: f.url.startsWith(`${BASE}assets/`) ? 'default' : 'reload' }),
          ),
        );
      } catch (e) {
        await caches.delete(APP);
        throw e;
      }
      await carryOver(cache);
    })(),
  );
  // No skipWaiting here: a new version waits until the user accepts it, or until every window is closed.
});

/** Optional files the previous version had met on the way, such as map letters. Losing them is not an error. */
async function carryOver(cache: Cache): Promise<void> {
  const names = (await caches.keys()).filter((n) => n.startsWith(APP_CACHE) && n !== APP);
  for (const name of names) {
    for (const request of await (await caches.open(name)).keys()) {
      const { pathname } = new URL(request.url);
      if (!pathname.startsWith(`${BASE}map/`) || PRECACHED.has(pathname)) continue;
      try {
        const answer = await fetch(pathname, { cache: 'no-cache' });
        if (storable(answer.status, answer.headers.get('content-type'))) await cache.put(pathname, answer);
      } catch {
        return;
      }
    }
  }
}

// ---- Activate ----

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((n) => n.startsWith(APP_CACHE) && n !== APP);
      // Windows still running the last version may ask for one of its files: keep that one until next time.
      const open = await self.clients.matchAll({ type: 'window' });
      const spare = open.length > 0 ? old.at(-1) : undefined;
      await Promise.all(old.filter((n) => n !== spare).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (data === 'build') {
    event.source?.postMessage({ build: __BUILD_ID__, files: __PRECACHE__.length });
  } else if (data === 'apply') {
    void self.skipWaiting();
  } else if (typeof data === 'object' && data !== null && 'warm' in data && Array.isArray(data.warm)) {
    event.waitUntil(warm(data.warm.filter((u): u is string => typeof u === 'string')));
  }
});

/** On the first visit the app loads before this worker exists. The page says what it loaded, once. */
async function warm(urls: readonly string[]): Promise<void> {
  for (const text of urls.slice(0, 200)) {
    const url = new URL(text, self.location.origin);
    const route = routeFor(url, 'GET', false, self.location.origin, BASE);
    if (route.kind !== 'ground' && route.kind !== 'app') continue;
    await cacheFirst(new Request(url), route.kind).catch(() => undefined);
  }
}

// ---- Fetch ----

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const route = routeFor(
    new URL(request.url),
    request.method,
    request.mode === 'navigate',
    self.location.origin,
    BASE,
  );
  const answer = respond(request, route);
  if (answer) event.respondWith(answer);
});

function respond(request: Request, route: Route): Promise<Response> | null {
  switch (route.kind) {
    // Untouched: the browser does exactly what it would do without this file.
    case 'none':
      return null;
    case 'page':
      return page(request);
    case 'app':
    case 'ground':
      return cacheFirst(request, route.kind);
    case 'basemapTile':
    case 'basemapIndex':
      return basemap(request, route.key);
  }
}

async function page(request: Request): Promise<Response> {
  const saved = await (await caches.open(APP)).match(`${BASE}index.html`, MATCH);
  return saved ?? fetch(request);
}

async function cacheFirst(request: Request, kind: 'app' | 'ground'): Promise<Response> {
  const cacheName = kind === 'app' ? APP : GROUND_CACHE;
  const cache = await caches.open(cacheName);
  const { pathname } = new URL(request.url);
  const saved =
    (await cache.match(pathname, MATCH)) ??
    (await fromAreas(pathname)) ??
    (await fromOldBuild(kind, pathname));
  if (saved) {
    // Ground files change only with a release. The first use after one renews the copy, without waiting.
    if (kind === 'ground' && saved.headers.get(BUILD_HEADER) !== __BUILD_ID__) {
      void store(cache, pathname, kind).catch(() => undefined);
    }
    return saved;
  }
  return store(cache, pathname, kind);
}
async function store(cache: Cache, pathname: string, kind: 'app' | 'ground'): Promise<Response> {
  const answer = await fetch(pathname);
  if (!storable(answer.status, answer.headers.get('content-type'))) return answer;
  const body = await answer.arrayBuffer();
  const headers = new Headers(answer.headers);
  // The body is already unpacked.
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.set(BUILD_HEADER, __BUILD_ID__);
  headers.set(SIZE_HEADER, String(body.byteLength));
  const make = () => new Response(body, { status: answer.status, headers });
  if (body.byteLength > 0) {
    try {
      await cache.put(pathname, make());
      if (kind === 'ground') await trimGround(cache);
    } catch {
      // Disk full: the answer is still good.
    }
  }
  return make();
}

async function trimGround(cache: Cache): Promise<void> {
  const requests = await cache.keys();
  const sizes = await Promise.all(
    requests.map(async (r) => Number((await cache.match(r))?.headers.get(SIZE_HEADER) ?? 0)),
  );
  const extra = trimOldest(sizes, GROUND_LIMIT_BYTES);
  await Promise.all(requests.slice(0, extra).map((r) => cache.delete(r)));
}

async function fromAreas(key: string): Promise<Response | undefined> {
  for (const name of await caches.keys()) {
    if (!name.startsWith(AREA_CACHE)) continue;
    const saved = await (await caches.open(name)).match(key, MATCH);
    if (saved) return saved;
  }
  return undefined;
}
/** A window opened before an update asks for a file that only its own version has. */
async function fromOldBuild(kind: 'app' | 'ground', pathname: string): Promise<Response | undefined> {
  if (kind !== 'app' || !pathname.startsWith(`${BASE}assets/`)) return undefined;
  for (const name of await caches.keys()) {
    if (!name.startsWith(APP_CACHE)) continue;
    const saved = await (await caches.open(name)).match(pathname, MATCH);
    if (saved) return saved;
  }
  return undefined;
}

/**
 * Network first; a saved area only stands in when it fails. OpenFreeMap answers a missing tile with 200 and no
 * bytes: that is a failure too. Nothing is stored here, because their terms forbid collecting tiles on the way.
 */
async function basemap(request: Request, key: string): Promise<Response> {
  const saved = await fromAreas(key);
  const online = fetch(request).then(async (answer) =>
    answer.ok && (await answer.clone().arrayBuffer()).byteLength === 0 ? null : answer,
  );
  if (saved) {
    const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), BASEMAP_WAIT_MS));
    const answer = await Promise.race([online.catch(() => null), late]);
    return answer?.ok ? answer : saved;
  }
  try {
    const answer = await online;
    if (answer) return answer;
  } catch (e) {
    if (request.signal.aborted) throw e;
  }
  // A tile that was never saved draws nothing. A missing index is an error, so that the map can say so.
  return key === SAVED_TILEJSON_KEY ? Response.error() : new Response(null, { status: 204 });
}
