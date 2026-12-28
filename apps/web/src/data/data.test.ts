import 'fake-indexeddb/auto';
import type { FORECAST_GROUPS } from '@marea/shared';
import {
  type ErrorCode,
  type ForecastTile,
  type Meta,
  type TideSeries,
  type UtcMs,
  API,
  DAY,
  FORECAST_HOURS,
  FORECAST_VARIABLE_NAMES,
  HEADER_AGE,
  HOUR,
  MISSING,
  decodeForecastTile,
  encodeForecastTile,
  gunzipBytes,
  gzipBytes,
  parseInstant,
  utcMs,
} from '@marea/shared';
import { deleteDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type DataClient } from '../contracts.ts';
import { readCopy } from '../offline/copies.ts';
import { DB_NAME, closeDb } from '../offline/db.ts';
import { META_KEY, createDataClient } from './index.ts';
import { mergeTides, utcDay } from './tides.ts';

const NOW = parseInstant('2026-12-27T10:00Z');
const TILE = 'f_87_-15';
const XOVE = { lat: 43.73, lon: -7.48 };
const BREST = { lat: 48.33, lon: -4.62 };

type Group = (typeof FORECAST_GROUPS)[number];
function tile(
  groups: Partial<Record<Group, UtcMs | null>> = {},
  id: ForecastTile['header']['id'] = TILE,
  node = { row: 525, col: -90 },
): ForecastTile {
  const source = { lat: 43.79, lon: -7.46, km: 1, acrossLand: false };
  const group = (g: Group) => {
    const fetchedAt = groups[g] === undefined ? NOW : groups[g];
    return { fetchedAt, sources: [fetchedAt === null ? null : source] };
  };
  return {
    header: {
      kind: 'forecast',
      id,
      start: parseInstant('2026-12-24T00:00Z'),
      hours: FORECAST_HOURS,
      nodes: [node],
      groups: { ocean: group('ocean'), waves: group('waves'), weather: group('weather') },
      origin: 'live',
    },
    data: Object.fromEntries(
      FORECAST_VARIABLE_NAMES.map((v) => [
        v,
        new Int16Array(FORECAST_HOURS).fill(v === 'cape' ? MISSING : 7),
      ]),
    ) as ForecastTile['data'],
  };
}
const bytesOf = (t: ForecastTile) => gzipBytes(encodeForecastTile(t));

function tides(from: UtcMs, days: number, patch: Partial<TideSeries> = {}): TideSeries {
  const turns: TideSeries['turns'] = [];
  const step = 6.2 * HOUR;
  const base = parseInstant('2026-11-01T00:00Z');
  for (let i = Math.floor((from - base) / step) - 4; base + (i - 5) * step < from + days * DAY; i++) {
    const high = i % 2 === 0;
    turns.push({
      t: utcMs(Math.round(base + i * step)),
      kind: high ? 'high' : 'low',
      height: high ? 3.5 : 0.8,
    });
  }
  return {
    source: { kind: 'port', portId: 6 },
    datum: 'lat',
    turns,
    from,
    to: utcMs(from + days * DAY),
    fetchedAt: NOW,
    origin: 'live',
    ...patch,
  };
}
const list = (fetchedAt: UtcMs, headline?: string) => ({
  fetchedAt,
  warnings: headline
    ? [
        {
          id: headline,
          source: 'aemet',
          level: 'orange',
          type: 'coastal',
          onset: NOW,
          expires: NOW + DAY,
          headline,
          areaName: 'Costa - A Mariña',
          areaCodes: ['712701C'],
          polygon: null,
          url: 'https://www.aemet.es/',
        },
      ]
    : [],
});

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const fail = (status: number, code: ErrorCode, retryAfter?: number) =>
  new Response(JSON.stringify({ error: { code, ...(retryAfter === undefined ? {} : { retryAfter }) } }), {
    status,
  });
const down = () => Promise.reject(new TypeError('Failed to fetch'));
const never = (_: string, { signal }: { signal: AbortSignal }) =>
  new Promise<Response>((_done, reject) =>
    signal.addEventListener('abort', () => reject(new DOMException('stop', 'AbortError'))),
  );

