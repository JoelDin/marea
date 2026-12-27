import { type BlockReason, type Favourite, type SafetyLevel, HOUR, floorHour, utcMs } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { type PointForecast } from '../contracts.ts';
import { alertFor } from './alerts.ts';
import { NOW, later } from './testing.ts';

const favourite: Favourite = { id: 'f', name: 'Morás', lat: 43.7, lon: -7.4, alertFrom: 75, addedAt: NOW };
const start = floorHour(NOW);
/** One window from 2 to 4 h from now, with each hour as given. Only what `alertFor` reads. */
const forecast = (
  windowLevel: SafetyLevel,
  hours: readonly { level: SafetyLevel; blocked?: BlockReason }[] = [{ level: 'ok' }, { level: 'ok' }],
  score = 82,
  validFor = HOUR,
): PointForecast =>
  ({
    validUntil: utcMs(start + validFor),
    windows: {
      kind: 'windows',
      windows: [
        {
          start: utcMs(start + 2 * HOUR),
          end: utcMs(start + 4 * HOUR),
          species: 'lubina',
          score,
          safety: { level: windowLevel },
        },
      ],
    },
    hours: hours.map(({ level, blocked }, i) => ({
      t: start + (2 + i) * HOUR,
      verdicts: [
        {
          result: { species: 'lubina' },
          recommendation: { allowed: !blocked, blocked: blocked ? [blocked] : [], safety: { level } },
        },
      ],
    })),
  }) as unknown as PointForecast;

describe('alerts for favourites', () => {
  it('announce a window that reaches the index, with the sea within the limit', () => {
    expect(alertFor(favourite, forecast('ok'), NOW)).toMatchObject({ score: 82 });
    expect(
      alertFor(favourite, forecast('caution', [{ level: 'caution' }, { level: 'ok' }]), NOW),
    ).not.toBeNull();
    expect(alertFor(favourite, forecast('ok', undefined, 74), NOW)).toBeNull();
    expect(alertFor({ ...favourite, alertFrom: null }, forecast('ok'), NOW)).toBeNull();
  });
  it.each<[string, PointForecast]>([
    ['the window is dangerous', forecast('danger')],
    ['the window could not be checked', forecast('unknown')],
    ['one of its hours is dangerous', forecast('ok', [{ level: 'ok' }, { level: 'danger' }])],
    ['one of its hours could not be checked', forecast('ok', [{ level: 'ok' }, { level: 'unknown' }])],
    [
      'one of its hours is blocked',
      forecast('ok', [{ level: 'ok' }, { level: 'ok', blocked: 'closedSeason' }]),
    ],
    ['one of its hours is not in the forecast', forecast('ok', [{ level: 'ok' }])],
    ['the verdict is no longer current', forecast('ok', undefined, 82, 0)],
    ['there is no window', { ...forecast('ok'), windows: { kind: 'flat', level: 80 } }],
  ])('stay silent when %s', (_why, f) => {
    expect(alertFor(favourite, f, NOW)).toBeNull();
  });
  it('stay silent about a window that is over', () => {
    expect(alertFor(favourite, forecast('ok', undefined, 82, 24 * HOUR), later(NOW, 5 * HOUR))).toBeNull();
  });
});
