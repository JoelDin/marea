import { type ScoreGrid, NO_SCORE, groundTileBounds, packFlags } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { contourLines, soften } from '../ground/contours.ts';
import { DEEPEST_TINT, tintPosition } from '../ground/tiles.ts';
import { paletteBytes, parseColour, toHex } from '../style/palette.ts';
import { gridCovers, packFrame } from './frame.ts';
import { mercatorBend } from './GroundLayer.ts';

const LAND = packFlags('land', 'ok', false, true);
const OK = packFlags(null, 'ok', false, false);
const DANGER = packFlags(null, 'danger', false, true);
const DEEP = packFlags('tooDeep', 'danger', false, true);

/** Level 16 cells are about 440 m wide at 43 degrees north. */
const grid = (cols: number, rows: number): ScoreGrid => ({ k: 16, x0: 31400, y0: 23880, cols, rows });
function pack(cols: number, rows: number, flags: number[], score: number[]) {
  const values = new Uint8Array(cols * rows * 4);
  const out = new Uint8Array(cols * rows);
  packFrame(
    {
      grid: grid(cols, rows),
      flags: Uint8Array.from(flags),
      score: Uint8Array.from(score),
      confidence: new Uint8Array(cols * rows).fill(60),
    },
    values,
    out,
  );
  return { values, flags: [...out] };
}

describe('frames for the graphics card', () => {
  it('stretches the sea over the first land cell, with the least safe neighbour whole', () => {
    const p = pack(5, 1, [OK, DANGER, LAND, LAND, LAND], [80, 40, 0, 0, 0]);
    expect(p.flags).toEqual([OK, DANGER, DANGER, 1, 1]);
    expect(p.values[2 * 4]).toBe(Math.round(40 * 2.55));
    expect(p.values[2 * 4 + 2]).toBe(255);
    expect(p.values[3 * 4 + 2]).toBe(0);
  });
  it('never mixes a cell without an index into the tint', () => {
    const p = pack(3, 1, [OK, OK, LAND], [80, NO_SCORE, 0]);
    expect(p.values[1 * 4 + 2]).toBe(0);
    expect(p.values[2 * 4 + 2]).toBe(0);
  });
  it('marks deep water as out of reach, except beside land: a steep coast keeps its danger', () => {
    const p = pack(5, 1, [LAND, DEEP, DEEP, DEEP, DEEP], [0, NO_SCORE, NO_SCORE, NO_SCORE, NO_SCORE]);
    expect(p.flags.map((f) => (f & 64) !== 0)).toEqual([false, false, true, true, true]);
    expect((p.flags[1]! >> 4) & 3).toBe(3);
  });
  it('knows when a grid no longer covers the view', () => {
    expect(gridCovers(grid(20, 20), grid(10, 10))).toBe(true);
    expect(gridCovers(grid(10, 10), grid(20, 20))).toBe(false);
  });
});

describe('colours', () => {
  it('interpolates the stops and ends exactly on them', () => {
    const p = paletteBytes(['#efeabc', '#5a883c', '#00442c']);
    const at = (i: number) => toHex([p[i * 4]! / 255, p[i * 4 + 1]! / 255, p[i * 4 + 2]! / 255]);
    expect(at(0)).toBe('#efeabc');
    expect(at(255)).toBe('#00442c');
    expect(p[3]).toBe(255);
  });
  it('reads the notations of the tokens', () => {
    expect(parseColour('#fff')).toEqual(parseColour('#ffffff'));
  });
});

describe('ground', () => {
  const square = (values: number[], cols: number) => ({
    cols,
    rows: values.length / cols,
    values: Float32Array.from(values),
    west: -8,
    north: 43,
    step: 0.001,
  });
  it('draws a contour between the values that enclose it', () => {
    const lines = contourLines(square([0, 10, 20, 0, 10, 20], 3), 5);
    expect(lines).toHaveLength(1);
    for (const [lon] of lines[0]!) expect(lon).toBeCloseTo(-8 + 0.0005, 6);
  });
  it('closes a line around a peak and leaves holes where there are no values', () => {
    const [ring] = contourLines(square([0, 0, 0, 0, 9, 0, 0, 0, 0], 3), 5);
    expect(ring![0]).toEqual(ring!.at(-1));
    expect(contourLines(square([0, NaN, 9, 0, NaN, 9], 3), 5)).toEqual([]);
  });
  it('softens without moving the ends of an open line', () => {
    const line: [number, number][] = [[0, 0], [1, 0], [1, 1]]; // prettier-ignore
    const soft = soften(line);
    expect(soft[0]).toEqual([0, 0]);
    expect(soft.at(-1)).toEqual([1, 1]);
  });
  it('gives shallow water most of the tint', () => {
    expect(tintPosition(0)).toBe(0);
    expect(tintPosition(DEEPEST_TINT)).toBe(1);
    expect(tintPosition(20)).toBeGreaterThan(0.4);
  });
  it('corrects the rows of a tile for the Mercator projection', () => {
    const { north, south } = groundTileBounds('1_48_170')!;
    const bend = mercatorBend(north, south);
    expect(bend).not.toBe(0);
    expect(Math.abs(bend)).toBeLessThan(0.02);
  });
});
