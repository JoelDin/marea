import { describe, expect, it } from 'vitest';
import { routeFor, storable, trimOldest } from './rules.ts';

const origin = 'https://marea.test';
const kind = (address: string, method = 'GET', navigation = false) =>
  routeFor(new URL(address, origin), method, navigation, origin).kind;

describe('what the service worker touches', () => {
  it('leaves the server answers and everything that is not a GET alone', () => {
    expect(kind('/api/v1/forecast/f_87_-15.bin')).toBe('none');
    expect(kind('/api/v1/warnings')).toBe('none');
    expect(kind('/index.html', 'POST')).toBe('none');
    expect(kind('/sw.js')).toBe('none');
    expect(kind('https://www.ign.es/wmts?x=1')).toBe('none');
  });
  it('serves the app at any of its addresses, and files as files', () => {
    expect(kind('/', 'GET', true)).toBe('page');
    expect(kind('/?z=1&s=lubina', 'GET', true)).toBe('page');
    expect(kind('/diario', 'GET', true)).toBe('page');
    expect(kind('/fonts/OFL.txt', 'GET', true)).toBe('app');
    expect(kind('/api/v1/meta', 'GET', true)).toBe('none');
    expect(kind('/assets/maplibre-gl-worker-B1x.mjs')).toBe('app');
    expect(kind('/tiles/v1/seafloor/1_46_172.bin')).toBe('ground');
    expect(kind('/data/v1/spots.json')).toBe('ground');
  });
  it('stays inside the folder of the site where the edition without a server lives', () => {
    const at = (path: string, navigation = false) =>
      routeFor(new URL(path, origin), 'GET', navigation, origin, '/marea/').kind;
    expect(at('/marea/', true)).toBe('page');
    expect(at('/marea/zonas/semana', true)).toBe('page');
    expect(at('/marea/tiles/v1/coast/1_46_172.bin')).toBe('ground');
    expect(at('/marea/assets/index-abc.js')).toBe('app');
    // Dated copies: the data client owns them.
    expect(at('/marea/live/index.json')).toBe('none');
    expect(at('/otro-proyecto/', true)).toBe('none');
    expect(at('/', true)).toBe('none');
  });
  it('finds a saved map tile whatever the date in its address', () => {
    const at = (u: string) => routeFor(new URL(u, origin), 'GET', false, origin);
    const saved = { kind: 'basemapTile', key: '/saved-basemap/14/7851/5975' };
    expect(at('https://tiles.openfreemap.org/planet/20261220_080001_pt/14/7851/5975.pbf')).toEqual(saved);
    expect(at('https://tiles.openfreemap.org/planet/20270103_080001_pt/14/7851/5975.pbf')).toEqual(saved);
    expect(at('/basemap/14/7851/5975.pbf')).toEqual(saved);
    expect(at('https://tiles.openfreemap.org/planet').kind).toBe('basemapIndex');
    expect(at('/basemap/tiles.json').kind).toBe('basemapIndex');
    expect(at('https://tiles.openfreemap.org.evil.test/planet').kind).toBe('none');
  });
  it('stores only whole answers, never a page in the place of a file', () => {
    expect(storable(200, 'application/octet-stream')).toBe(true);
    expect(storable(200, 'text/html; charset=utf-8')).toBe(false);
    expect(storable(206, 'image/png')).toBe(false);
    expect(storable(503, null)).toBe(false);
  });
  it('drops the oldest files first, and no more than needed', () => {
    expect(trimOldest([10, 10, 10], 30)).toBe(0);
    expect(trimOldest([10, 10, 10], 25)).toBe(1);
    expect(trimOldest([5, 30, 10], 10)).toBe(2);
    expect(trimOldest([], 10)).toBe(0);
  });
});
