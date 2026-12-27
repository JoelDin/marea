import { type ScoreGrid, NO_SCORE, groundTileBounds, packFlags } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { contourLines, soften } from '../ground/contours.ts';
import { DEEPEST_TINT, tintPosition } from '../ground/tiles.ts';
import { paletteBytes, parseColour, toHex } from '../style/palette.ts';
import { temperatureRange } from './FieldLayer.ts';
import { gridCovers, maskFrame, packFrame } from './frame.ts';
import { mercatorBend } from './GroundLayer.ts';
import { COVER } from './scoreShader.ts';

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

describe('smooth edges', () => {
  const [cols, rows] = [24, 24];
  const CLOSED = packFlags('closedZone', 'ok', false, true);
  const FAR = packFlags(null, 'ok', true, true);
  const FAR_DANGER = packFlags(null, 'danger', true, true);
  const UNKNOWN = packFlags(null, 'unknown', false, true);
  const kinds = [LAND, OK, OK, DANGER, UNKNOWN, DEEP, CLOSED, FAR, FAR_DANGER];
  // A fixed sequence, so that a failure can be repeated.
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const source = Array.from({ length: cols * rows }, () => kinds[Math.floor(next() * kinds.length)]!);
  const conf = source.map(() => (next() < 0.3 ? 30 : 70));
  const values = new Uint8Array(cols * rows * 4);
  const masks = new Uint8Array(cols * rows * 4);
  const flags = new Uint8Array(cols * rows);
  const frame = {
    grid: grid(cols, rows),
    flags: Uint8Array.from(source),
    score: Uint8Array.from(source, (f) => ((f & 15) === 0 ? 70 : NO_SCORE)),
    confidence: Uint8Array.from(conf),
  };
  packFrame(frame, values, flags);
  maskFrame(frame, values, flags, masks, 45);

  /** The same quadratic B-spline as the shader, at a point measured in cells. */
  const smoothed = (channel: number, x: number, y: number): number => {
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const weights = (f: number) => [0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2];
    const [wx, wy] = [weights(x - c - 0.5), weights(y - r - 0.5)];
    let sum = 0;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const col = Math.min(cols - 1, Math.max(0, c + i - 1));
        const row = Math.min(rows - 1, Math.max(0, r + j - 1));
        sum += wx[i]! * wy[j]! * masks[(row * cols + col) * 4 + channel]!;
      }
    return sum / 255;
  };
  const everywhere = (i: number, channel: number): number => {
    const [col, row] = [i % cols, Math.floor(i / cols)];
    const at = [0, 0.25, 0.5, 0.75, 0.999];
    return Math.min(...at.flatMap((dx) => at.map((dy) => smoothed(channel, col + dx, row + dy))));
  };
  const cells = (test: (f: number) => boolean) => source.flatMap((f, i) => (test(f) ? [i] : []));

  it('take the tint off the whole of every dangerous, unchecked or closed cell', () => {
    for (const i of cells((f) => [DANGER, UNKNOWN, CLOSED, FAR_DANGER, DEEP].includes(f)))
      expect(everywhere(i, 0)).toBeGreaterThanOrEqual(COVER);
  });
  it('hatch the whole of every cell in danger within reach', () => {
    for (const i of cells((f) => f === DANGER)) expect(everywhere(i, 2)).toBeGreaterThanOrEqual(COVER);
    for (const i of cells((f) => f === UNKNOWN)) expect(everywhere(i, 3)).toBeGreaterThanOrEqual(COVER);
  });
  it('fade the tint before water without an index without counting as such', () => {
    const plain = cells((f) => f === FAR).map((i) => masks[i * 4]! / 255);
    expect(Math.max(...plain)).toBeLessThan(COVER);
  });
  it('open the gaps in every doubtful cell', () => {
    for (const i of cells((f) => (f & 15) === 0))
      if (conf[i] === 30) expect(values[i * 4 + 1]).toBeGreaterThanOrEqual(127);
      else expect(values[i * 4 + 1]).toBeLessThanOrEqual(127);
  });
});

describe('temperature', () => {
  it('fits whole degrees around the water in view, and never fewer than four', () => {
    expect(temperatureRange(Float32Array.from([14.4, NaN, 14.6]))).toEqual([13, 17]);
    expect(temperatureRange(Float32Array.from([11.2, 18.9]))).toEqual([11, 19]);
    expect(temperatureRange(Float32Array.from([NaN]))).toBeNull();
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
