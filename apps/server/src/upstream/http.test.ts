import { DAY, MINUTE, SECOND, nodeAt } from '@marea/shared';
import { describe, expect, it, vi } from 'vitest';
import { CacheStore } from '../cache/store.ts';
import { NOW, clock, fixture, json, tempDir, upstreamWith } from '../testing.ts';
import { type FetchLike, SOURCES } from './http.ts';
import { Ledger } from './ledger.ts';
import { OpenMeteo, OpenMeteoGate, callCost } from './openMeteo.ts';

const ask = { source: 'photon', path: '/api/' } as const;

describe('requests to providers', () => {
  it('go to a fixed address, without following others and without saying who asks', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(json({})));
    const { upstream } = await upstreamWith(fetch);
    await upstream.request({ ...ask, query: new URLSearchParams({ q: 'x&host=evil' }) });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://photon.komoot.io/api/?q=x%26host%3Devil');
    expect(init.redirect).toBe('error');
    expect(init.headers).toEqual({ 'user-agent': 'coastal-forecast-server/1.0', accept: '*/*' });
    await expect(upstream.request({ ...ask, path: '@evil.example/' })).rejects.toMatchObject({
      code: 'internal',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('tries again after 1 and 4 seconds, then fails', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.reject(new TypeError('no network')));
    const { upstream, time } = await upstreamWith(fetch);
    await expect(upstream.request(ask)).rejects.toMatchObject({ code: 'upstreamDown' });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(time.slept).toEqual([1 * SECOND, 4 * SECOND]);
  });
  it('does not repeat a request that the provider calls wrong', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(new Response('no', { status: 400 })));
    const { upstream } = await upstreamWith(fetch);
    await expect(upstream.request(ask)).rejects.toMatchObject({ code: 'upstreamInvalid' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('stops asking after five failures: 60 s, then twice as long', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(new Response('', { status: 503 })));
    const { upstream, time } = await upstreamWith(fetch);
    await expect(upstream.request(ask)).rejects.toThrow();
    await expect(upstream.request(ask)).rejects.toMatchObject({ retryAfter: 60 });
    expect(fetch).toHaveBeenCalledTimes(5);
    await expect(upstream.request(ask)).rejects.toMatchObject({ code: 'upstreamDown' });
    expect(fetch).toHaveBeenCalledTimes(5);
    time.advance(MINUTE);
    // One test request, not three.
    await expect(upstream.request(ask)).rejects.toMatchObject({ retryAfter: 120 });
    expect(fetch).toHaveBeenCalledTimes(6);
    time.advance(2 * MINUTE);
    fetch.mockImplementation(() => Promise.resolve(json({ fine: true })));
    expect((await upstream.request(ask)).json()).toEqual({ fine: true });
  });
  it('one host resting does not stop the others', async () => {
    const fetch = vi.fn<FetchLike>((url) =>
      Promise.resolve(url.includes('photon') ? new Response('', { status: 500 }) : json(1)),
    );
    const { upstream } = await upstreamWith(fetch);
    for (let i = 0; i < 3; i++) await expect(upstream.request(ask)).rejects.toThrow();
    expect((await upstream.request({ source: 'openMeteoGeocoding', path: '/' })).json()).toBe(1);
  });
  it('obeys Retry-After', async () => {
    const fetch = vi.fn<FetchLike>(() =>
      Promise.resolve(new Response('', { status: 429, headers: { 'retry-after': '600' } })),
    );
    const { upstream, time } = await upstreamWith(fetch);
    await expect(upstream.request(ask)).rejects.toMatchObject({ retryAfter: 600 });
    time.advance(599 * SECOND);
    await expect(upstream.request(ask)).rejects.toThrow('resting');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('gives up on a silent provider, after two tries', async () => {
    const fetch = vi.fn<FetchLike>(
      (_, init) =>
        new Promise((_done, reject) =>
          init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error)),
        ),
    );
    const { upstream } = await upstreamWith(fetch, clock(), 20);
    await expect(upstream.request(ask)).rejects.toMatchObject({ code: 'timeout' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('stops reading an answer that is too large', async () => {
    const chunk = new Uint8Array(256 * 1024);
    const endless = () => new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(chunk) });
    const { upstream } = await upstreamWith(() => Promise.resolve(new Response(endless())));
    await expect(upstream.request(ask)).rejects.toThrow('over');
  });
  it('a page with a 200 is not JSON', async () => {
    const page = fixture('basemap/error-aemet-request-rejected-200.html');
    for (const type of ['text/html', 'application/json']) {
      const { upstream } = await upstreamWith(() =>
        Promise.resolve(new Response(page, { headers: { 'content-type': type } })),
      );
      const answer = await upstream.request(ask);
      expect(() => answer.json()).toThrow();
    }
  });
  it('has a daily ceiling per provider', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(json(1)));
    const { upstream, time } = await upstreamWith(fetch);
    const source = 'gebco' as const;
    for (let i = 0; i < SOURCES.gebco.perDay; i++) await upstream.request({ source, path: '/' });
    await expect(upstream.request({ source, path: '/' })).rejects.toMatchObject({ code: 'budgetExhausted' });
    time.advance(DAY);
    await upstream.request({ source, path: '/' });
    expect(fetch).toHaveBeenCalledTimes(SOURCES.gebco.perDay + 1);
  });
});

