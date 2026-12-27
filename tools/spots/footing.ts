/** Whether the shore beside a point can be stood on, from the coastline itself: the grid closes narrow channels. */
import { type Coastline } from '@marea/bathymetry';
import { insidePolygon } from '@marea/safety';
import { type LatLon } from '@marea/shared';

const KM_PER_DEGREE = 111.32;
const BUCKET = 0.02;
const REACH_KM = 1.5;

export interface Footing {
  /** Metres to the mainland or to an island with a town; Infinity beyond 1.5 km. */
  readonly onFootM: number;
  /** Metres to any other ring: an islet, or an island where nobody lives. */
  readonly isletM: number;
}

type Point = Coastline[number][number];
const same = (a: Point, b: Point) => a.lat === b.lat && a.lon === b.lon;
const name = (p: Point) => `${p.lat},${p.lon}`;

/** Ways of the map joined end to end. A line that never closes leaves the area asked for: it is the mainland. */
export function joinLines(coast: Coastline): Point[][] {
  const starts = new Map<string, Point[]>();
  for (const line of coast) starts.set(name(line[0]!), [...line]);
  const out: Point[][] = [];
  for (const key of [...starts.keys()]) {
    let line = starts.get(key);
    if (!line) continue;
    starts.delete(key);
    while (!same(line[0]!, line.at(-1)!)) {
      const nextKey = name(line.at(-1)!);
      const next = starts.get(nextKey);
      if (!next) break;
      starts.delete(nextKey);
      line = line.concat(next.slice(1));
    }
    // The start of this one may be the end of a line already joined.
    const before = out.findIndex((l) => !same(l[0]!, l.at(-1)!) && same(l.at(-1)!, line[0]!));
    if (before >= 0) out[before] = out[before]!.concat(line.slice(1));
    else out.push(line);
  }
  return out;
}

export function footingOf(coast: Coastline, towns: readonly LatLon[]): (p: LatLon) => Footing {
  type Segment = readonly [a: Point, b: Point, onFoot: boolean];
  const buckets = new Map<string, Segment[]>();
  const cell = (lat: number, lon: number) => `${Math.floor(lat / BUCKET)} ${Math.floor(lon / BUCKET)}`;
  for (const line of joinLines(coast)) {
    const closed = same(line[0]!, line.at(-1)!);
    const ring = [line.map((p) => [p.lon, p.lat] as const)];
    const onFoot = !closed || towns.some((t) => insidePolygon(t, ring));
    for (let k = 1; k < line.length; k++) {
      const segment: Segment = [line[k - 1]!, line[k]!, onFoot];
      for (const key of new Set(segment.slice(0, 2).map((p) => cell((p as Point).lat, (p as Point).lon)))) {
        const list = buckets.get(key);
        if (list) list.push(segment);
        else buckets.set(key, [segment]);
      }
    }
  }
  return (p) => {
    const kx = KM_PER_DEGREE * Math.cos((p.lat * Math.PI) / 180);
    let [onFoot, islet] = [Infinity, Infinity];
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const [a, b, walk] of buckets.get(cell(p.lat + i * BUCKET, p.lon + j * BUCKET)) ?? []) {
          const [ax, ay] = [(a.lon - p.lon) * kx, (a.lat - p.lat) * KM_PER_DEGREE];
          const [dx, dy] = [(b.lon - a.lon) * kx, (b.lat - a.lat) * KM_PER_DEGREE];
          const length = dx * dx + dy * dy;
          const s = length === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length));
          const km = Math.hypot(ax + s * dx, ay + s * dy);
          if (walk) onFoot = Math.min(onFoot, km);
          else islet = Math.min(islet, km);
        }
      }
    }
    const metres = (km: number) => (km > REACH_KM ? Infinity : km * 1000);
    return { onFootM: metres(onFoot), isletM: metres(islet) };
  };
}
