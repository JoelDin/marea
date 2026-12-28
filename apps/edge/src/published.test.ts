import { type UtcMs, HOUR, MINUTE, utcMs } from '@marea/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ServiceError } from '../../server/src/upstream/errors.ts';
import { OWN_QUOTA, OwnGate } from './gate.ts';
import { PublishedStore } from './published.ts';
import { createServices } from './services.ts';

const START = Date.parse('2026-12-27T10:00:00Z');
const warning = (expires: number) => ({
  source: 'aemet',
  id: 'a',
  phenomenon: 'coastal',
  level: 'orange',
  onset: START - HOUR,
  expires,
  zones: ['712701'],
  text: '',
});

let clock = START;
let asked: string[] = [];
let site: Map<string, unknown>;
const now = (): UtcMs => utcMs(clock);
const fetchSite = (url: string) => {
  asked.push(url);
  const body = site.get(url.replace(/\?.*$/, ''));
  return Promise.resolve(body === undefined ? new Response('', { status: 404 }) : Response.json(body));
};
const publish = (fetchedAt: number, warnings: unknown[]) => {
  site.set('/live/index.json', {
    version: 1,
    copies: { 'warnings/galicia': { fetchedAt, file: 'warnings_galicia.json' } },
  });
  site.set('/live/warnings_galicia.json', { source: 'aemet', warnings });
};
const store = () => new PublishedStore({ base: '/live/', fetch: fetchSite, now });
const services = () =>
  createServices({
    store: store(),
    dataDir: 'data',
    gate: (parts) => new OwnGate({ ...parts, ...OWN_QUOTA }),
    fetch: () => Promise.reject(new ServiceError('upstreamDown', 'closed to browsers')),
    now,
    log: () => undefined,
  });

beforeEach(() => {
  clock = START;
  asked = [];
  site = new Map();
});

describe('warnings without a server', () => {
  it('are available while the published copy is recent, with the time it was fetched', async () => {
    publish(START - 40 * MINUTE, []);
    const { report } = await (await services()).warnings.report();
    expect(report).toMatchObject({ status: 'available', fetchedAt: START - 40 * MINUTE, warnings: [] });
  });

  it('are never "none" when the job of GitHub is late', async () => {
    publish(START - 3 * HOUR, []);
    const { report } = await (await services()).warnings.report();
    expect(report).toMatchObject({ status: 'unavailable', lastKnown: { fetchedAt: START - 3 * HOUR } });
  });

  it('are never "none" when nothing was published', async () => {
    const { report } = await (await services()).warnings.report();
    expect(report).toMatchObject({ status: 'unavailable', lastKnown: null });
  });

  it('stop being current in an app left open whose site stops answering', async () => {
    publish(START, []);
    const { warnings } = await services();
    expect((await warnings.report()).report.status).toBe('available');
    site.clear();
    clock += 3 * HOUR;
    expect((await warnings.report()).report.status).toBe('unavailable');
  });
});

describe('the quota of one visitor', () => {
  it('is used whole outside Galicia, and never more than that in a minute', async () => {
    let waited = 0;
    const s = await services();
    const gate = new OwnGate({
      ...OWN_QUOTA,
      ledger: s.ledger,
      now,
      sleep: (ms) => {
        waited += ms;
        clock += ms;
        return Promise.resolve();
      },
    });
    for (let i = 0; i < 11; i++) await gate.turn(50, 'visible');
    expect(waited).toBe(0);
    await gate.turn(50, 'visible');
    expect(waited).toBe(MINUTE);
  });
});

describe('the published store', () => {
  it('finds a newer copy after a few minutes, and asks for the list once until then', async () => {
    publish(START, []);
    const s = store();
    await Promise.all([
      s.get('warnings', 'galicia'),
      s.get('warnings', 'galicia'),
      s.get('tides', '1:2026-12'),
    ]);
    expect(asked.filter((u) => u === '/live/index.json')).toHaveLength(1);
    publish(START + 4 * MINUTE, [warning(START + HOUR)]);
    clock += 6 * MINUTE;
    const entry = await s.get('warnings', 'galicia');
    expect(entry?.fetchedAt).toBe(START + 4 * MINUTE);
    expect(asked.at(-1)).toBe(`/live/warnings_galicia.json?t=${START + 4 * MINUTE}`);
  });

  it('asks the site for nothing that is not published', async () => {
    publish(START, []);
    const s = store();
    expect(await s.get('forecastGalicia', 'x')).toBeNull();
    expect(asked).toEqual([]);
    expect(await s.get('satellite', '2:x')).toBeNull();
    expect(asked).toEqual(['/live/index.json']);
  });

  it('does not take a list it cannot read', async () => {
    site.set('/live/index.json', { version: 1, copies: { 'tides/1': { fetchedAt: START, file: '../x' } } });
    expect(await store().get('tides', '1')).toBeNull();
    expect(asked).toEqual(['/live/index.json']);
  });
});