describe('call ledger', () => {
  const day = (n: number) => () => (NOW + n * DAY) as typeof NOW;
  it('is not reset by a restart, only by a new day', async () => {
    const dir = await tempDir();
    const ledger = await Ledger.open(new CacheStore({ dir }), day(0));
    expect(ledger.spend([{ name: 'openMeteo', cost: 40, limit: 100 }])).toBe(true);
    await ledger.settled();
    const again = await Ledger.open(new CacheStore({ dir }), day(0));
    expect(again.used('openMeteo')).toBe(40);
    expect(again.spend([{ name: 'openMeteo', cost: 61, limit: 100 }])).toBe(false);
    expect(again.used('openMeteo')).toBe(40);
    expect((await Ledger.open(new CacheStore({ dir }), day(1))).used('openMeteo')).toBe(0);
  });
  it('places elsewhere cannot use up what Galicia needs in a day', async () => {
    const time = clock();
    const ledger = await Ledger.open(new CacheStore({ dir: null }), time.now);
    const gate = new OpenMeteoGate({ ledger, dailyBudget: 5000, now: time.now, sleep: time.sleep });
    let elsewhere = 0;
    const spend = () => {
      gate.charge(10, true);
      elsewhere += 10;
    };
    expect(() => {
      for (;;) spend();
    }).toThrow('budget');
    expect(gate.exhausted).toBe(false);
    // 311 nodes: ocean twice, waves three times and weather six times a day, and the tide shift.
    const galicia = 311 * (2 + 3 + 6) + callCost(2, 1, 40);
    expect(elsewhere + galicia).toBeLessThanOrEqual(5000);
    gate.charge(galicia, false);
    expect(() => gate.charge(200, false)).toThrow();
    expect(gate.exhausted).toBe(true);
  });
  it('spreads calls so that no minute has more than 300', async () => {
    const time = clock();
    const ledger = await Ledger.open(new CacheStore({ dir: null }), time.now);
    // Those that may start now do so before the clock moves.
    const sleep = async (ms: number) => {
      await new Promise((done) => setTimeout(done, 0));
      await time.sleep(ms);
    };
    const gate = new OpenMeteoGate({ ledger, dailyBudget: 5000, now: time.now, sleep });
    const started: number[] = [];
    await Promise.all(
      Array.from({ length: 12 }, () => gate.turn(50, 'visible').then(() => started.push(time.now() - NOW))),
    );
    expect(started.filter((t) => t < MINUTE)).toHaveLength(6);
    expect(started.at(-1)).toBeGreaterThanOrEqual(MINUTE);
  });
});

describe('marine requests', () => {
  it('name the model of currents, whose cell is not that of the waves', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(json({})));
    const { upstream, ledger, time } = await upstreamWith(fetch);
    const gate = new OpenMeteoGate({ ledger, dailyBudget: 100, now: time.now, sleep: time.sleep });
    const marine = new OpenMeteo(upstream, gate);
    const context = { elsewhere: false, priority: 'visible' } as const;
    const point = { lat: 43.7, lon: -7.4 };
    const modelOf = async (work: Promise<unknown>) => {
      await work.catch(() => undefined);
      return new URL(String(fetch.mock.lastCall![0])).searchParams.get('models');
    };
    expect(await modelOf(marine.nodes('ocean', [nodeAt(point)], context))).toBe('meteofrance_currents');
    expect(await modelOf(marine.seaLevel([point], context))).toBe('meteofrance_currents');
    expect(await modelOf(marine.nodes('waves', [nodeAt(point)], context))).toBeNull();
  });
  it('ask for the weather at sea level, not on the hill where the node centre may be', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(json({})));
    const { upstream, ledger, time } = await upstreamWith(fetch);
    const gate = new OpenMeteoGate({ ledger, dailyBudget: 100, now: time.now, sleep: time.sleep });
    const nodes = [nodeAt({ lat: 42.29, lon: -8.62 }), nodeAt({ lat: 43.7, lon: -7.4 })];
    const client = new OpenMeteo(upstream, gate);
    await client.nodes('weather', nodes, { elsewhere: false, priority: 'visible' }).catch(() => undefined);
    expect(new URL(String(fetch.mock.lastCall![0])).searchParams.get('elevation')).toBe('0,0');
  });
  it('let Galicia through while the rest of Europe fills its own half', async () => {
    const { ledger, time } = await upstreamWith(vi.fn<FetchLike>());
    let wake = (): void => undefined;
    // The clock stands still until the test moves it.
    const sleep = (ms: number) => new Promise<void>((done) => (wake = () => void time.sleep(ms).then(done)));
    const gate = new OpenMeteoGate({ ledger, dailyBudget: 5000, now: time.now, sleep });
    const from = time.now();
    const at: Record<string, number> = {};
    const far = Array.from({ length: 6 }, (_, i) =>
      gate.turn(50, 'visible', true).then(() => (at[`far ${i}`] = time.now() - from)),
    );
    expect(() => gate.admit(true)).toThrow(/long queue/);
    expect(() => gate.admit(false)).not.toThrow();
    const near = gate.turn(50, 'visible').then(() => (at['near'] = time.now() - from));
    await near;
    expect(at['near']).toBe(0);
    wake();
    await Promise.all(far);
    expect(at['far 2']).toBe(0);
    expect(at['far 3']).toBeGreaterThanOrEqual(60_000);
  });
  it('keep half of a daily ceiling for Galicia', async () => {
    const { upstream } = await upstreamWith(vi.fn<FetchLike>(() => Promise.resolve(json({}))));
    const ask = (elsewhere: boolean) => upstream.request({ source: 'pfeg', path: '/x', elsewhere });
    for (let i = 0; i < 75; i++) await ask(true);
    await expect(ask(true)).rejects.toMatchObject({ code: 'budgetExhausted' });
    await expect(ask(false)).resolves.toBeDefined();
  });
});
