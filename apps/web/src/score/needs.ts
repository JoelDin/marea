/** Which data a question needs. Pure: the loading is in `store.ts`. */
import { nearestTidePort } from '@marea/tides';
import {
  type Bounds, type ForecastTileId, type GroundLevel, type GroundTileId, type LatLon, type ModelNode,
  FORECAST_TILE_NODES, GALICIA_BOUNDS, NODES_PER_DEGREE, distanceKm, forecastTileBounds, forecastTileOfNode, forecastTilesFor,
  groundTileBounds, groundTilesFor, isForecastTileId, isGroundTileId, nodeCentre, surroundingNodes,
} from '@marea/shared'; // prettier-ignore

export type Need =
  | { readonly kind: 'forecast' | 'satellite'; readonly id: ForecastTileId }
  | { readonly kind: 'seafloor' | 'coast'; readonly id: GroundTileId }
  /** `id` names the port or the model series; `at` is where to ask for it. */
  | { readonly kind: 'tides'; readonly id: string; readonly at: LatLon }
  | { readonly kind: 'warnings'; readonly id: 'warnings' };
export const needKey = (n: Pick<Need, 'kind' | 'id'>): string => `${n.kind} ${n.id}`;

/** A far view would ask for hundreds of tiles, each one a request to a free service. The centre comes first. */
export const MAX_FORECAST_TILES = 48;
/** Of those, the ones outside Galicia: they share a small daily allowance among all visitors. */
export const MAX_TILES_ELSEWHERE = 12;
export const MAX_GROUND_TILES = 40;
/** A tap on land looks for water this far. The worker uses the same distance. */
const TAP_REACH_KM = 5;

const middle = (b: Bounds): LatLon => ({ lat: (b.south + b.north) / 2, lon: (b.west + b.east) / 2 });
function nearestTiles<T extends string>(
  ids: T[],
  to: LatLon,
  boundsOf: (id: T) => Bounds | null,
  max: number,
) {
  if (ids.length <= max) return ids;
  const km = new Map(ids.map((id) => [id, distanceKm(middle(boundsOf(id)!), to)]));
  return ids.sort((a, b) => km.get(a)! - km.get(b)!).slice(0, max);
}

/** The table of each port that some node uses. Outside Galicia, one model series per forecast tile. */
export function tideNeeds(nodes: readonly ModelNode[]): Need[] {
  const out = new Map<string, Need>();
  const outside = new Map<ForecastTileId, LatLon[]>();
  for (const node of nodes) {
    const centre = nodeCentre(node);
    const port = nearestTidePort(centre);
    if (port)
      out.set(`port ${port.id}`, { kind: 'tides', id: `port ${port.id}`, at: { lat: port.lat, lon: port.lon } }); // prettier-ignore
    else {
      const tile = forecastTileOfNode(node);
      outside.set(tile, [...(outside.get(tile) ?? []), centre]);
    }
  }
  for (const [tile, centres] of outside) {
    // Of the nodes without a port, the one nearest the middle: the middle itself may fall inside Galicia.
    const to = middle(forecastTileBounds(tile)!);
    const at = centres.reduce((a, b) => (distanceKm(b, to) < distanceKm(a, to) ? b : a));
    out.set(`model ${tile}`, { kind: 'tides', id: `model ${tile}`, at });
  }
  return [...out.values()];
}

function nodesOfTiles(ids: readonly ForecastTileId[], within: Bounds): ModelNode[] {
  const pad = 1 / NODES_PER_DEGREE;
  const out: ModelNode[] = [];
  for (const id of ids) {
    const b = forecastTileBounds(id)!;
    for (let i = 0; i < FORECAST_TILE_NODES ** 2; i++) {
      const node = {
        row: Math.round(b.south * NODES_PER_DEGREE + 0.5) + Math.floor(i / FORECAST_TILE_NODES),
        col: Math.round(b.west * NODES_PER_DEGREE + 0.5) + (i % FORECAST_TILE_NODES),
      };
      const c = nodeCentre(node);
      const near =
        c.lat >= within.south - pad && c.lat <= within.north + pad && c.lon >= within.west - pad && c.lon <= within.east + pad; // prettier-ignore
      if (near) out.push(node);
    }
  }
  return out;
}

const WARNINGS: Need = { kind: 'warnings', id: 'warnings' };
const weather = (ids: readonly ForecastTileId[]): Need[] =>
  ids.flatMap((id): Need[] => [{ kind: 'forecast', id }, { kind: 'satellite', id }]); // prettier-ignore
const ground = (ids: readonly GroundTileId[]): Need[] =>
  ids.flatMap((id): Need[] => [{ kind: 'seafloor', id }, { kind: 'coast', id }]); // prettier-ignore

const inGalicia = (id: ForecastTileId): boolean => {
  const b = forecastTileBounds(id)!;
  const g = GALICIA_BOUNDS;
  return b.north > g.south && b.south < g.north && b.east > g.west && b.west < g.east;
};
export function needsOfView(view: Bounds, level: GroundLevel): Need[] {
  const centre = middle(view);
  const all = forecastTilesFor(view).filter(isForecastTileId);
  const near = (ids: ForecastTileId[], max: number) => nearestTiles(ids, centre, forecastTileBounds, max);
  const tiles = [
    ...near(
      all.filter((id) => inGalicia(id)),
      MAX_FORECAST_TILES,
    ),
    ...near(
      all.filter((id) => !inGalicia(id)),
      MAX_TILES_ELSEWHERE,
    ),
  ];
  const cells = nearestTiles(groundTilesFor(view, level).filter(isGroundTileId), centre, groundTileBounds, MAX_GROUND_TILES); // prettier-ignore
  return [...weather(tiles), ...ground(cells), ...tideNeeds(nodesOfTiles(tiles, view)), WARNINGS];
}

const around = (p: LatLon): Bounds => {
  const dLat = TAP_REACH_KM / 111.195;
  const dLon = dLat / Math.cos((p.lat * Math.PI) / 180);
  return { south: p.lat - dLat, north: p.lat + dLat, west: p.lon - dLon, east: p.lon + dLon };
};
/** Room for the tap to move to the nearest water. */
export function needsOfPoint(p: LatLon): Need[] {
  return needsOfView(around(p), 0);
}
/** For a place without fine ground. */
export const coarseGround = (p: LatLon): Need[] =>
  ground(groundTilesFor(around(p), 1).filter(isGroundTileId));

/** The spots bring their ground with them, so only the weather around each one is needed. */
export function needsOfSpots(points: readonly LatLon[]): Need[] {
  const nodes = new Map<string, ModelNode>();
  for (const p of points)
    for (const { node } of surroundingNodes(p)) nodes.set(`${node.row} ${node.col}`, node);
  const all = [...nodes.values()];
  const tiles = [...new Set(all.map(forecastTileOfNode))].filter(isForecastTileId);
  return [...weather(tiles), ...tideNeeds(all), WARNINGS];
}
export function joinNeeds(...lists: readonly (readonly Need[])[]): Need[] {
  return [...new Map(lists.flat().map((n) => [needKey(n), n])).values()];
}
