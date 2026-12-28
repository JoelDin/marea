import { type SourceName, SOURCES } from '../../server/src/upstream/http.ts';

/** Sources that answer to a page of another site. Checked on 2026-12-28; the others are published copies. */
const OPEN: readonly SourceName[] = [
  'marine',
  'weather',
  'openMeteoGeocoding',
  'photon',
  'emodnetDepth',
  'emodnetGeology',
  'gebco',
  'overpass',
];
export const OPEN_HOSTS: readonly string[] = OPEN.map((name) => SOURCES[name].host);
