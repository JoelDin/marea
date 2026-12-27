import { NO_SCORE, type ScoreFrame, type ScoreGrid, VETO_REASONS, inverseMercatorY } from '@marea/shared';
import { scoringConfig } from '@marea/config';

const OUT_OF_REACH = 64;
/** Codes of the reasons that only open water has: as they win over "out of reach", the frame does not say it. */
const DEEP = VETO_REASONS.indexOf('tooDeep') + 1;

/**
 * Sea cells within casting reach of land, 1 each. From shore, danger is hatched only there; but a cell vetoed for
 * its depth does not carry the "out of reach" flag, so the land around it has to answer.
 */
function besideLand(grid: ScoreGrid, flags: Uint8Array): Uint8Array {
  const { cols, rows } = grid;
  const lat = inverseMercatorY((grid.y0 + rows / 2) / 2 ** grid.k);
  const metres = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / 2 ** grid.k;
  const r = Math.max(1, Math.ceil(scoringConfig().shoreReachM / metres));
  const across = new Uint8Array(cols * rows);
  const out = new Uint8Array(cols * rows);
  // Sideways and then downwards: the same square as one pass, for far fewer readings.
  for (let row = 0; row < rows; row++)
    for (let col = 0, last = -Infinity; col < cols + r; col++) {
      if (col < cols && (flags[row * cols + col]! & 15) === 1) last = col;
      if (col >= r && col - last <= 2 * r) across[row * cols + col - r] = 1;
    }
  for (let col = 0; col < cols; col++)
    for (let row = 0, last = -Infinity; row < rows + r; row++) {
      if (row < rows && across[row * cols + col]) last = row;
      if (row >= r && row - last <= 2 * r) out[(row - r) * cols + col] = 1;
    }
  return out;
}

/**
 * Bytes of the two textures of a frame. Values: score and confidence multiplied by "valid", then valid itself,
 * so that the card can blend them and divide afterwards. Flags travel untouched, except for "out of
 * reach", completed where a veto hid it.
 *
 * The outermost ring of land takes the mean of the sea cells beside it. The map clips the layer at the real
 * coast, so without this a strip of up to one cell of water along the shore would look like missing data.
 */
export function packFrame(
  frame: Pick<ScoreFrame, 'grid' | 'score' | 'confidence' | 'flags'>,
  values: Uint8Array,
  flags: Uint8Array,
): void {
  const { cols, rows } = frame.grid;
  const { score, confidence, flags: source } = frame;
  const LAND = 1;
  let near: Uint8Array | null = null;
  for (let row = 0, i = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++, i++) {
      const f = source[i]!;
      let s = 0;
      let c = 0;
      let valid = 0;
      let out = f;
      if ((f & 15) === 0 && score[i] !== NO_SCORE) {
        s = score[i]!;
        c = confidence[i]!;
        valid = 1;
      } else if ((f & 15) === LAND) {
        // Inland water keeps nothing of the model, not even its danger.
        out = LAND;
        let n = 0;
        let worst = -1;
        for (let dy = -1; dy <= 1; dy++) {
          const y = row + dy;
          if (y < 0 || y >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const x = col + dx;
            if (x < 0 || x >= cols) continue;
            const j = y * cols + x;
            const g = source[j]!;
            if ((g & 15) !== 0 || score[j] === NO_SCORE) continue;
            s += score[j]!;
            c += confidence[j]!;
            n++;
            // The whole byte of one neighbour, the least safe one: codes are never averaged.
            if (worst < 0 || (g & 48) > (worst & 48)) worst = g;
          }
        }
        if (n > 0) {
          s /= n;
          c /= n;
          valid = 1;
          out = worst;
        }
      } else if ((f & 15) >= DEEP) {
        near ??= besideLand(frame.grid, source);
        if (!near[i]) out = f | OUT_OF_REACH;
      }
      const o = i * 4;
      values[o] = Math.round(s * 2.55);
      values[o + 1] = Math.round(c * 2.55);
      values[o + 2] = valid * 255;
      values[o + 3] = 255;
      flags[i] = out;
    }
  }
}

/** Edges of a grid in 0..1 Mercator coordinates. */
export const gridEdges = (g: ScoreGrid) => {
  const n = 2 ** g.k;
  return { x0: g.x0 / n, y0: g.y0 / n, x1: (g.x0 + g.cols) / n, y1: (g.y0 + g.rows) / n };
};
/** True when `outer` covers all of `inner`. */
export function gridCovers(outer: ScoreGrid, inner: ScoreGrid): boolean {
  const [a, b] = [gridEdges(outer), gridEdges(inner)];
  // One draft cell of tolerance: two levels round the same view differently.
  const e = 1 / 2 ** Math.min(outer.k, inner.k);
  return a.x0 <= b.x0 + e && a.y0 <= b.y0 + e && a.x1 >= b.x1 - e && a.y1 >= b.y1 - e;
}
