import { readFileSync } from 'node:fs';
import {
  type ScoreFrame, type ScoreQuery, type UtcMs, HORIZON_HOURS, addHours, floorHour, isCurrent, unpackFlags,
  zConditionsSnapshot,
} from '@marea/shared'; // prettier-ignore
import { describe, expect, it, vi } from 'vitest';
import { NOW, XOVE } from '../../../../packages/scoring/src/testWorld.ts';
import { createScoreClient } from './index.ts';
import { snapshotOf } from './snapshot.ts';
import { fakeData, fakeWorkers } from './testing.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const T0 = floorHour(NOW);
const CALM = { waves: 0.35, wind: 0.6 };
const query: ScoreQuery = { species: 'lubina', mode: 'shore', methods: [], now: NOW };
const VIEW = { west: -7.6, south: 43.62, east: -7.35, north: 43.745 };

async function setUp(fixedNow: UtcMs | null = NOW) {
  const data = await fakeData(CALM, fixedNow);
  const workers = fakeWorkers();
  return { ...data, workers, score: createScoreClient(data.client, workers.make) };
}
const watch = (
  score: ReturnType<typeof createScoreClient>,
  quality: 'draft' | 'full',
  more: Partial<Parameters<typeof score.watchGrid>[0]> = {},
) => {
  const frames: ScoreFrame[] = [];
  const errors: string[] = [];
  const stop = score.watchGrid(
    { view: VIEW, zoom: 11, quality, query, around: T0, ...more },
    (f) => frames.push(f),
    (e) => errors.push(e.code),
  );
  return { frames, errors, stop, whole: () => frames.filter((f) => !f.partial) };
};
const until = (check: () => boolean) =>
  vi.waitFor(() => { if (!check()) throw new Error('not yet'); }, { timeout: 15_000, interval: 5 }); // prettier-ignore

describe('watchGrid', () => {
  it('sends this hour and the next in detail', async () => {
    const { score } = await setUp();
    const w = watch(score, 'full', { around: addHours(T0, 5) });
    await until(() => w.whole().length >= 2);
    expect(w.whole().map((f) => f.t)).toEqual([addHours(T0, 5), addHours(T0, 6)]);
    expect(w.whole()[0]!.score.some((v) => v > 0 && v <= 100)).toBe(true);
    w.stop();
  });
  it('sends the whole week as a draft, nearest hour first', async () => {
    const { score } = await setUp();
    const w = watch(score, 'draft', { around: addHours(T0, 10) });
    await until(() => w.whole().length >= HORIZON_HOURS);
    const hours = w.whole().map((f) => (f.t - T0) / 3_600_000);
    expect(hours.slice(0, 5)).toEqual([10, 9, 11, 8, 12]);
    expect(new Set(hours).size).toBe(HORIZON_HOURS);
    w.stop();
  });
  it('never delivers a frame of a stopped or replaced job', async () => {
    const { score } = await setUp();
    const old = watch(score, 'draft');
    await until(() => old.whole().length > 2);
    old.stop();
    const count = old.frames.length;
    const next = watch(score, 'full', { query: { ...query, species: 'any' } });
    await until(() => next.whole().length >= 2);
    expect(old.frames).toHaveLength(count);
    expect(next.frames.every((f) => f.species !== null)).toBe(true);
    next.stop();
  });
  it('draws with what has come, marked partial, and again when the rest comes', async () => {
    const { score, rules } = await setUp();
    let release = () => {};
    rules.set('seafloor 0_185_690', new Promise((done) => (release = done)));
    const w = watch(score, 'full');
    await until(() => w.frames.length > 0);
    expect(w.whole()).toEqual([]);
    release();
    await until(() => w.whole().length >= 2);
    w.stop();
  });
  it('takes a tile that does not exist as an answer', async () => {
    const { score, rules } = await setUp();
    rules.set('seafloor 0_185_690', 'notFound');
    const w = watch(score, 'full');
    await until(() => w.whole().length >= 2);
    expect(w.errors).toEqual([]);
    w.stop();
  });
  it('reports an error when there is no forecast at all', async () => {
    const { score, rules } = await setUp();
    rules.set('forecast', 'offline');
    const w = watch(score, 'full');
    await until(() => w.errors.length > 0);
    expect(w.errors).toEqual(['offline']);
    expect(w.frames).toHaveLength(0);
    w.stop();
  });
  it('sends new frames by itself at the full hour, with the clock moved on', async () => {
    const late = (T0 + 3_600_000 - 300) as UtcMs;
    const { score } = await setUp(null);
    const w = watch(score, 'full', { query: { ...query, now: late }, around: addHours(T0, 2) });
    await until(() => w.whole().length >= 2);
    const first = w.whole()[0]!;
    expect(isCurrent(first, addHours(T0, 1))).toBe(false);
    await until(() => w.whole().some((f) => f.validUntil > first.validUntil));
    w.stop();
  }, 15_000);
  it('says so when the worker breaks, and starts another next time', async () => {
    const { score, workers } = await setUp();
    const w = watch(score, 'full');
    await until(() => w.whole().length >= 2);
    workers.made[0]!.onerror!({} as ErrorEvent);
    expect(w.errors).toEqual(['internal']);
    w.stop();
    const next = watch(score, 'full');
    await until(() => next.whole().length >= 2);
    expect(workers.made).toHaveLength(2);
    next.stop();
  });
});

