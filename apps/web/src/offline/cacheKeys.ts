/** Names and addresses shared by the page and the service worker. No imports: the worker stays small. */

/** App files of one build. */
export const APP_CACHE = 'app-';
/** Depth, coast, spots and names met while browsing. */
export const GROUND_CACHE = 'ground-v1';
export const GROUND_LIMIT_BYTES = 60_000_000;
/** One cache per saved area, so removing or cancelling one is a single step that cannot touch another. */
export const AREA_CACHE = 'area-v1-';

const BASEMAP_HOST = 'tiles.openfreemap.org';
/** Local base map of the test mode. */
const LOCAL_BASEMAP = '/basemap/';

/**
 * Saved base map tiles have an address of our own. The real one holds the date of the map build, which changes
 * every week: a tile saved in one week must still be found the next.
 */
export const savedTileKey = (z: number, x: number, y: number): string => `/saved-basemap/${z}/${x}/${y}`;
export const SAVED_TILEJSON_KEY = '/saved-basemap/tiles.json';

export type Basemap =
  { readonly kind: 'tile'; readonly key: string } | { readonly kind: 'index'; readonly key: string } | null;
/** What a request to the base map asks for; null when it is not one. */
export function basemapRequest(url: URL, origin: string): Basemap {
  const local = url.origin === origin && url.pathname.startsWith(LOCAL_BASEMAP);
  if (!local && url.hostname !== BASEMAP_HOST) return null;
  const tile = /\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.(?:pbf|mvt)$/.exec(url.pathname);
  if (tile) return { kind: 'tile', key: savedTileKey(Number(tile[1]), Number(tile[2]), Number(tile[3])) };
  return url.pathname === '/planet' || (local && url.pathname.endsWith('.json'))
    ? { kind: 'index', key: SAVED_TILEJSON_KEY }
    : null;
}
