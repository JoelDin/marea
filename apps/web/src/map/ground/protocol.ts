import { type GroundTileId } from '@marea/shared';
import { type Line } from './contours.ts';
import { type GroundPixels } from './tiles.ts';

export type GroundRequest =
  /** Files as received, still gzipped. Without `seafloor` the tile gives only the coast. */
  | {
      readonly type: 'tile';
      readonly id: GroundTileId;
      readonly coast: ArrayBuffer;
      readonly seafloor: ArrayBuffer | null;
    }
  | { readonly type: 'contours'; readonly job: number; readonly ids: readonly GroundTileId[] }
  | { readonly type: 'drop'; readonly ids: readonly GroundTileId[] };
export type GroundResponse =
  | { readonly type: 'tile'; readonly pixels: GroundPixels }
  | { readonly type: 'rejected'; readonly id: GroundTileId }
  | {
      readonly type: 'contours';
      readonly job: number;
      readonly lines: readonly { readonly level: number; readonly line: Line }[];
    };
