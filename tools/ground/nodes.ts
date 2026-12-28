import { createHash } from 'node:crypto';
import { CREDITS, longestLandKm } from '@marea/bathymetry';
import {
  FORECAST_TILE_NODES,
  GALICIA_BOUNDS,
  GROUND_STATE,
  type LatLon,
  MAX_BORROW_KM,
  type ModelNode,
  NODES_PER_DEGREE,
  distanceKm,
  groundState,
  inBounds,
  nodeAt,
  nodeCentre,
  surroundingNodes,
} from '@marea/shared';
import { committedGround } from './committed.ts';
import { type Options, json, rawFile } from './raw.ts';
import { OFFSHORE_LIMIT_M } from './tiles.ts';
import { writeData } from './write.ts';

const key = ({ row, col }: ModelNode) => `${row},${col}`;
const CELLS = 240;
/** Coordinates per request. The service counts each one as a call. */
const BATCH = 50;
/** Nearer than half a cell: the answer is the cell of the node itself. */
const OWN_CELL_KM = 1;

/**
 * Nodes that hold water within 12 nautical miles, plus the neighbours needed to interpolate at any such point.
 * A neighbour without any water has no values to give and is left out.
 */
export function chooseNodes(
  shoreDistanceM: (p: LatLon) => number | null,
  box = GALICIA_BOUNDS,
): { readonly own: number; readonly nodes: ModelNode[] } {
  const own = new Map<string, ModelNode>();
  const wet = new Set<string>();
  const needed = new Map<string, ModelNode>();
  // One node more on each side: a point at the edge of the box is interpolated from beyond it.
  const pad = CELLS / NODES_PER_DEGREE;
  const rows = Math.round((box.north - box.south) * CELLS);
  const cols = Math.round((box.east - box.west) * CELLS);
  for (let j = -pad; j < rows + pad; j++) {
    for (let i = -pad; i < cols + pad; i++) {
      const p = { lat: box.north - (j + 0.5) / CELLS, lon: box.west + (i + 0.5) / CELLS };
      const d = shoreDistanceM(p);
      if (d === null) continue;
      const node = nodeAt(p);
      wet.add(key(node));
      if (d > OFFSHORE_LIMIT_M || !inBounds(p, box)) continue;
      own.set(key(node), node);
      for (const s of surroundingNodes(p)) if (s.weight > 0) needed.set(key(s.node), s.node);
    }
  }
  const nodes = [...needed.values()]
    .filter((n) => wet.has(key(n)))
    .sort((a, b) => b.row - a.row || a.col - b.col);
  return { own: own.size, nodes };
}

function shareBehindLand(
  node: ModelNode,
  cell: LatLon,
  isLand: (lat: number, lon: number) => boolean,
): number {
  const perNode = CELLS / NODES_PER_DEGREE;
  let wet = 0;
  let behind = 0;
  for (let k = 0; k < perNode ** 2; k++) {
    const p = {
      lat: (node.row + (Math.floor(k / perNode) + 0.5) / perNode - 0.5) / NODES_PER_DEGREE,
      lon: (node.col + ((k % perNode) + 0.5) / perNode - 0.5) / NODES_PER_DEGREE,
    };
    if (isLand(p.lat, p.lon)) continue;
    wet++;
    if (longestLandKm(cell, p, isLand) > 1) behind++;
  }
  return wet === 0 ? 1 : Number((behind / wet).toFixed(2));
}

/** The service answers one place with an object and several with a list. */
const answers = (bytes: Buffer): Answer[] => {
  const a = json(bytes) as Answer | Answer[];
  return Array.isArray(a) ? a : [a];
};
interface Answer {
  readonly latitude: number;
  readonly longitude: number;
  readonly hourly: { readonly wave_height: readonly (number | null)[] };
}