let now: UtcMs;
let online: boolean;
let mode: Meta['mode'] | null;
/** Waits longer than this never end, so the network has all the time it needs. */
let patience: number;
const slept: number[] = [];
const server = vi.fn<(url: string, init: { signal: AbortSignal }) => Promise<Response>>();
const make = (): DataClient =>
  createDataClient({
    fetch: server,
    now: () => now,
    online: () => online,
    mode: () => mode,
    sleep: (ms) => {
      slept.push(ms);
      return ms <= patience ? Promise.resolve() : new Promise(() => undefined);
    },
  });
type Outcome<T> = { ok: true; value: T } | { ok: false; error: { code: string } };
const value = async <T>(r: Promise<Outcome<T>>): Promise<T> => {
  const x = await r;
  if (!x.ok) throw new Error(x.error.code);
  return x.value;
};
const code = async (r: Promise<Outcome<unknown>>): Promise<string | null> => {
  const x = await r;
  return x.ok ? null : x.error.code;
};
/** The client does not wait for the database, so a test that opens a second client does. */
const savedIn = (store: 'forecast' | 'tides' | 'warnings', key: string) =>
  vi.waitFor(async () => {
    const r = await readCopy(store, key);
    if (!r.ok || !r.value) throw new Error('not saved yet');
    return r.value;
  });
const { signal: open } = new AbortController();

beforeEach(async () => {
  await closeDb();
  await deleteDB(DB_NAME);
  localStorage.clear();
  server.mockReset();
  slept.length = 0;
  [now, online, mode, patience] = [NOW, true, 'live', 3000];
});

