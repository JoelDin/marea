import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  type CoastTile,
  type GroundLevel,
  type GroundTileId,
  type LatLon,
  type SeafloorTile,
  decodeCoastTile,
  decodeSeafloorTile,
  groundCellAt,
} from '@marea/shared';
import { TILES } from './raw.ts';

export interface GroundAt {
  readonly tile: GroundTileId;
  readonly index: number;
  readonly seafloor: SeafloorTile;
  readonly coast: CoastTile;
}

/** Reads the committed tiles, the same files the app gets. Null where there is no tile. */
export function committedGround(): (p: LatLon, level: GroundLevel) => GroundAt | null {
  const tiles = new Map<string, { seafloor: SeafloorTile; coast: CoastTile } | null>();
  const read = (kind: 'seafloor' | 'coast', id: string) =>
    gunzipSync(readFileSync(join(TILES, kind, `${id}.bin`)));
  return (p, level) => {
    const { tile, index } = groundCellAt(p, level);
    let pair = tiles.get(tile);
    if (pair === undefined) {
      try {
        pair = {
          seafloor: decodeSeafloorTile(read('seafloor', tile)),
          coast: decodeCoastTile(read('coast', tile)),
        };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        pair = null;
      }
      tiles.set(tile, pair);
    }
    return pair && { tile, index, ...pair };
  };
}