export async function buildNodes(options: Options): Promise<void> {
  console.log('Model nodes');
  const ground = committedGround();
  const stateAt = (p: LatLon) => {
    const g = ground(p, 1);
    return g && groundState(g.coast.state[g.index]!);
  };
  const { own, nodes } = chooseNodes((p) => {
    const g = ground(p, 1);
    return !g || groundState(g.coast.state[g.index]!) === GROUND_STATE.land
      ? null
      : g.coast.shoreDistance[g.index]! * 100;
  });
  const tiles = new Set(
    nodes.map((n) => `${Math.floor(n.row / FORECAST_TILE_NODES)},${Math.floor(n.col / FORECAST_TILE_NODES)}`),
  );
  console.log(
    `  ${own} nodes with water, ${nodes.length} with their neighbours, ${tiles.size} forecast tiles`,
  );
  if (nodes.length < 260 || nodes.length > 320) throw new Error('expected 260 to 320 nodes');

  const sources: ([number, number, number, boolean, number] | null)[] = [];
  let checked = 0;
  for (let at = 0; at < nodes.length; at += BATCH) {
    const part = nodes.slice(at, at + BATCH).map(nodeCentre);
    const url = `https://marine-api.open-meteo.com/v1/marine?${new URLSearchParams({
      latitude: part.map((p) => p.lat.toFixed(4)).join(','),
      longitude: part.map((p) => p.lon.toFixed(4)).join(','),
      hourly: 'wave_height',
      forecast_days: '1',
      timezone: 'GMT',
      cell_selection: 'sea',
    }).toString()}`;
    // Named after the whole request: a list that changes in the middle must be asked for again.
    const name = `open-meteo/cells_${createHash('sha256').update(url).digest('hex').slice(0, 12)}.json`;
    const file = await rawFile(options, name, { url }, (b) => {
      if (answers(b).length !== part.length) throw new Error('wrong number of places');
    });
    checked = Math.max(checked, file.at);
    for (const [k, a] of answers(file.bytes).entries()) {
      // Cell centres are on whole twelfths; the service adds the noise of 32-bit numbers.
      const tidy = (v: number) => Math.round(v * NODES_PER_DEGREE) / NODES_PER_DEGREE;
      const cell = { lat: tidy(a.latitude), lon: tidy(a.longitude) };
      const km = distanceKm(part[k]!, cell);
      const empty = a.hourly.wave_height.every((v) => v === null);
      const isLand = (lat: number, lon: number) => stateAt({ lat, lon }) === GROUND_STATE.land;
      const across = longestLandKm(cell, part[k]!, isLand) > 1;
      // In its own cell a node shares the water of the model, whatever lies between.
      const behind = km < OWN_CELL_KM ? 0 : shareBehindLand(nodes[at + k]!, cell, isLand);
      sources.push(
        empty || km > MAX_BORROW_KM
          ? null
          : [Number(cell.lat.toFixed(5)), Number(cell.lon.toFixed(5)), Number(km.toFixed(1)), across, behind],
      );
    }
  }
  await writeData('nodes.json', {
    version: 1,
    attribution: [CREDITS.osm, 'Model cells: Open-Meteo.com, CC BY 4.0'],
    nodes: nodes.map((n) => [n.row, n.col]),
    // Not part of zNodeList: what the marine service answered on `checked`, one entry per node. `acrossLand` is the
    // rule of forecast.ts. `waterBehindLand` is
    // the share of the water of the node that has over 1 km of land towards the cell; many node centres are on land.
    marineCells: {
      checked: new Date(checked).toISOString().slice(0, 10),
      fields: ['lat', 'lon', 'km', 'acrossLand', 'waterBehindLand'],
      sources,
    },
  });
  const some = sources.filter((s) => s !== null);
  console.log(
    `  ${new Set(some.map((s) => `${s[0]},${s[1]}`)).size} real cells, ` +
      `${some.filter((s) => s[2] > OWN_CELL_KM).length} nodes borrow one, ${some.filter((s) => s[3]).length} across land (${some.filter((s) => s[4] > 0.5).length} have most of their water behind land), ` +
      `${sources.length - some.length} without data`,
  );
}