describe('forecast', () => {
  it('gives the tile and its bytes with one request for both', async () => {
    const bytes = await bytesOf(tile());
    server.mockImplementation(() => Promise.resolve(new Response(bytes, { headers: { [HEADER_AGE]: '0' } })));
    const data = make();
    const [a, b] = await Promise.all([value(data.forecast(TILE)), value(data.forecastBytes(TILE))]);
    expect(a.value.header.id).toBe(TILE);
    expect(a.freshness).toMatchObject({ level: 'fresh', ageMs: 0, via: 'network' });
    expect(decodeForecastTile(await gunzipBytes(new Uint8Array(b.value))).header.nodes).toHaveLength(1);
    expect(server.mock.calls.map((c) => c[0])).toEqual([API.forecast(TILE)]);
    // Workers take the buffer away: the next one must be whole.
    structuredClone(b.value, { transfer: [b.value] });
    expect((await value(data.forecastBytes(TILE))).value.byteLength).toBe(bytes.length);
    expect(server).toHaveBeenCalledTimes(1);
  });

  it('is as old as its worst group', async () => {
    const bytes = await bytesOf(tile({ ocean: utcMs(NOW - 2 * HOUR), weather: utcMs(NOW - 5 * HOUR) }));
    server.mockResolvedValue(new Response(bytes));
    const { freshness } = await value(make().forecast(TILE));
    expect(freshness).toMatchObject({ level: 'stale', ageMs: 5 * HOUR, fetchedAt: NOW - 5 * HOUR });
  });

  it('believes the server and not a clock that runs behind', async () => {
    now = utcMs(NOW - 3 * DAY);
    const bytes = await bytesOf(tile());
    server.mockResolvedValue(new Response(bytes, { headers: { [HEADER_AGE]: String(40 * 3600) } }));
    const { freshness } = await value(make().forecast(TILE));
    expect(freshness).toMatchObject({ level: 'expired', ageMs: 40 * HOUR });
    // The saved copy keeps that age.
    expect((await savedIn('forecast', `2:${TILE}`)).fetchedAt).toBe(now - 40 * HOUR);
  });

  it('without a signal uses the saved copy, whatever its age, and says how old it is', async () => {
    server.mockResolvedValue(new Response(await bytesOf(tile())));
    await value(make().forecast(TILE));
    await savedIn('forecast', `2:${TILE}`);
    online = false;
    now = utcMs(NOW + 40 * HOUR);
    const later = await value(make().forecast(TILE));
    expect(later.freshness).toMatchObject({ level: 'expired', via: 'device', ageMs: 40 * HOUR });
    expect(server).toHaveBeenCalledTimes(1);
    expect(await code(make().forecast('f_88_-15'))).toBe('offline');
  });

  it('with a usable copy waits four seconds for the network, no more', async () => {
    server.mockResolvedValueOnce(new Response(await bytesOf(tile())));
    await value(make().forecast(TILE));
    await savedIn('forecast', `2:${TILE}`);
    now = utcMs(NOW + 10 * HOUR);
    patience = 4000;
    server.mockImplementation(never);
    expect((await value(make().forecast(TILE))).freshness).toMatchObject({ level: 'stale', via: 'device' });
    expect(slept).toContain(4000);
  });

  it('with a usable copy leaves the server alone for a moment after asking it', async () => {
    server.mockResolvedValue(new Response(await bytesOf(tile({ weather: utcMs(NOW - 5 * HOUR) }))));
    const data = make();
    await value(data.forecast(TILE));
    expect((await value(data.forecast(TILE))).freshness.level).toBe('stale');
    expect(server).toHaveBeenCalledTimes(1);
  });

  it('replaces an old copy when the network answers', async () => {
    server.mockResolvedValueOnce(new Response(await bytesOf(tile())));
    await value(make().forecast(TILE));
    await savedIn('forecast', `2:${TILE}`);
    now = utcMs(NOW + 10 * HOUR);
    server.mockResolvedValueOnce(new Response(await bytesOf(tile({ ocean: now, waves: now, weather: now }))));
    expect((await value(make().forecast(TILE))).freshness).toMatchObject({ level: 'fresh', via: 'network' });
  });

  it('keeps a complete copy instead of a newer one with a group missing, until it expires', async () => {
    server.mockResolvedValueOnce(new Response(await bytesOf(tile())));
    await value(make().forecast(TILE));
    await savedIn('forecast', `2:${TILE}`);
    now = utcMs(NOW + 10 * HOUR);
    server.mockResolvedValueOnce(
      new Response(await bytesOf(tile({ ocean: null, waves: now, weather: now }))),
    );
    expect((await value(make().forecast(TILE))).value.header.groups.ocean.fetchedAt).toBe(NOW);
    now = utcMs(NOW + 4 * DAY);
    server.mockResolvedValueOnce(
      new Response(await bytesOf(tile({ ocean: null, waves: now, weather: now }))),
    );
    expect((await value(make().forecast(TILE))).value.header.groups.ocean.fetchedAt).toBeNull();
  });

  it.each<[string, () => Promise<Response>]>([
    ['a web page with a 200', () => Promise.resolve(new Response('<html>Request Rejected</html>'))],
    ['cut bytes', async () => new Response((await bytesOf(tile())).slice(0, 200))],
    ['another tile', async () => new Response(await bytesOf(tile({}, 'f_88_-15')))],
    [
      'a tile without any group',
      async () => new Response(await bytesOf(tile({ ocean: null, waves: null, weather: null }))),
    ],
  ])('rejects %s and saves nothing', async (_, answer) => {
    server.mockImplementation(answer);
    expect(await code(make().forecast(TILE))).toBe('upstreamInvalid');
    expect(await readCopy('forecast', `2:${TILE}`)).toEqual({ ok: true, value: null });
  });

  it('never mixes samples with real data', async () => {
    const sample = tile();
    mode = 'mock';
    server.mockResolvedValueOnce(
      new Response(await bytesOf({ ...sample, header: { ...sample.header, origin: 'sample' } })),
    );
    await value(make().forecast(TILE));
    await savedIn('forecast', `sample:2:${TILE}`);
    mode = 'live';
    online = false;
    expect(await code(make().forecast(TILE))).toBe('offline');
  });
});

describe('failures', () => {
  it('tries three times with growing waits, then says what happened', async () => {
    server.mockImplementation(down);
    expect(await code(make().geocode('xove', XOVE, open))).toBe('serverUnreachable');
    expect(server).toHaveBeenCalledTimes(3);
    expect(slept).toEqual([1000, 3000]);
  });
  it.each<[number, ErrorCode, number?]>([
    [400, 'badRequest'],
    [404, 'notFound'],
    [502, 'upstreamInvalid'],
    [503, 'budgetExhausted', 3600],
    [429, 'rateLimited', 40],
    [503, 'upstreamDown', 60],
  ])('does not insist after %s %s', async (status, expected, retryAfter) => {
    server.mockResolvedValue(fail(status, expected, retryAfter));
    expect(await code(make().satellite(TILE))).toBe(expected);
    expect(server).toHaveBeenCalledTimes(1);
  });
  it('waits what the server asks when it is short', async () => {
    server.mockResolvedValueOnce(fail(504, 'timeout', 5));
    server.mockResolvedValueOnce(json({ results: [] }));
    patience = 5000;
    expect(await value(make().geocode('xove', XOVE, open))).toEqual({ results: [] });
    expect(slept).toEqual([5000]);
  });
  it('gives up on a server that never answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      server.mockImplementation(never);
      const r = code(make().geocode('xove', XOVE, open));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await r).toBe('timeout');
      expect(server).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it('stops the request when the last caller leaves, not before', async () => {
    server.mockImplementation(never);
    const data = make();
    const [a, b] = [new AbortController(), new AbortController()];
    const first = data.groundBytes('coast', '0_187_693', a.signal);
    const second = data.groundBytes('coast', '0_187_693', b.signal);
    await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(1));
    const { signal } = server.mock.calls[0]![1];
    a.abort();
    expect((await first).ok).toBe(false);
    expect(signal.aborted).toBe(false);
    b.abort();
    expect((await second).ok).toBe(false);
    expect(signal.aborted).toBe(true);
    // Whoever comes next starts again.
    server.mockResolvedValue(new Response(await gzipBytes(new Uint8Array(4))));
    expect((await data.groundBytes('coast', '0_187_693')).ok).toBe(true);
  });
});