describe('point', () => {
  it('gives the week with its tides, and equals the map', async () => {
    const { score } = await setUp();
    const r = await score.point(XOVE, query);
    if (!r.ok) throw new Error(r.error.code);
    const { value, freshness } = r.value;
    expect(value.hours).toHaveLength(HORIZON_HOURS);
    expect(value.tides?.source).toEqual({ kind: 'port', portId: 6 });
    expect(freshness.level).toBe('fresh');
    const verdict = value.hours[3]!.verdicts[0]!;
    const w = watch(score, 'full', { around: addHours(T0, 3) });
    await until(() => w.whole().length >= 2);
    const f = w.whole()[0]!;
    const n = 2 ** f.grid.k;
    const col = Math.floor(((value.point.lon + 180) / 360) * n) - f.grid.x0;
    const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (value.point.lat * Math.PI) / 360)) / (2 * Math.PI);
    const i = (Math.floor(y * n) - f.grid.y0) * f.grid.cols + col;
    expect(unpackFlags(f.flags[i]!).safety).toBe(verdict.recommendation.safety.level);
    expect(Math.abs(f.score[i]! - verdict.result.score)).toBeLessThanOrEqual(5);
    w.stop();
  });
  it('asks the network once for both workers and for a second question', async () => {
    const { score, asked } = await setUp();
    await Promise.all([score.point(XOVE, query), score.point(XOVE, { ...query, species: 'any' })]);
    const count = asked.length;
    expect(new Set(asked.filter((k) => k !== 'tides')).size).toBe(asked.filter((k) => k !== 'tides').length);
    await score.point(XOVE, query);
    expect(asked).toHaveLength(count);
  });
  it('fails with the reason, and lets go when cancelled', async () => {
    const { score, rules } = await setUp();
    const inland = await score.point({ lat: 43.4, lon: -7.6 }, query);
    expect(inland).toMatchObject({ ok: false, error: { code: 'outsideCoverage' } });
    const stop = new AbortController();
    rules.set('forecast', new Promise(() => {}));
    const cut = score.point({ lat: 42.2, lon: -9 }, query, stop.signal);
    stop.abort();
    expect((await cut).ok).toBe(false);
  });
  it('waits once, and little, for a satellite that does not come', async () => {
    const { score, rules } = await setUp();
    rules.set('satellite', new Promise(() => {}));
    const start = performance.now();
    for (let i = 0; i < 3; i++) expect((await score.point(XOVE, { ...query, now: query.now })).ok).toBe(true);
    // Three questions one after another, as on the first screen: each used to wait three seconds.
    expect(performance.now() - start).toBeLessThan(2500);
  });
  it('answers without the satellite and the warnings when they do not come, and says the latter', async () => {
    const { score, rules } = await setUp();
    for (const k of ['satellite', 'warnings']) rules.set(k, new Promise(() => {}));
    const r = await score.point(XOVE, query);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.value.hours[0]!.verdicts[0]!.recommendation.safety.warningsChecked).toBe(false);
  });
});

