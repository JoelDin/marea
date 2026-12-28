/** The decisions of the service worker, apart from the browser so that they can be tested. */
import { basemapRequest } from '../offline/cacheKeys.ts';

export type Route =
  | { readonly kind: 'none' }
  /** Opening the app at any address. */
  | { readonly kind: 'page' }
  /** Files of the app itself. */
  | { readonly kind: 'app' }
  /** Depth, coast, spots, names. */
  | { readonly kind: 'ground' }
  | { readonly kind: 'basemapTile' | 'basemapIndex'; readonly key: string };

const NONE: Route = { kind: 'none' };

/** `base` is the folder of the site where the app lives, with a slash at both ends. */
export function routeFor(url: URL, method: string, navigation: boolean, origin: string, base = '/'): Route {
  if (method !== 'GET') return NONE;
  const map = basemapRequest(url, origin);
  if (map) return { kind: map.kind === 'tile' ? 'basemapTile' : 'basemapIndex', key: map.key };
  if (url.origin !== origin || !url.pathname.startsWith(base)) return NONE;
  const pathname = url.pathname.slice(base.length - 1);
  // The data client owns forecasts, tides and warnings and their age. A copy kept here would have no age.
  if (pathname.startsWith('/api/') || pathname === '/sw.js') return NONE;
  // Warnings and tables of the edition without a server: also dated, and also of the data client.
  if (pathname.startsWith('/live/')) return NONE;
  if (pathname.startsWith('/tiles/') || pathname.startsWith('/data/')) return { kind: 'ground' };
  // As in the server: an address with a dot is a file, any other is a screen of the app.
  if ((navigation && !pathname.slice(pathname.lastIndexOf('/')).includes('.')) || pathname === '/index.html')
    return { kind: 'page' };
  return { kind: 'app' };
}

/** Only whole answers. HTML in place of a file is the server saying "unknown address" with a 200. */
export const storable = (status: number, contentType: string | null): boolean =>
  status === 200 && !(contentType ?? '').startsWith('text/html');

/** How many of the oldest files must go so that the rest fits. */
export function trimOldest(sizes: readonly number[], limit: number): number {
  let total = sizes.reduce((a, b) => a + b, 0);
  let n = 0;
  while (total > limit && n < sizes.length) total -= sizes[n++]!;
  return n;
}
