import {
  type CoastTile,
  type GroundTileId,
  type LatLon,
  type ModelNode,
  GROUND_CELLS_PER_DEGREE,
  GROUND_STATE,
  NODES_PER_DEGREE,
  decodeCoastTile,
  distanceKm,
  groundCellAt,
  groundState,
  gunzipBytes,
  nodeCentre,
} from '@marea/shared';
import { type TileFiles } from './tileFiles.ts';

const STEP_KM = 0.2;
/** One stretch of land longer than this puts the cell in another ria. */
const LONGEST_LAND_KM = 1;
/** Nearer than this, the cell is that of the node itself and they share the same water. */
const OWN_CELL_KM = 1;
/** Level-1 ground cells along the side of a node. */
const PER_NODE = GROUND_CELLS_PER_DEGREE[1] / NODES_PER_DEGREE;

/** Tells whether a straight line crosses land, on the committed coast tiles of about 460 m. */
export class Land {
  readonly #files: TileFiles;
  readonly #tiles = new Map<GroundTileId, Promise<CoastTile | null>>();
  readonly #log: (message: string) => void;
  constructor(files: TileFiles, log: (message: string) => void) {
    this.#files = files;
    this.#log = log;
  }

  /** False also where no coast is known: outside Galicia confidence is already lowered for that. */
  async crosses(from: LatLon, to: LatLon): Promise<boolean> {
    const km = distanceKm(from, to);
    const steps = Math.ceil(km / STEP_KM);
    let stretch = 0;
    for (let i = 0; i <= steps; i++) {
      const f = steps === 0 ? 0 : i / steps;
      const at = { lat: from.lat + (to.lat - from.lat) * f, lon: from.lon + (to.lon - from.lon) * f };
      stretch = (await this.#isLand(at)) ? stretch + km / steps : 0;
      if (stretch > LONGEST_LAND_KM) return true;
    }
    return false;
  }

  /**
   * True when more than half of the water of a node has land towards the cell. The centre of a coastal node is
   * often inland, so the line to it says little about the water where people fish.
   */
  async hidesWater(node: ModelNode, cell: LatLon): Promise<boolean> {
    if (distanceKm(nodeCentre(node), cell) < OWN_CELL_KM) return false;
    let wet = 0;
    let behind = 0;
    for (let k = 0; k < PER_NODE ** 2; k++) {
      const at = {
        lat: (node.row + (Math.floor(k / PER_NODE) + 0.5) / PER_NODE - 0.5) / NODES_PER_DEGREE,
        lon: (node.col + ((k % PER_NODE) + 0.5) / PER_NODE - 0.5) / NODES_PER_DEGREE,
      };
      if ((await this.#isLand(at)) !== false) continue;
      wet++;
      if (await this.crosses(cell, at)) behind++;
    }
    return wet > 0 && behind / wet > 0.5;
  }

  /** null = no coast known there. */
  async #isLand(at: LatLon): Promise<boolean | null> {
    const cell = groundCellAt(at, 1);
    const tile = await this.#tile(cell.tile);
    return tile && groundState(tile.state[cell.index]!) === GROUND_STATE.land;
  }

  #tile(id: GroundTileId): Promise<CoastTile | null> {
    let tile = this.#tiles.get(id);
    if (!tile) {
      tile = this.#files.read('coast', id).then(
        async (bytes) => (bytes ? decodeCoastTile(await gunzipBytes(bytes)) : null),
      ).catch((e: unknown) => {
        this.#log(`coast tile ${id}: ${String(e)}`);
        return null;
      }); // prettier-ignore
      this.#tiles.set(id, tile);
      // Not there yet, or broken: look again next time.
      void tile.then((t) => t ?? this.#tiles.delete(id));
      if (this.#tiles.size > 60) this.#tiles.delete(this.#tiles.keys().next().value!);
    }
    return tile;
  }
}