describe('tides', () => {
  it('asks the nearest port for two pages and joins them', async () => {
    server.mockImplementation((url) => {
      const from = parseInstant(`${new URL(url, 'http://x').searchParams.get('from')}T00:00Z`);
      return Promise.resolve(json(tides(from, 31)));
    });
    const { value: s, freshness } = await value(make().tides(XOVE));
    const asked = server.mock.calls.map((c) => c[0]);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toMatch(/^\/api\/v1\/tides\/port\/\d+\?from=2026-12-24&days=31$/);
    expect(asked[1]).toBe(asked[0]!.replace('2026-12-24', '2027-01-24'));
    expect(s.to - s.from).toBe(62 * DAY);
    expect(freshness.level).toBe('fresh');
    expect(s.turns.every((x, i) => i === 0 || x.kind !== s.turns[i - 1]!.kind)).toBe(true);
  });
  it('is content with the first page, and never joins across a hole', async () => {
    server.mockResolvedValueOnce(json(tides(parseInstant('2026-12-24T00:00Z'), 31)));
    server.mockResolvedValue(fail(502, 'upstreamInvalid'));
    expect((await value(make().tides(XOVE))).value.to).toBe(parseInstant('2027-01-24T00:00Z'));
    const a = tides(NOW, 10);
    expect(mergeTides(a, tides(utcMs(NOW + 12 * DAY), 10))).toBe(a);
    expect(mergeTides(a, { ...tides(a.to, 10), source: { kind: 'port', portId: 3 } })).toBe(a);
  });
  it('treats a table that does not reach today as expired, however new', async () => {
    server.mockResolvedValue(json(tides(parseInstant('2026-12-24T00:00Z'), 5)));
    const data = make();
    await value(data.tides(XOVE));
    online = false;
    now = utcMs(NOW + 6 * DAY);
    expect((await value(data.tides(XOVE))).freshness.level).toBe('expired');
  });
  it('outside Galicia uses the model at the sea node of the forecast, also later without a signal', async () => {
    const id = 'f_96_-10';
    const bytes = await bytesOf(tile({}, id, { row: 579, col: -56 }));
    const model = tides(parseInstant('2026-11-28T00:00Z'), 38, {
      source: { kind: 'model', lat: 48.29, lon: -4.62, shiftMinutes: 29, shiftSource: 'calibrated' },
      datum: 'msl',
    });
    server.mockImplementation((url) =>
      Promise.resolve(url === API.forecast(id) ? new Response(bytes) : json(model)),
    );
    const r = await value(make().tides(BREST));
    expect(server.mock.calls.map((c) => c[0])).toEqual([API.forecast(id), API.tideModel(579, -56)]);
    expect(r.value.source.kind).toBe('model');
    await savedIn('tides', `model:${id}`);
    online = false;
    now = utcMs(NOW + DAY);
    // As old as a forecast, not as a table.
    expect((await value(make().tides(BREST))).freshness.level).toBe('stale');
    expect(await code(make().tides({ lat: 10, lon: 10 }))).toBe('outsideCoverage');
  });
  it('writes days in UTC whatever the zone of the device', () => {
    expect(utcDay(parseInstant('2026-12-27T00:30Z'))).toBe('2026-12-27');
    expect(utcDay(parseInstant('2027-01-01T23:59Z'), -3)).toBe('2026-12-29');
  });
});

