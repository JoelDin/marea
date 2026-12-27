import { type LatLon, ZONE_STATE, type ZonesConfig } from '@marea/shared';
import { type Polygon, fillPolygon } from './polygons.ts';
import { METRES_PER_DEGREE, type Window, colLon, rowLat, windowOf } from './window.ts';

const RAD = Math.PI / 180;

/** Metres from the point to the outline of the polygon. */
export function distanceToOutline(p: LatLon, polygon: Polygon): number {
  const kx = METRES_PER_DEGREE * Math.cos(p.lat * RAD);
  let best = Infinity;
  for (const ring of polygon) {
    for (let k = 0; k < ring.length; k++) {
      const [ax, ay] = ring[k]! as [number, number];
      const [bx, by] = ring[(k + 1) % ring.length]! as [number, number];
      const x = (ax - p.lon) * kx;
      const y = (ay - p.lat) * METRES_PER_DEGREE;
      const dx = (bx - ax) * kx;
      const dy = (by - ay) * METRES_PER_DEGREE;
      const length = dx * dx + dy * dy;
      const t = length === 0 ? 0 : Math.min(1, Math.max(0, -(x * dx + y * dy) / length));
      best = Math.min(best, Math.hypot(x + t * dx, y + t * dy));
    }
  }
  return best;
}

/** ZONE_STATE by cell. Only zones closed to both modes count: a tile cannot say "closed for boats only". */
export function rasterZones(zones: ZonesConfig, w: Window): Uint8Array {
  const out = new Uint8Array(w.rows * w.cols);
  for (const { properties, geometry } of zones.features) {
    if (properties.effect !== 'closed' || properties.closedModes.length < 2) continue;
    for (const polygon of geometry.coordinates) {
      const points = polygon.flat();
      const lats = points.map(([, lat]) => lat);
      const lons = points.map(([lon]) => lon);
      const dLat = (properties.marginM * 1.05) / METRES_PER_DEGREE;
      const dLon = dLat / Math.cos(Math.max(...lats.map(Math.abs)) * RAD);
      const box = windowOf(
        {
          north: Math.max(...lats) + dLat,
          south: Math.min(...lats) - dLat,
          west: Math.min(...lons) - dLon,
          east: Math.max(...lons) + dLon,
        },
        w.level,
      );
      for (let j = Math.max(0, box.row0 - w.row0); j < Math.min(w.rows, box.row0 - w.row0 + box.rows); j++) {
        for (
          let i = Math.max(0, box.col0 - w.col0);
          i < Math.min(w.cols, box.col0 - w.col0 + box.cols);
          i++
        ) {
          const q = j * w.cols + i;
          if (out[q] !== ZONE_STATE.none) continue;
          const d = distanceToOutline({ lat: rowLat(w, j), lon: colLon(w, i) }, polygon);
          if (d <= properties.marginM) out[q] = ZONE_STATE.margin;
        }
      }
      fillPolygon(polygon, w, (q) => (out[q] = ZONE_STATE.closed));
    }
  }
  return out;
}
