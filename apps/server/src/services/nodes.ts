import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type ForecastTileId,
  type LatLon,
  type ModelNode,
  type NodeList,
  type Schema,
  FORECAST_TILE_NODES,
  GALICIA_BOUNDS,
  forecastTileBounds,
  forecastTileOfNode,
  inBounds,
  nodeCentre,
  parseOrThrow,
  parseWith,
  z,
  zLat,
  zLon,
  zNodeList,
  zUnit01,
} from '@marea/shared';

export interface TileNodes {
  readonly nodes: readonly ModelNode[];
  /** Those of `nodes` outside Galicia, in a tile that has Galician ones too. */
  readonly beyond: readonly ModelNode[];
  /** Outside the committed list: its own quota and budget. */
  readonly elsewhere: boolean;
}
/** What the sea model answered for a node when the list was made. */
export interface RecordedCell extends LatLon {
  /** Share of the water of the node with over 1 km of land towards that cell. */
  readonly waterBehindLand: number;
}

/** The part of nodes.json that the shared schema leaves out. The columns are checked by name. */
const FIELDS = ['lat', 'lon', 'km', 'acrossLand', 'waterBehindLand'] as const;
const zMarineCells = z.object({
  nodes: z.array(z.tuple([z.int(), z.int()])),
  marineCells: z.object({
    fields: z.tuple([
      z.literal(FIELDS[0]),
      z.literal(FIELDS[1]),
      z.literal(FIELDS[2]),
      z.literal(FIELDS[3]),
      z.literal(FIELDS[4]),
    ]),
    sources: z.array(z.nullable(z.tuple([zLat, zLon, z.number(), z.boolean(), zUnit01]))),
  }),
});
const nodeKey = (n: ModelNode) => `${n.row} ${n.col}`;

const everyNode = (id: ForecastTileId): ModelNode[] => {
  const b = forecastTileBounds(id)!;
  const south = Math.round(b.south * 12 + 0.5);
  const west = Math.round(b.west * 12 + 0.5);
  const out: ModelNode[] = [];
  // North to south, then west to east, as in data/nodes.json.
  for (let r = FORECAST_TILE_NODES - 1; r >= 0; r--)
    for (let c = 0; c < FORECAST_TILE_NODES; c++) out.push({ row: south + r, col: west + c });
  return out;
};

const inGalicia = (id: ForecastTileId): boolean => {
  const b = forecastTileBounds(id)!;
  const g = GALICIA_BOUNDS;
  return b.west < g.east && b.east > g.west && b.south < g.north && b.north > g.south;
};

/** Which nodes belong to a forecast tile. */
export class Nodes {
  readonly #paths: readonly string[];
  readonly #log: (message: string) => void;
  #cells: ReadonlyMap<string, RecordedCell> = new Map();
  #byTile: Promise<Map<ForecastTileId, ModelNode[]> | null> | null = null;

  constructor(dataDir: string, log: (message: string) => void) {
    this.#paths = [join(dataDir, 'nodes.json'), join(dataDir, 'v1', 'nodes.json')];
    this.#log = log;
  }

  async of(id: ForecastTileId): Promise<TileNodes> {
    if (!inGalicia(id)) return { nodes: everyNode(id), beyond: [], elsewhere: true };
    const list = await (this.#byTile ??= this.#read());
    if (!list) {
      // Costs about twice the calls, but the app works. tools/ground makes the list.
      this.#byTile = null;
      return { nodes: everyNode(id), beyond: [], elsewhere: false };
    }
    // The list ends at the edge of Galicia. A tile across it also serves the Portuguese or Asturian side, which
    // is paid from the budget of the rest of Europe.
    const listed = list.get(id) ?? [];
    const beyond = everyNode(id).filter(
      (n) =>
        !inBounds(nodeCentre(n), GALICIA_BOUNDS) && !listed.some((l) => l.row === n.row && l.col === n.col),
    );
    return listed.length === 0
      ? { nodes: beyond, beyond: [], elsewhere: beyond.length > 0 }
      : { nodes: [...listed, ...beyond], beyond, elsewhere: false };
  }

  /** Known after the first `of`. null = not recorded, or not in Galicia. */
  recorded(node: ModelNode): RecordedCell | null {
    return this.#cells.get(nodeKey(node)) ?? null;
  }

  async #read(): Promise<Map<ForecastTileId, ModelNode[]> | null> {
    let text: string | null = null;
    for (const path of this.#paths) text ??= await readFile(path, 'utf8').catch(() => null);
    if (text === null) {
      this.#log('nodes.json is missing: using every node of each tile');
      return null;
    }
    const json: unknown = JSON.parse(text);
    const list = parseOrThrow(zNodeList as Schema<NodeList>, json, 'nodes.json');
    const cells = parseWith(zMarineCells as Schema<z.infer<typeof zMarineCells>>, json);
    if (cells.ok && cells.value.marineCells.sources.length === list.nodes.length) {
      this.#cells = new Map(
        cells.value.marineCells.sources.flatMap((c, i) => {
          const [row, col] = list.nodes[i]!;
          return c ? [[nodeKey({ row, col }), { lat: c[0], lon: c[1], waterBehindLand: c[4] }]] : [];
        }),
      );
    } else this.#log('nodes.json has no usable marine cells: land in between is worked out');
    const out = new Map<ForecastTileId, ModelNode[]>();
    for (const [row, col] of list.nodes) {
      const id = forecastTileOfNode({ row, col });
      const nodes = out.get(id);
      if (nodes) nodes.push({ row, col });
      else out.set(id, [{ row, col }]);
    }
    return out;
  }
}