describe('warnings', () => {
  const available = (at: UtcMs, headline?: string) =>
    json({ status: 'available', source: 'aemet', origin: 'live', ...list(at, headline) });
  const refusal = (at: UtcMs, headline: string) =>
    json({
      status: 'unavailable',
      reason: 'upstream',
      officialUrl: 'https://www.aemet.es/',
      lastKnown: list(at, headline),
    });

  it('a failure is "unavailable", never "no warnings"', async () => {
    server.mockImplementation(down);
    expect((await value(make().warnings())).value).toMatchObject({
      status: 'unavailable',
      reason: 'upstream',
      lastKnown: null,
    });
  });
  it('keeps the known ones when the service fails, and after two hours stops saying "none"', async () => {
    server.mockResolvedValueOnce(available(NOW, 'Mar combinado 7 m'));
    await value(make().warnings());
    await savedIn('warnings', 'galicia');
    server.mockImplementation(down);
    now = utcMs(NOW + HOUR);
    const soon = await value(make().warnings());
    expect(soon.value.status).toBe('available');
    expect(soon.freshness.level).toBe('stale');
    now = utcMs(NOW + 3 * HOUR);
    expect((await value(make().warnings())).value).toMatchObject({
      status: 'unavailable',
      lastKnown: { fetchedAt: NOW, warnings: [{ headline: 'Mar combinado 7 m' }] },
    });
  });
  it('an empty list that is too old says nothing about today', async () => {
    server.mockResolvedValueOnce(available(NOW));
    const data = make();
    await value(data.warnings());
    online = false;
    now = utcMs(NOW + 3 * HOUR);
    expect((await value(data.warnings())).value.status).toBe('unavailable');
  });
  it('takes the last list the server knew, unless its own is newer', async () => {
    const data = make();
    const five = { status: 'unavailable', lastKnown: { warnings: [{ headline: 'five' }] } };
    server.mockResolvedValueOnce(refusal(utcMs(NOW - 5 * HOUR), 'five'));
    expect((await value(data.warnings())).value).toMatchObject(five);
    server.mockResolvedValueOnce(refusal(utcMs(NOW - 9 * HOUR), 'nine'));
    expect((await value(data.warnings())).value).toMatchObject(five);
    expect(server).toHaveBeenCalledTimes(2);
  });
});

describe('the rest', () => {
  const meta: Meta = {
    version: '0.1.0',
    mode: 'demo',
    now: NOW,
    fixedNow: NOW,
    basemapTiles: '/basemap/tiles.json',
    budgetExhausted: true,
  };

  it('remembers the clock and the mode of the server for a start without it', async () => {
    server.mockResolvedValueOnce(json(meta));
    expect((await value(make().meta())).budgetExhausted).toBe(true);
    server.mockImplementation(down);
    expect(await value(make().meta())).toEqual({ ...meta, budgetExhausted: false });
    localStorage.setItem(META_KEY, '{"mode":"other"}');
    expect(await code(make().meta())).toBe('serverUnreachable');
  });
  it('ground: 204 and 404 mean that there is nothing, and a page is not a tile', async () => {
    const data = make();
    server.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await code(data.groundBytes('seafloor', '0_187_693'))).toBe('notFound');
    server.mockResolvedValueOnce(fail(404, 'notFound'));
    expect(await code(data.groundBytes('seafloor', '0_187_693'))).toBe('notFound');
    server.mockResolvedValueOnce(new Response('<!doctype html>'));
    expect(await code(data.groundBytes('seafloor', '0_187_693'))).toBe('upstreamInvalid');
  });
  it('a missing spots file is an error, not an empty list, and is asked for again', async () => {
    server.mockImplementation(() => Promise.resolve(fail(404, 'notFound')));
    const data = make();
    expect(await code(data.spots())).toBe('notFound');
    expect(await code(data.spots())).toBe('notFound');
    expect(server).toHaveBeenCalledTimes(6);
  });
  it('search: short texts cost nothing and equal ones are asked once', async () => {
    const data = make();
    expect(await value(data.geocode(' x ', XOVE, open))).toEqual({ results: [] });
    expect(server).not.toHaveBeenCalled();
    server.mockImplementation(() => Promise.resolve(json({ results: [] })));
    await data.geocode('praia   de\testeiro ', XOVE, open);
    await data.geocode('praia de esteiro', XOVE, open);
    expect(server.mock.calls.map((c) => c[0])).toEqual([API.geocode('praia de esteiro', XOVE.lat, XOVE.lon)]);
  });
});
