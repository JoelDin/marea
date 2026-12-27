import {
  type LatLon,
  NO_SCORE,
  type ScoreFrame,
  type UtcMs,
  addHours,
  packFlags,
  parseInstant,
} from '@marea/shared';
import { mercatorX, mercatorY } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { SpotIndex } from '../engine/spotIndex.ts';
import { niceScale } from './Legend.tsx';
import { type SpotPlace, chooseMarks, layout } from './marks.ts';
import { staffRange } from './Staff.tsx';

const t = parseInstant('2026-12-27T10:00:00Z');
const spot = (id: string, lat: number, lon: number): SpotPlace => ({
  id,
  point: { lat, lon },
  name: id,
  favourite: false,
});
const spots = [spot('a', 43.72, -7.5), spot('b', 43.71, -7.4), spot('c', 43.7, -7.3)];
const centre: LatLon = { lat: 43.71, lon: -7.4 };
const k = 14;
const x0 = Math.floor(mercatorX(-7.6) * 2 ** k);
const y0 = Math.floor(mercatorY(43.8) * 2 ** k);

function frame(at: UtcMs, values: Record<string, [score: number, flags: number]>): ScoreFrame {
  const [cols, rows] = [20, 20];
  const score = new Uint8Array(cols * rows).fill(NO_SCORE);
  const flags = new Uint8Array(cols * rows).fill(packFlags('land', 'ok', false, true));
  for (const s of spots) {
    const v = values[s.id];
    if (!v) continue;
    const i =
      (Math.floor(mercatorY(s.point.lat) * 2 ** k) - y0) * cols +
      Math.floor(mercatorX(s.point.lon) * 2 ** k) -
      x0;
    [score[i], flags[i]] = v;
  }
  const confidence = new Uint8Array(cols * rows).fill(60);
  return {
    grid: { k, x0, y0, cols, rows },
    t: at,
    epoch: 1,
    score,
    confidence,
    flags,
  } as unknown as ScoreFrame;
}
const OK = packFlags(null, 'ok', false, false);
const DANGER = packFlags(null, 'danger', false, true);
const choose = (index: SpotIndex, time: UtcMs, chosen: LatLon | null = null) =>
  chooseMarks({ spots, index, time, centre, ranking: null, chosen, lowConfidence: 45 });

describe('marks of the spots', () => {
  const index = new SpotIndex();
  index.setSpots(new Map(spots.map((s) => [s.id, s.point])));
  index.read(frame(t, { a: [80, OK], b: [79, OK], c: [90, DANGER] }));
  index.read(frame(addHours(t, 1), { a: [80, DANGER], b: [60, OK], c: [90, DANGER] }));

  it('gives the same rank to equivalent spots and none to a dangerous one', () => {
    const marks = choose(index, t);
    expect(
      marks
        .filter((m) => m.rank === 1)
        .map((m) => m.id)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(marks.filter((m) => m.best)).toHaveLength(1);
    const c = marks.find((m) => m.id === 'c')!;
    expect([c.rank, c.score, c.safety]).toEqual([null, null, 'danger']);
  });
  it('shows the worse of the two hours around the hand', () => {
    const marks = choose(index, (t + 600_000) as UtcMs);
    expect(marks.find((m) => m.id === 'a')!.safety).toBe('danger');
    expect(marks.find((m) => m.id === 'b')!.score).toBe(79);
  });
  it('puts the chosen spot first, so that nothing hides it', () => {
    expect(choose(index, t, spots[2]!.point)[0]!.id).toBe('c');
  });
  it('drops the label of the less important mark, and then the mark', () => {
    const marks = choose(index, t);
    const area = { x0: 0, y0: 0, x1: 390, y1: 500 };
    const options = { max: 7, names: false, covered: [] };
    const near = layout(marks, (p) => ({ x: 200 + (p.lon + 7.4) * 10, y: 200 }), area, options);
    expect(near).toHaveLength(1);
    const apart = layout(marks, (p) => ({ x: 200 + (p.lon + 7.4) * 1000, y: 200 }), area, options);
    expect(apart).toHaveLength(3);
    const hidden = layout(marks, () => ({ x: 200, y: 200 }), area, {
      ...options,
      covered: [{ x0: 150, y0: 150, x1: 250, y1: 250 }],
    });
    expect(hidden).toEqual([]);
  });
});
describe('scales', () => {
  it('uses a round length that fits', () => {
    expect(niceScale(56.6)).toEqual({ metres: 5000, px: 5000 / 56.6 });
    expect(niceScale(1).metres).toBe(100);
  });
  it('rounds the staff up to the whole metre above the highest tide of the week', () => {
    const series = { turns: [{ t, height: 3.31 }, { t: addHours(t, 24 * 30), height: 4.4 }] } as never; // prettier-ignore
    expect(staffRange(series, t)).toBe(4);
  });
});
