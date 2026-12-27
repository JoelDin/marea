import {
  type GridQuality, type RankCandidate, type ScoreFrame, type ScoreQuery, type WorkerRequest, type WorkerResponse,
  FORECAST_VARIABLE_NAMES, HORIZON_HOURS, NO_SCORE, addHours, distanceKm, encodeCoastTile, encodeForecastTile,
  encodeSeafloorTile, floorHour, gzipBytes, isCurrent, scoreGridFor, unpackFlags,
} from '@marea/shared'; // prettier-ignore
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createEngine } from './engine.ts';
import { NOW, XOVE, forecastTile, satelliteTile, tideSeries, world } from './testWorld.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const nextTurn = () => new Promise<void>((done) => setImmediate(done));
const T0 = floorHour(NOW);
const query: ScoreQuery = { species: 'any', mode: 'shore', methods: [], now: NOW };
const VIEW = { west: -7.6, south: 43.62, east: -7.35, north: 43.745 };
const grid = (quality: GridQuality = 'draft', zoom = 11) => scoreGridFor(VIEW, zoom, quality);
const week = Array.from({ length: HORIZON_HOURS }, (_, i) => addHours(T0, i));

let messages: WorkerRequest[] = [];
beforeAll(async () => {
  const calm = { waves: 0.35, wind: 0.5 };
  const data = await world(calm);
  messages = [];
  for (const [y, x] of [[86, -16], [86, -15], [87, -16], [87, -15]] as const) {
    const tile = forecastTile(y, x, calm);
    const bytes = (await gzipBytes(encodeForecastTile(tile))).buffer;
    messages.push({ type: 'data', data: { kind: 'forecast', id: tile.header.id, bytes } });
    messages.push({ type: 'data', data: { kind: 'satellite', tile: satelliteTile(y, x) } });
  }
  for (const id of ['0_185_689', '0_185_690'] as const) {
    const [s, c] = [data.seafloor.get(id), data.coast.get(id)];
    if (!s || !c || s === 'absent' || c === 'absent') throw new Error(`missing ground tile ${id}`);
    messages.push({ type: 'data', data: { kind: 'seafloor', id, bytes: (await gzipBytes(encodeSeafloorTile(s))).buffer } }); // prettier-ignore
    messages.push({ type: 'data', data: { kind: 'coast', id, bytes: (await gzipBytes(encodeCoastTile(c))).buffer } });
  }
  for (const id of [3, 5, 6]) messages.push({ type: 'data', data: { kind: 'tides', series: tideSeries(id) } });
}, 60_000); // prettier-ignore

function start(skip: (m: WorkerRequest) => boolean = () => false) {
  const got: WorkerResponse[] = [];
  const moved: ArrayBuffer[][] = [];
  const engine = createEngine((r, transfer) => {
    got.push(r);
    moved.push(transfer);
  }, nextTurn);
  for (const m of messages) if (!skip(m)) engine.handle(m);
  const frames = () => got.flatMap((r) => (r.type === 'frame' ? [r.frame] : []));
  return { engine, got, moved, frames };
}
const good = (f: ScoreFrame) =>
  f.flags.filter((x, i) => !unpackFlags(x).notRecommended && f.score[i] !== NO_SCORE).length;

