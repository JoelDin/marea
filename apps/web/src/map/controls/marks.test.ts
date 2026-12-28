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
import { kindOf } from './kinds.tsx';
import { type SpotPlace, chooseMarks, layout, tiles } from './marks.ts';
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
describe('the spot of the plate', () => {
  const index = new SpotIndex();
  index.setSpots(new Map(spots.map((s) => [s.id, s.point])));
  index.read(frame(t, { a: [80, OK], b: [40, OK], c: [90, DANGER] }));
  const mark = (id: string, start: UtcMs | null, chosen: LatLon | null = null) =>
    chooseMarks({
      spots,
      index,
      time: t,
      centre,
      ranking: null,
      chosen,
      lowConfidence: 45,
      proposal: { id, start, end: start && addHours(start, 2), hours: 'mejor hoy', score: 87 },
    });
  it('has the only pennant, and says so when it is for another hour', () => {
    const now = mark('b', t);
    expect(now.filter((m) => m.best).map((m) => [m.id, m.later])).toEqual([['b', null]]);
    expect(now[0]!.id).toBe('b');
    const later = mark('b', addHours(t, 5));
    expect(later.filter((m) => m.best).map((m) => [m.id, m.later])).toEqual([['b', 'mejor hoy']]);
    // The figure beside the date is that of the date, not that of the hour on the hand.
    expect([now[0]!.score, later[0]!.score]).toEqual([40, 87]);
  });
  it('keeps its danger at the hour on the hand', () => {
    const c = mark('c', addHours(t, 5)).find((m) => m.id === 'c')!;
    expect([c.safety, c.rank, c.score]).toEqual(['danger', null, null]);
  });
  it('is always named, on the side with room', () => {
    const area = { x0: 0, y0: 0, x1: 390, y1: 500 };
    const options = { max: 7, names: false, covered: [] };
    const at = (x: number) =>
      layout(mark('b', addHours(t, 5)).slice(0, 1), () => ({ x, y: 200 }), area, options)[0]!.label;
    expect(at(100)).toBe('right');
    expect(at(340)).toBe('left');
  });
});
describe('harbours', () => {
  const harbours = spots.map((s) => ({ ...s, kind: 'port' as const }));
  const index = new SpotIndex();
  index.setSpots(new Map(spots.map((s) => [s.id, s.point])));
  index.read(frame(t, { a: [80, OK], b: [40, packFlags(null, 'ok', false, true)], c: [90, DANGER] }));
  const marks = chooseMarks({ spots: harbours, index, time: t, centre, ranking: null, chosen: null, lowConfidence: 45 }); // prettier-ignore
  const area = { x0: 0, y0: 0, x1: 390, y1: 500 };
  const place = (max: number, harbours: number) =>
    layout(marks, (p) => ({ x: 200 + (p.lon + 7.4) * 1000, y: 200 }), area, { max, harbours, names: false, covered: [] }); // prettier-ignore
  it('stay as a reference without number nor index when they are not recommended', () => {
    const b = marks.find((m) => m.id === 'b')!;
    expect([b.quiet, b.rank, b.score, b.allowed]).toEqual([true, null, null, false]);
  });
  it('give up their number, and not their place, beyond the length of the list', () => {
    expect(place(1, 5).map((p) => [p.mark.id, p.mark.quiet])).toEqual([['a', false], ['c', true], ['b', true]]); // prettier-ignore
    expect(place(1, 0)).toHaveLength(1);
  });
  it('are told by the notes of the spot, and other kinds by the place they come from', () => {
    expect(kindOf({ access: ['unverified', 'portRules'] }, 'inlet')).toBe('port');
    expect(kindOf({ access: ['unverified'] }, 'inlet')).toBe('inlet');
    expect(kindOf({ access: ['boatOnly'] }, undefined)).toBeNull();
  });
});
describe('scales', () => {
  it('covers a box with squares that do not leave the map', () => {
    const area = { x0: 0, y0: 0, x1: 300, y1: 300 };
    const points = tiles([{ x0: -50, y0: 10, x1: 100, y1: 40 }], area, 34);
    expect(points.map((p) => p.x)).toEqual([17, 50, 83]);
    expect(points.every((p) => p.y === 25)).toBe(true);
  });
  it('uses a round length that fits', () => {
    expect(niceScale(56.6)).toEqual({ metres: 5000, px: 5000 / 56.6 });
    expect(niceScale(1).metres).toBe(100);
  });
  it('rounds the staff up to the whole metre above the highest tide of the week', () => {
    const series = { turns: [{ t, height: 3.31 }, { t: addHours(t, 24 * 30), height: 4.4 }] } as never; // prettier-ignore
    expect(staffRange(series, t)).toBe(4);
  });
});
