import {
  type ForecastHeader, type OfficialWarning, type TideSeries, type UtcMs, type WarningsReport, DEFAULT_POINT, HOUR,
  utcMs,
} from '@marea/shared'; // prettier-ignore
import { describe, expect, it } from 'vitest';
import { connectionStatus, forecastAge, nextTurn, warningsInForce } from './status.ts';
import { NOW, later } from './testing.ts';

const groups = (
  ocean: number | null,
  waves: number | null,
  weather: number | null,
): ForecastHeader['groups'] => {
  const g = (h: number | null) => ({ fetchedAt: h === null ? null : later(NOW, -h * HOUR), sources: [] });
  return { ocean: g(ocean), waves: g(waves), weather: g(weather) };
};
const status = (online: boolean, g: ForecastHeader['groups'], now: UtcMs = NOW) =>
  connectionStatus(online, forecastAge(g, now));

describe('age of the forecast', () => {
  it('is that of the oldest part, with the worst level of any', () => {
    expect(forecastAge(groups(3, 1, 1), NOW)).toMatchObject({ level: 'fresh', ageMs: 3 * HOUR });
    expect(forecastAge(groups(11, 1, 5), NOW)).toMatchObject({ level: 'stale', ageMs: 11 * HOUR });
    // Weather expires at 36 h although the ocean, older, does not.
    expect(forecastAge(groups(40, 20, 37), NOW)).toMatchObject({ level: 'expired', ageMs: 40 * HOUR });
    expect(forecastAge(groups(null, null, null), NOW)).toBeNull();
  });
  it('stops recommending when it expires while the app stays open, and says so before "offline"', () => {
    const g = groups(1, 1, 1);
    expect(status(false, g)).toMatchObject({ mayRecommend: true, key: 'offline.age.offline', offline: true });
    expect(status(true, g)).toMatchObject({ key: 'offline.age.fresh' });
    expect(status(false, g, later(NOW, 36 * HOUR))).toMatchObject({
      mayRecommend: false,
      key: 'offline.age.expired',
      offline: true,
    });
    expect(connectionStatus(false, null)).toMatchObject({ mayRecommend: false, key: 'offline.age.nothing' });
    expect(connectionStatus(true, null)).toMatchObject({ mayRecommend: false, key: 'offline.age.missing' });
    expect(connectionStatus(true, null, false).key).toBe('offline.age.loading');
  });
});

describe('what stays true without a signal', () => {
  const warning = (patch: Partial<OfficialWarning> = {}): OfficialWarning => ({
    id: 'w', source: 'aemet', level: 'red', type: 'coastal', onset: later(NOW, -HOUR), expires: later(NOW, 30 * HOUR),
    headline: 'Costeros', areaName: 'A Mariña', areaCodes: ['712701'], polygon: null, url: 'https://www.aemet.es/', ...patch,
  }); // prettier-ignore
  const lost = (...warnings: OfficialWarning[]): WarningsReport => ({
    status: 'unavailable', reason: 'upstream', officialUrl: 'https://www.aemet.es/', lastKnown: { fetchedAt: later(NOW, -20 * HOUR), warnings },
  }); // prettier-ignore
  it('keeps a known warning until its own end, however old the copy', () => {
    const report = lost(warning());
    expect(warningsInForce(report, DEFAULT_POINT, NOW)).toHaveLength(1);
    expect(warningsInForce(report, DEFAULT_POINT, later(NOW, 30 * HOUR - 1))).toHaveLength(1);
    expect(warningsInForce(report, DEFAULT_POINT, later(NOW, 30 * HOUR))).toHaveLength(0);
  });
  it('includes one that has not started, and leaves out one for another coast', () => {
    const soon = warning({ onset: later(NOW, 5 * HOUR) });
    const vigo = warning({
      polygon: [
        [
          [-9, 42],
          [-8.5, 42],
          [-8.5, 42.4],
          [-9, 42.4],
          [-9, 42],
        ],
      ],
    });
    expect(warningsInForce(lost(vigo, soon), DEFAULT_POINT, NOW)).toEqual([soon]);
  });
  it('still knows the next tide 40 days after the last connection', () => {
    const turns = Array.from({ length: 300 }, (_, i) => ({
      t: utcMs(NOW + i * 6.2 * HOUR),
      kind: i % 2 ? ('high' as const) : ('low' as const),
      height: i % 2 ? 3.4 : 0.6,
    }));
    const series: TideSeries = {
      source: { kind: 'port', portId: 14 }, datum: 'lat', turns, from: NOW, to: turns.at(-1)!.t, fetchedAt: NOW, origin: 'live',
    }; // prettier-ignore
    expect(nextTurn(series, later(NOW, 40 * 24 * HOUR))?.t).toBeGreaterThan(NOW + 40 * 24 * HOUR);
    expect(nextTurn(series, later(NOW, 90 * 24 * HOUR))).toBeNull();
  });
});
