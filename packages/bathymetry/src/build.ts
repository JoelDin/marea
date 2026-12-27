import { type BathymetryApi, type Bounds, type LatLon } from '@marea/shared';
import { type Elevation, decodeEmodnet, decodeGebco, mslAboveLatAt } from './elevation.ts';
import { coastFields, coastTile, seafloorFields, seafloorTile } from './fields.ts';
import { landFromCoastline, landFromDepth, parseCoastline } from './landMask.ts';
import { parseSeabed, rasterSeabed } from './seabed.ts';
import { sourceArea, windowBounds, windowOf, tileWindow } from './window.ts';

export const CREDITS = {
  emodnet:
    'EMODnet Bathymetry Consortium (2024), EMODnet DTM, https://doi.org/10.12770/cf51df64-56f9-4a99-b1aa-36b8d7b743a1, CC BY 4.0',
  gebco: 'GEBCO Compilation Group (2026), GEBCO_2026 Grid, public domain',
  geology: 'EMODnet Geology, seabed substrate 1:250,000 (Spain: IGME), CC BY 4.0',
  osm: '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright',
} as const;
export const SEABED_SCALE = 250_000;

/**
 * Extent of EMODnet source 291701, the IEO model of the Cantabrian Sea drawn from contours and soundings.
 * Read from the `source_references` layer of the 2024 release on 2026-12-27. South of it the Spanish hydrographic
 * office models take over. Sources elsewhere in Europe are not known here and are not marked.
 */
const SMOOTHED: Bounds = { west: -9.5677, south: 42.8385, east: -3.8906, north: 44.2604 };
export const isSmoothedSource = ({ lat, lon }: LatLon): boolean =>
  lat >= SMOOTHED.south && lat <= SMOOTHED.north && lon >= SMOOTHED.west && lon <= SMOOTHED.east;

export const buildGroundTiles: BathymetryApi['buildGroundTiles'] = async (id, sources, now) => {
  const area = sourceArea(id);
  const tile = windowBounds(tileWindow(id));
  const centre = { lat: (tile.north + tile.south) / 2, lon: (tile.west + tile.east) / 2 };
  const w = windowOf(area, tileWindow(id).level);
  /** Any failure, also a service that throws at once or an answer that cannot be read, becomes null. */
  const attempt = async <T>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch {
      return null;
    }
  };
  const offset = mslAboveLatAt(centre);

  const depth = async (): Promise<{
    readonly elevation: Elevation;
    readonly source: 'emodnet' | 'gebco';
  }> => {
    const emodnet = await attempt(async () => decodeEmodnet(await sources.depth(area, w.level), w));
    if (emodnet?.some((v) => !Number.isNaN(v))) return { elevation: emodnet, source: 'emodnet' };
    if (offset === null)
      throw new Error(`no depth for ${id}: EMODnet failed and GEBCO has no known offset there`);
    const gebco = decodeGebco(await sources.depthFallback(area), w, offset);
    if (gebco.every((v) => Number.isNaN(v))) throw new Error(`no depth for ${id}: both sources are empty`);
    return { elevation: gebco, source: 'gebco' };
  };
  const [{ elevation, source }, shapes, coast] = await Promise.all([
    depth(),
    attempt(async () => parseSeabed(await sources.seabed(area))),
    attempt(async () => parseCoastline(await sources.coastline(area))),
  ]);

  const seabed = shapes ? rasterSeabed(shapes, w) : new Uint8Array(w.rows * w.cols);
  const land = coast ? landFromCoastline(coast, w, elevation) : landFromDepth(elevation);
  const noZones = new Uint8Array(w.rows * w.cols);
  const known = shapes !== null && shapes.length > 0;
  return {
    seafloor: seafloorTile(seafloorFields(elevation, seabed, w), w, id, {
      depthSource: source,
      mslAboveLat: offset,
      smoothedSource: source === 'emodnet' && isSmoothedSource(centre),
      seabedScale: known ? SEABED_SCALE : null,
      builtAt: now,
      attribution: [CREDITS[source], ...(known ? [CREDITS.geology] : [])],
    }),
    coast: coastTile(coastFields(land, noZones, elevation, w), w, id, {
      maskSource: coast ? 'osm' : 'depthSign',
      zonesCovered: false,
      builtAt: now,
      // Without the coastline nothing here comes from OpenStreetMap, but the file keeps its place and its credit rules.
      attribution: [coast ? CREDITS.osm : CREDITS[source]],
    }),
  };
};
