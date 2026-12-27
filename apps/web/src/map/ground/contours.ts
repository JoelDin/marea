/** A regular grid of values with rows from north to south. NaN = no value: lines stop there. */
export interface ValueGrid {
  readonly cols: number;
  readonly rows: number;
  readonly values: Float32Array;
  /** Centre of the first value, degrees. */
  readonly west: number;
  readonly north: number;
  /** Degrees between neighbours. */
  readonly step: number;
}
export type Line = [lon: number, lat: number][];

/**
 * Marching squares: the lines where the grid crosses `level`, joined end to end. Points lie on the edges between
 * neighbouring values, so a line can never show more detail than the grid holds.
 */
export function contourLines(grid: ValueGrid, level: number, shortest = 0): Line[] {
  const { cols, rows, values: v } = grid;
  /** Points by the edge they cross: 2 * index for the edge to the east, + 1 for the one to the south. */
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const [la, lb] = [links.get(a), links.get(b)];
    if (la) la.push(b);
    else links.set(a, [b]);
    if (lb) lb.push(a);
    else links.set(b, [a]);
  };
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      const [nw, ne, sw, se] = [v[i]!, v[i + 1]!, v[i + cols]!, v[i + cols + 1]!];
      const sum = nw + ne + sw + se;
      if (Number.isNaN(sum)) continue;
      const code =
        (nw >= level ? 8 : 0) | (ne >= level ? 4 : 0) | (se >= level ? 2 : 0) | (sw >= level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const north = 2 * i;
      const south = 2 * (i + cols);
      const west = 2 * i + 1;
      const east = 2 * (i + 1) + 1;
      const middleIn = sum / 4 >= level;
      switch (code) {
        case 1: case 14: link(west, south); break;
        case 2: case 13: link(south, east); break;
        case 3: case 12: link(west, east); break;
        case 4: case 11: link(north, east); break;
        case 6: case 9: link(north, south); break;
        case 7: case 8: link(west, north); break;
        // Two corners across: the mean of the four says which side is joined.
        case 5: if (middleIn) { link(west, north); link(south, east); } else { link(west, south); link(north, east); } break;
        case 10: if (middleIn) { link(west, south); link(north, east); } else { link(west, north); link(south, east); } break;
      } // prettier-ignore
    }
  }
  const at = (edge: number): [number, number] => {
    const i = edge >> 1;
    const c = i % cols;
    const r = (i - c) / cols;
    const vertical = (edge & 1) === 1;
    const [a, b] = [v[i]!, v[vertical ? i + cols : i + 1]!];
    const f = (level - a) / (b - a);
    return [
      grid.west + (c + (vertical ? 0 : f)) * grid.step,
      grid.north - (r + (vertical ? f : 0)) * grid.step,
    ];
  };
  const lines: Line[] = [];
  const walk = (start: number) => {
    const edges = [start];
    let here = start;
    for (;;) {
      const next = links.get(here)?.pop();
      if (next === undefined) break;
      const back = links.get(next)!;
      back.splice(back.indexOf(here), 1);
      edges.push(next);
      here = next;
    }
    if (edges.length > 1 && edges.length >= shortest) lines.push(edges.map(at));
  };
  // Open lines first, from their ends; what is left are rings.
  for (const [edge, to] of links) if (to.length === 1) walk(edge);
  for (const [edge, to] of links) if (to.length > 0) walk(edge);
  return lines;
}

/** One pass of corner cutting. Moves no point by more than a quarter of a cell. */
export function soften(line: Line): Line {
  if (line.length < 4) return line;
  const [first, last] = [line[0]!, line.at(-1)!];
  const ring = first[0] === last[0] && first[1] === last[1];
  const out: Line = ring ? [] : [first];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
    out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  out.push(ring ? [...out[0]!] : last);
  return out;
}

/** Mean of each value with its neighbours (weights 1 2 1). Removes the steps of whole decimetres. */
export function smooth(grid: ValueGrid): ValueGrid {
  const { cols, rows, values } = grid;
  const pass = (src: Float32Array, stride: number, limit: (i: number) => boolean) => {
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i++) {
      const v = src[i]!;
      const a = limit(i) ? NaN : src[i - stride]!;
      const b = limit(i + stride) ? NaN : src[i + stride]!;
      out[i] = (2 * v + (Number.isNaN(a) ? v : a) + (Number.isNaN(b) ? v : b)) / 4;
    }
    return out;
  };
  const x = pass(values, 1, (i) => i % cols === 0);
  return { ...grid, values: pass(x, cols, (i) => i < cols || i >= rows * cols) };
}
