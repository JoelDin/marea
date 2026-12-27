import { type Window, cellHeightM, cellWidthM } from './window.ts';

export interface ShoreField {
  /** Metres to the centre of the nearest marked cell; Infinity when the window has none. */
  readonly distance: Float32Array;
  /** Index of that cell, -1 when there is none. */
  readonly nearest: Int32Array;
}

/**
 * Exact distance to the nearest marked cell: columns first, then the lower envelope of parabolas along each row
 * (Felzenszwalb and Huttenlocher). Every row uses its own cell width, because degrees shrink northwards.
 */
export function distanceTo(marked: Uint8Array, w: Window): ShoreField {
  const { rows, cols } = w;
  const n = rows * cols;
  const dy = cellHeightM(w);
  const up = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  for (let i = 0; i < cols; i++) {
    for (let j = 0, last = -1; j < rows; j++) {
      const p = j * cols + i;
      if (marked[p]) last = j;
      if (last >= 0) {
        up[p] = (j - last) * dy;
        from[p] = last * cols + i;
      }
    }
    for (let j = rows - 1, last = -1; j >= 0; j--) {
      const p = j * cols + i;
      if (marked[p]) last = j;
      if (last >= 0 && (last - j) * dy < up[p]!) {
        up[p] = (last - j) * dy;
        from[p] = last * cols + i;
      }
    }
  }
  const distance = new Float32Array(n).fill(Infinity);
  const nearest = new Int32Array(n).fill(-1);
  const seat = new Int32Array(cols);
  const edge = new Float64Array(cols + 1);
  const f = new Float64Array(cols);
  for (let j = 0; j < rows; j++) {
    const dx2 = cellWidthM(w, j) ** 2;
    const at = j * cols;
    let k = -1;
    for (let q = 0; q < cols; q++) {
      f[q] = up[at + q]! ** 2 / dx2;
      if (f[q] === Infinity) continue;
      let s = -Infinity;
      while (k >= 0) {
        const v = seat[k]!;
        s = (f[q]! + q * q - (f[v]! + v * v)) / (2 * (q - v));
        if (s > edge[k]!) break;
        k--;
        s = -Infinity;
      }
      seat[++k] = q;
      edge[k] = s;
      edge[k + 1] = Infinity;
    }
    if (k < 0) continue;
    for (let q = 0, m = 0; q < cols; q++) {
      while (edge[m + 1]! < q) m++;
      const v = seat[m]!;
      distance[at + q] = Math.sqrt(((q - v) ** 2 + f[v]!) * dx2);
      nearest[at + q] = from[at + v]!;
    }
  }
  return { distance, nearest };
}