describe('engine', () => {
  it('sends one frame per hour, in the order asked, with buffers to transfer', async () => {
    const { engine, frames, moved } = start();
    const hours = [5, 6, 4].map((h) => addHours(T0, h));
    engine.handle({ type: 'grid', epoch: 1, query, grid: grid(), spots: [], hours });
    await engine.idle();
    expect(frames().map((f) => f.t)).toEqual(hours);
    const [f] = frames();
    expect(f!.score).toHaveLength(grid().cols * grid().rows);
    expect(f!.partial).toBe(false);
    expect(good(f!)).toBeGreaterThan(20);
    expect(isCurrent(f!, NOW)).toBe(true);
    expect(isCurrent(f!, addHours(T0, 1))).toBe(false);
    expect(moved[0]).toHaveLength(4);
  });

  it('drops an older job within one hour of work, and answers taps meanwhile', async () => {
    const { engine, frames, got } = start();
    engine.handle({ type: 'grid', epoch: 1, query, grid: grid(), spots: [], hours: week });
    while (frames().length < 3) await nextTurn();
    engine.handle({ type: 'point', id: 7, query, point: XOVE, hours: week.slice(0, 3) });
    engine.handle({ type: 'grid', epoch: 2, query, grid: grid(), spots: [], hours: week.slice(0, 2) });
    const sent = frames().length;
    await engine.idle();
    const old = frames().slice(sent).filter((f) => f.epoch === 1); // prettier-ignore
    expect(old.length).toBeLessThanOrEqual(1);
    expect(frames().filter((f) => f.epoch === 2)).toHaveLength(2);
    expect(got.some((r) => r.type === 'point' && r.id === 7)).toBe(true);
  });

  it('marks a frame partial until the tile comes, and a tile known not to exist is not waited for', async () => {
    const isEast = (m: WorkerRequest) => m.type === 'data' && 'id' in m.data && m.data.id === '0_185_690';
    const { engine, frames } = start(isEast);
    const ask = async (epoch: number) => {
      engine.handle({ type: 'grid', epoch, query, grid: grid(), spots: [], hours: [T0] });
      await engine.idle();
      return frames().at(-1)!;
    };
    expect((await ask(1)).partial).toBe(true);
    for (const m of messages.filter(isEast)) engine.handle(m);
    const whole = await ask(2);
    expect(whole.partial).toBe(false);
    for (const kind of ['seafloor', 'coast'] as const) {
      engine.handle({ type: 'data', data: { kind, id: '0_185_690', bytes: new ArrayBuffer(0) } });
    }
    const absent = await ask(3);
    expect(absent.partial).toBe(false);
    expect(good(absent)).toBeLessThan(good(whole));
  });

  it('reports bad bytes and goes on', async () => {
    const { engine, got, frames } = start();
    engine.handle({ type: 'data', data: { kind: 'forecast', id: 'f_80_-15', bytes: new Uint8Array([1, 2, 3]).buffer } }); // prettier-ignore
    engine.handle({ type: 'grid', epoch: 1, query, grid: grid(), spots: [], hours: [T0] });
    await engine.idle();
    expect(got).toContainEqual({ type: 'dataRejected', kind: 'forecast', id: 'f_80_-15' });
    expect(frames()).toHaveLength(1);
  });

  it('uses returned buffers again', async () => {
    const { engine, frames } = start();
    engine.handle({ type: 'grid', epoch: 1, query, grid: grid(), spots: [], hours: [T0] });
    await engine.idle();
    const { score, confidence, flags, species } = frames()[0]!;
    const buffers = [score, confidence, flags, species!].map((a) => a.buffer);
    engine.handle({ type: 'recycle', buffers });
    engine.handle({ type: 'grid', epoch: 2, query, grid: grid(), spots: [], hours: [T0] });
    await engine.idle();
    expect(buffers).toContain(frames()[1]!.score.buffer);
  });

  it('answers a point with all that the sheet shows', async () => {
    const { engine, got } = start();
    engine.handle({ type: 'point', id: 1, query, point: XOVE, hours: week });
    await engine.idle();
    const r = got.find((x) => x.type === 'point');
    if (r?.type !== 'point') throw new Error('no answer');
    const { answer } = r;
    expect(answer.hours).toHaveLength(HORIZON_HOURS);
    expect(answer.origin).toBe('sample');
    expect(answer.provenance.waves!.distanceKm).toBeLessThan(30);
    const { shown, input, verdicts } = answer.hours[3]!;
    for (const [k, v] of Object.entries(shown)) expect(v, k).not.toBeNull();
    expect(input.tide!.phase).toBeDefined();
    expect(verdicts.length).toBeGreaterThan(5);
    expect(answer.outlook.hours.ok + answer.outlook.hours.caution).toBeGreaterThan(50);
    expect(FORECAST_VARIABLE_NAMES).toHaveLength(20);
  });

  it('fails a tap with no water near, and forgets a cancelled one', async () => {
    const { engine, got } = start();
    engine.handle({ type: 'point', id: 1, query, point: { lat: 43.52, lon: -7.6 }, hours: [T0] });
    engine.handle({ type: 'point', id: 2, query, point: XOVE, hours: week });
    engine.handle({ type: 'cancel', id: 2 });
    await engine.idle();
    expect(got).toContainEqual(expect.objectContaining({ type: 'failed', id: 1, error: expect.objectContaining({ code: 'outsideCoverage' }) as unknown })); // prettier-ignore
    expect(got.some((r) => r.type === 'point' || (r.type === 'failed' && r.id === 2))).toBe(false);
  });

  it('ranks spots with full results, in groups, at least 1 km apart', async () => {
    const { engine, got } = start();
    const spots: RankCandidate[] = [];
    // Capes and beaches from the ground tiles themselves: the cells of a first point answer.
    for (let i = 0; i < 40; i++) {
      const point = { lat: 43.705 + (i % 8) * 0.004, lon: -7.55 + Math.floor(i / 8) * 0.03 };
      engine.handle({ type: 'point', id: 100 + i, query, point, hours: [T0] });
    }
    await engine.idle();
    for (const r of got) {
      if (r.type !== 'point' || r.answer.ground.shoreDistanceM > 300) continue;
      const { point, ground } = r.answer;
      spots.push({
        spot: {
          id: `s-${r.id}`, mode: 'shore', ...point, label: { kind: 'place', placeId: 'p', name: 'Praia' }, near: null,
          tidePortId: 6, access: ['unverified'],
        },
        ground,
        distanceKm: distanceKm(XOVE, point),
      }); // prettier-ignore
    }
    expect(spots.length).toBeGreaterThan(8);
    for (const [id, period] of [
      [1, 'now'],
      [2, 'week'],
    ] as const) {
      engine.handle({ type: 'rank', id, query, spots, period, outlookAt: XOVE });
      await engine.idle();
      const r = got.find((x) => x.type === 'rank' && x.id === id);
      if (r?.type !== 'rank') throw new Error('no ranking');
      const { ranked, groupSizes, excluded, answer } = r.ranking;
      expect(ranked.length).toBeGreaterThan(2);
      const out = Object.values(excluded).reduce((a, b) => a + b, 0);
      expect(groupSizes.reduce((a, b) => a + b, 0) + out).toBe(spots.length);
      ranked.forEach((s, i) => {
        expect(s.recommendation.allowed).toBe(true);
        expect(s.result.factors).toHaveLength(12);
        for (const o of ranked.slice(0, i)) {
          if (o.result.species === s.result.species)
            expect(distanceKm(o.spot, s.spot)).toBeGreaterThanOrEqual(1);
        }
      });
      expect(answer?.kind ?? null).toBe(period === 'now' ? null : 'go');
    }
  });
});
