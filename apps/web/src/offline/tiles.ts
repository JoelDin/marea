import { type Bounds, mercatorX, mercatorY } from '@marea/shared';

export interface TileXyz {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}
export const AREA_MIN_ZOOM = 5;
/** The base map has nothing finer; closer views stretch these. */
export const AREA_MAX_ZOOM = 14;

const range = (b: Bounds, z: number) => {
  const n = 2 ** z;
  const at = (v: number) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
  return {
    x0: at(mercatorX(b.west)),
    x1: at(mercatorX(b.east)),
    y0: at(mercatorY(b.north)),
    y1: at(mercatorY(b.south)),
  };
};
/** Counted without listing them, so a huge area costs nothing to refuse. */
export function countTiles(b: Bounds, z: number): number {
  const r = range(b, z);
  return (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
}
/** From the widest view to the closest. */
export function tilesFor(b: Bounds): TileXyz[] {
  const out: TileXyz[] = [];
  for (let z = AREA_MIN_ZOOM; z <= AREA_MAX_ZOOM; z++) {
    const r = range(b, z);
    for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) out.push({ z, x, y });
  }
  return out;
}
