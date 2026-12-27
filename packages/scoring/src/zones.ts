import { zones } from '@marea/config';
import { insidePolygon } from '@marea/safety';
import { type FishingMode, type GroundInput, type LatLon, type SpeciesId } from '@marea/shared';

type Ring = readonly (readonly [number, number])[];
interface ZoneShape {
  readonly polygons: readonly (readonly Ring[])[];
  readonly closedFor: readonly FishingMode[];
  readonly onlySpecies: readonly SpeciesId[] | null;
  readonly marginM: number;
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}
const M_PER_DEG = 111_195;
const RAD = Math.PI / 180;

let shapes: readonly ZoneShape[] | undefined;
const closures = (): readonly ZoneShape[] =>
  (shapes ??= zones().features.flatMap((f) => {
    const { effect, closedModes, marginM, onlySpecies = null } = f.properties;
    const closedFor: readonly FishingMode[] = effect === 'closed' ? ['shore', 'boat'] : closedModes;
    if (closedFor.length === 0) return [];
    const points = f.geometry.coordinates.flat(2);
    const lons = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    const south = Math.min(...lats);
    const padLat = marginM / M_PER_DEG;
    const padLon = padLat / Math.cos(south * RAD);
    return {
      polygons: f.geometry.coordinates,
      closedFor,
      onlySpecies,
      marginM,
      west: Math.min(...lons) - padLon,
      east: Math.max(...lons) + padLon,
      south: south - padLat,
      north: Math.max(...lats) + padLat,
    };
  }));

/** Metres from a point to the nearest edge of the rings, on a plane around the point. */
function edgeDistanceM(p: LatLon, rings: readonly Ring[]): number {
  const kx = M_PER_DEG * Math.cos(p.lat * RAD);
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const ax = (ring[i - 1]![0] - p.lon) * kx;
      const ay = (ring[i - 1]![1] - p.lat) * M_PER_DEG;
      const dx = (ring[i]![0] - p.lon) * kx - ax;
      const dy = (ring[i]![1] - p.lat) * M_PER_DEG - ay;
      const length2 = dx * dx + dy * dy;
      const k = length2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2));
      best = Math.min(best, Math.hypot(ax + k * dx, ay + k * dy));
    }
  }
  return best;
}

/**
 * Closure at a point for one mode, from the polygons themselves. The coast tiles hold the closed zones too, but
 * per cell of 115 or 460 m and without the mode; the stricter of the two answers wins.
 */
export function zoneAt(p: LatLon, mode: FishingMode): GroundInput['zone'] {
  return strictest(p, mode, (z) => z.onlySpecies === null);
}
function strictest(p: LatLon, mode: FishingMode, wanted: (z: ZoneShape) => boolean): GroundInput['zone'] {
  let out: GroundInput['zone'] = 'none';
  for (const z of closures()) {
    if (!wanted(z)) continue;
    if (p.lat < z.south || p.lat > z.north || p.lon < z.west || p.lon > z.east) continue;
    if (!z.closedFor.includes(mode)) continue;
    for (const rings of z.polygons) {
      if (insidePolygon(p, rings)) return 'closed';
      if (z.marginM > 0 && edgeDistanceM(p, rings) <= z.marginM) out = 'margin';
    }
  }
  return out;
}
export function withZone(ground: GroundInput, p: LatLon, mode: FishingMode): GroundInput {
  const zone = zoneAt(p, mode);
  const out =
    zone === 'none' || zone === ground.zone || ground.zone === 'closed' ? ground : { ...ground, zone };
  const speciesZone = speciesZonesAt(p, mode);
  return speciesZone ? { ...out, speciesZone } : out;
}
function speciesZonesAt(p: LatLon, mode: FishingMode): GroundInput['speciesZone'] {
  let out: Partial<Record<SpeciesId, 'margin' | 'closed'>> | undefined;
  for (const id of new Set(closures().flatMap((z) => z.onlySpecies ?? []))) {
    const zone = strictest(p, mode, (z) => z.onlySpecies?.includes(id) === true);
    if (zone !== 'none') (out ??= {})[id] = zone;
  }
  return out;
}
