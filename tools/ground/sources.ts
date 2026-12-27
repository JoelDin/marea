import { type Bounds } from '@marea/shared';
import { type Options, type RawFile, json, rawFile } from './raw.ts';

/**
 * All the ground this tool looks at: the level 1 tiles of Galicia plus the margin that shore distance and
 * exposure need. Edges are whole level 1 cells.
 */
export const AREA: Bounds = { west: -10.35, south: 40.75, east: -5.65, north: 44.25 };

const query = (base: string, params: Record<string, string>, extra: readonly [string, string][] = []) =>
  `${base}?${new URLSearchParams([...Object.entries(params), ...extra]).toString()}`;

const isTiff = (b: Buffer) => {
  const magic = b.toString('latin1', 0, 2);
  if (magic !== 'MM' && magic !== 'II') throw new Error(`not a TIFF: ${b.toString('utf8', 0, 200)}`);
};
const isGeoJson = (b: Buffer) => {
  const features = (json(b) as { features?: unknown[] }).features;
  if (!Array.isArray(features) || features.length === 0) throw new Error('no features');
};
const isOverpass = (b: Buffer) => {
  const a = json(b) as { elements?: unknown[]; remark?: string };
  if (!Array.isArray(a.elements) || a.elements.length === 0 || a.remark) {
    throw new Error(`incomplete coastline: ${a.remark ?? 'empty'}`);
  }
};

/** Four boxes under 2.4 degrees wide: the service answered 2.7 degrees in 6 s and failed at 60. */
export async function depthFiles(options: Options): Promise<RawFile[]> {
  const files: RawFile[] = [];
  for (const [south, north] of [
    [AREA.south, 42.5],
    [42.5, AREA.north],
  ] as const) {
    for (const [west, east] of [
      [AREA.west, -8],
      [-8, AREA.east],
    ] as const) {
      const url = query(
        'https://ows.emodnet-bathymetry.eu/wcs',
        {
          service: 'WCS',
          version: '2.0.1',
          request: 'GetCoverage',
          coverageId: 'emodnet__mean',
          format: 'image/tiff',
          'geotiff:compression': 'DEFLATE',
        },
        [
          ['subset', `Lat(${south},${north})`],
          ['subset', `Long(${west},${east})`],
        ],
      );
      files.push(await rawFile(options, `emodnet/depth_${south}_${west}.tif`, { url }, isTiff));
    }
  }
  return files;
}

export async function seabedFiles(options: Options): Promise<RawFile[]> {
  const files: RawFile[] = [];
  for (const [west, east] of [
    [AREA.west, -8],
    [-8, AREA.east],
  ] as const) {
    // Latitude first and the long name of the reference system, or the service answers "no features".
    const url = query('https://drive.emodnet-geology.eu/geoserver/gtk/wfs', {
      service: 'WFS',
      version: '2.0.0',
      request: 'GetFeature',
      typeNames: 'gtk:seabed_substrate_250k',
      outputFormat: 'application/json',
      srsName: 'EPSG:4326',
      bbox: `${AREA.south},${west},${AREA.north},${east},urn:ogc:def:crs:EPSG::4326`,
    });
    files.push(await rawFile(options, `geology/seabed_${west}.json`, { url }, isGeoJson));
  }
  return files;
}

export const coastlineFile = (options: Options): Promise<RawFile> =>
  rawFile(
    options,
    'osm/coastline.json',
    {
      url: 'https://overpass-api.de/api/interpreter',
      body: `[out:json][timeout:120];way["natural"="coastline"](${AREA.south},${AREA.west},${AREA.north},${AREA.east});out geom;`,
    },
    isOverpass,
  );
