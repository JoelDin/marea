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
 * so that the card can blend them and divide afterwards. Flags stay as they are, except for "out of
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
      values[o + 3] = 0;
      flags[i] = out;
    }
  }
}

/** Cells over which the pale tint fades before water without an index. */
const FADE = 4;
/** Cells over which the gaps of low confidence open. */
const OPENING = 5;
const CLOSED_ZONES = [VETO_REASONS.indexOf('closedZone') + 1, VETO_REASONS.indexOf('closedZoneMargin') + 1];
let scratch = new Float32Array(0);
let line = new Float32Array(0);

/** Sum of the cells within `r`, sideways and then downwards. */
function blur(a: Float32Array, cols: number, rows: number, r: number): void {
  const pass = (lines: number, skip: number, length: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const first = l * skip;
      let total = 0;
      for (let i = 0; i < Math.min(r, length); i++) total += a[first + i * next]!;
      for (let i = 0; i < length; i++) {
        const at = first + i * next;
        if (i + r < length) total += a[at + r * next]!;
        if (i > r) total -= line[i - r - 1]!;
        line[i] = a[at]!;
        a[at] = total;
      }
    }
  };
  pass(rows, cols, cols, 1);
  pass(cols, 1, rows, cols);
}

/**
 * What the shader draws edges from, one amount per cell so that a smooth curve can pass between them: no index here,
 * out of reach, danger, safety unknown. Completes `values` with how doubtful the cell is and whether it may carry
 * dots. After `packFrame`, with its results.
 *
 * Where a yes or no is softened, it is on the cautious side: danger and closed zones are whole in their cells and
 * only spread outwards; the tint fades before water without an index, never into it; a doubtful cell is always
 * over the level that opens its gaps. Only the reach of a cast, which is not about safety, is evened out.
 */
export function maskFrame(
  frame: Pick<ScoreFrame, 'grid' | 'flags'>,
  values: Uint8Array,
  flags: Uint8Array,
  masks: Uint8Array,
  lowConfidence: number,
): void {
  const { cols, rows } = frame.grid;
  const count = cols * rows;
  if (scratch.length < count * 5) scratch = new Float32Array(count * 5);
  if (line.length < Math.max(cols, rows)) line = new Float32Array(Math.max(cols, rows));
  const part = (i: number) => scratch.subarray(count * i, count * (i + 1));
  const [steps, doubt, valid, reach, asked] = [part(0), part(1), part(2), part(3), part(4)];
  // The same rounding as in `packFrame`, so that the limit itself is enough.
  const limit = Math.round(lowConfidence * 2.55);
  let [anyDoubt, anyOut] = [false, false];
  for (let i = 0; i < count; i++) {
    const f = flags[i]!;
    const has = values[i * 4 + 2]! > 0;
    const low = has && values[i * 4 + 1]! < limit;
    const land = (frame.flags[i]! & 15) === 1;
    const out = !land && (f & OUT_OF_REACH) !== 0;
    anyDoubt ||= low;
    anyOut ||= out;
    steps[i] = (f & 15) > 1 || (f !== 1 && (f & 32) !== 0) ? 0 : FADE + 1;
    doubt[i] = low ? 1 : 0;
    valid[i] = has ? 1 : 0;
    // A closed zone does not say whether it is within reach.
    asked[i] = CLOSED_ZONES.includes(f & 15) ? 0 : 1;
    reach[i] = out ? 0 : asked[i]!;
  }
  if (anyDoubt) for (const a of [doubt, valid]) blur(a, cols, rows, OPENING);
  if (anyOut) for (const a of [reach, asked]) for (let k = 0; k < 2; k++) blur(a, cols, rows, 1);

  // Steps to the nearest cell without an index, diagonals at their length: two sweeps over the grid.
  const nearer = (i: number, j: number, by: number) => {
    const d = steps[j]! + by;
    if (d < steps[i]!) steps[i] = d;
  };
  for (let row = 0, i = 0; row < rows; row++)
    for (let col = 0; col < cols; col++, i++) {
      if (col > 0) nearer(i, i - 1, 1);
      if (row === 0) continue;
      nearer(i, i - cols, 1);
      if (col > 0) nearer(i, i - cols - 1, Math.SQRT2);
      if (col < cols - 1) nearer(i, i - cols + 1, Math.SQRT2);
    }
  for (let row = rows - 1, i = count - 1; row >= 0; row--)
    for (let col = cols - 1; col >= 0; col--, i--) {
      if (col < cols - 1) nearer(i, i + 1, 1);
      if (row === rows - 1) continue;
      nearer(i, i + cols, 1);
      if (col > 0) nearer(i, i + cols - 1, Math.SQRT2);
      if (col < cols - 1) nearer(i, i + cols + 1, Math.SQRT2);
    }

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const f = flags[i]!;
    const land = (frame.flags[i]! & 15) === 1;
    const out = !land && (f & OUT_OF_REACH) !== 0;
    const safety = f === 1 ? 0 : (f >> 4) & 3;
    const within = !anyOut ? 1 : asked[i]! > 0 ? reach[i]! / asked[i]! : 0;
    const far = 255 * (1 - within);
    // The hatch ends in open water along the same smooth line as the strip, and never short of its last cell.
    const hatch = out ? 200 * within : 255;
    const whole = safety >= 2 || CLOSED_ZONES.includes(f & 15);
    masks[o] = whole ? 255 : (f & 15) > 1 ? 150 : 50 * Math.max(0, 1 - steps[i]! / (FADE + 1)) * (1 - within);
    masks[o + 1] = far;
    masks[o + 2] = safety === 3 ? hatch : 0;
    masks[o + 3] = safety === 2 ? hatch : 0;
    if (values[o + 2] === 0) continue;
    const spread = anyDoubt ? doubt[i]! / valid[i]! : 0;
    values[o + 1] = 255 * (values[o + 1]! < limit ? Math.max(0.5, spread) : Math.min(0.5, spread));
    values[o + 3] = (f & 128) !== 0 ? 255 : 0;
  }
}

let flagsOut = new Uint8Array(0);
/** Both textures of a frame. Runs in the worker: for a whole week it would hold up the page. */
export function drawFrame(
  frame: Omit<ScoreFrame, 'drawn'>,
  take: (bytes: number) => Uint8Array<ArrayBuffer>,
): NonNullable<ScoreFrame['drawn']> {
  const cells = frame.grid.cols * frame.grid.rows;
  if (flagsOut.length < cells) flagsOut = new Uint8Array(cells);
  const drawn = { values: take(cells * 4), masks: take(cells * 4) };
  packFrame(frame, drawn.values, flagsOut);
  maskFrame(frame, drawn.values, flagsOut, drawn.masks, scoringConfig().confidence.bands.medium);
  return drawn;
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