describe('what comes late', () => {
  it('is announced, and a new question then has it', async () => {
    const { score, rules } = await setUp();
    let arrive = () => {};
    rules.set('warnings', new Promise<void>((resolve) => (arrive = resolve)));
    const first = await score.point(XOVE, query);
    if (!first.ok || !first.value.later) throw new Error('nothing announced');
    arrive();
    await first.value.later;
    const second = await score.point(XOVE, query);
    if (!second.ok) throw new Error(second.error.code);
    expect(second.value.value.hours[0]!.verdicts[0]!.recommendation.safety.warningsChecked).toBe(true);
    expect(second.value.later).toBeUndefined();
    expect(second.value.incomplete).toBe(false);
  });
  it('is worth asking again when it failed', async () => {
    const { score, rules } = await setUp();
    rules.set('satellite', 'timeout');
    const r = await score.point(XOVE, query);
    expect(r.ok && r.value.incomplete).toBe(true);
  });
});

describe('snapshots', () => {
  it('keep the values the user saw', async () => {
    const { score } = await setUp();
    const r = await score.point(XOVE, query);
    if (!r.ok) throw new Error(r.error.code);
    const hour = r.value.value.hours[2]!;
    const s = snapshotOf(hour, r.value.value);
    expect(zConditionsSnapshot.parse(s)).toEqual(s);
    expect(s).toMatchObject({ t: hour.t, waveHeightM: hour.shown.waveHeightM, origin: 'sample' });
    expect(Object.keys(s.factors)).toHaveLength(12);
  });
  it('exist for past hours still in the forecast, and are null before that', async () => {
    const { score } = await setUp();
    const past = await score.snapshotAt(XOVE, query, (addHours(T0, -30) + 60_000) as UtcMs);
    expect(past).toMatchObject({ ok: true, value: { t: addHours(T0, -30) } });
    if (past.ok) expect(past.value!.waveHeightM).toBeGreaterThan(0);
    expect(await score.snapshotAt(XOVE, query, addHours(T0, -300))).toEqual({ ok: true, value: null });
  });
});

describe('rank', () => {
  it('orders the real spots, from a stated origin and within a distance', async () => {
    const { score } = await setUp();
    const ask = (maxDistanceKm: number | null) =>
      score.rank({
        query,
        outlookAt: XOVE,
        from: { kind: 'user', point: XOVE },
        maxDistanceKm,
        period: 'week',
      });
    const near = await ask(15);
    if (!near.ok) throw new Error(near.error.code);
    const { ranked, answer } = near.value.value;
    expect(ranked.length).toBeGreaterThan(3);
    expect(ranked.every((s) => s.distanceKm <= 15 && s.recommendation.allowed)).toBe(true);
    expect(answer?.kind).toBe('go');
    const file = JSON.parse(readFileSync('data/v1/spots.json', 'utf8')) as { spots: { mode: string }[] };
    const shoreSpots = file.spots.filter((s) => s.mode === 'shore').length;
    const all = await ask(null);
    if (!all.ok) throw new Error(all.error.code);
    const { groupSizes, excluded } = all.value.value;
    const total = [...groupSizes, ...Object.values(excluded)].reduce((a, b) => a + b, 0);
    expect(total).toBe(shoreSpots);
  }, 30_000);
  it('says there are no spots when none is near enough', async () => {
    const { score } = await setUp();
    const r = await score.rank({
      query, outlookAt: XOVE, from: { kind: 'user', point: XOVE }, maxDistanceKm: 0.001, period: 'week',
    }); // prettier-ignore
    expect(r).toMatchObject({ ok: true, value: { value: { ranked: [], answer: { kind: 'noSpots' } } } });
  });
});
