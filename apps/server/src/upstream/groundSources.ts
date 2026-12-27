import { type Bounds, type GroundLevel, type GroundSources, GROUND_CELLS_PER_DEGREE } from '@marea/shared';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';

const invalid = (source: string, why: string) => new ServiceError('upstreamInvalid', `${source}: ${why}`);
const n = (v: number) => String(Math.round(v * 1e6) / 1e6);

/** Width and height from the first directory of a TIFF, or null when it is not one. */
export function tiffSize(bytes: Uint8Array): { readonly width: number; readonly height: number } | null {
  if (bytes.length < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mark = view.getUint16(0);
  if (mark !== 0x4949 && mark !== 0x4d4d) return null;
  const little = mark === 0x4949;
  if (view.getUint16(2, little) !== 42) return null;
  const at = view.getUint32(4, little);
  if (at + 2 > bytes.length) return null;
  const size: Record<number, number> = {};
  const entries = view.getUint16(at, little);
  for (let i = 0; i < entries && at + 14 + i * 12 <= bytes.length; i++) {
    const e = at + 2 + i * 12;
    // Type 3 is a 16-bit value, type 4 a 32-bit one.
    size[view.getUint16(e, little)] =
      view.getUint16(e + 2, little) === 3 ? view.getUint16(e + 8, little) : view.getUint32(e + 8, little);
  }
  const [width, height] = [size[256], size[257]];
  return width && height ? { width, height } : null;
}

const featureCount = (json: unknown): number => {
  const features = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw invalid('EMODnet Geology', 'no feature list');
  return features.length;
};

/** Downloads for a ground tile built on demand. Areas come from the tile id, never from a visitor's text. */
export function groundSources(upstream: Upstream): GroundSources {
  const seabed = async (b: Bounds): Promise<unknown> => {
    const answer = await upstream.request({
      source: 'emodnetGeology',
      path: '/geoserver/gtk/wfs',
      query: new URLSearchParams({
        service: 'WFS',
        version: '2.0.0',
        request: 'GetFeature',
        typeNames: 'gtk:seabed_substrate_250k',
        outputFormat: 'application/json',
        srsName: 'EPSG:4326',
        // Latitude first and the long name of the reference system, or it answers "no features" with a 200.
        bbox: `${n(b.south)},${n(b.west)},${n(b.north)},${n(b.east)},urn:ogc:def:crs:EPSG::4326`,
      }),
    });
    return answer.json();
  };
  return {
    depth: async (b, level: GroundLevel) => {
      const answer = await upstream.request({
        source: 'emodnetDepth',
        path: '/wcs',
        query: new URLSearchParams([
          ['service', 'WCS'],
          ['version', '2.0.1'],
          ['request', 'GetCoverage'],
          ['coverageId', 'emodnet__mean'],
          ['format', 'image/tiff'],
          ['subset', `Lat(${n(b.south)},${n(b.north)})`],
          ['subset', `Long(${n(b.west)},${n(b.east)})`],
          ['geotiff:compression', 'DEFLATE'],
          ...(level === 1 ? ([['scaleFactor', '0.25']] as [string, string][]) : []),
        ]),
      });
      const size = tiffSize(answer.bytes);
      if (!size) throw invalid('EMODnet', 'not a TIFF');
      const cells = GROUND_CELLS_PER_DEGREE[level];
      const off = (got: number, degrees: number) => Math.abs(got - degrees * cells) > 3;
      if (off(size.width, b.east - b.west) || off(size.height, b.north - b.south)) {
        throw invalid('EMODnet', `${size.width} x ${size.height} cells is not the area asked for`);
      }
      return answer.bytes.buffer;
    },
    depthFallback: async (b) => {
      const lat = [b.south, b.north].map((v) => Math.floor((v + 90) * 240));
      const lon = [b.west, b.east].map((v) => Math.floor((v + 180) * 240));
      const answer = await upstream.request({
        source: 'gebco',
        path: '/thredds/dodsC/bodc/gebco/global/gebco_2026/ice_surface_elevation/netcdf/GEBCO_2026.nc.ascii',
        query: `elevation%5B${lat[0]}:1:${lat[1]}%5D%5B${lon[0]}:1:${lon[1]}%5D`,
      });
      const text = answer.text();
      if (!text.includes('elevation')) throw invalid('GEBCO', 'not a grid');
      return text;
    },
    seabed: async (b) => {
      const answer = await seabed(b);
      if (featureCount(answer) > 0) return answer;
      // Empty may be true or a fault: a wider box next to a coast always has something.
      const wide = {
        south: b.south - 0.25,
        north: b.north + 0.25,
        west: b.west - 0.25,
        east: b.east + 0.25,
      };
      const again = await seabed(wide);
      featureCount(again);
      return again;
    },
    coastline: async (b) => {
      const box = `${n(b.south)},${n(b.west)},${n(b.north)},${n(b.east)}`;
      const answer = await upstream.request({
        source: 'overpass',
        path: '/api/interpreter',
        form: new URLSearchParams({
          data: `[out:json][timeout:50];way["natural"="coastline"](${box});out geom;`,
        }),
      });
      const json = answer.json() as { elements?: unknown; remark?: unknown } | null;
      // A query that ran out of time answers 200 with part of the coast and a remark.
      if (!Array.isArray(json?.elements) || json.remark !== undefined)
        throw invalid('Overpass', 'incomplete');
      return json;
    },
  };
}
