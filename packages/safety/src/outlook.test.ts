import { type SafetyLevel, type SafetyResult, addHours, parseInstant } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { safetyOutlook } from './index.ts';

const t0 = parseInstant('2026-12-27T10:00Z');
const hour = (i: number, level: SafetyLevel, waveHeightM: number | null, cause: 'wind' | 'waveHeight') => ({
  waveHeightM,
  safety: {
    t: addHours(t0, i),
    mode: 'shore',
    level,
    reasons:
      level === 'ok'
        ? []
        : [{ cause, level, message: { key: `safety.cause.${cause}` } as const, decidedBy: null }],
    warningsChecked: true,
  } satisfies SafetyResult,
});

describe('safetyOutlook', () => {
  it('describes a storm that eases', () => {
    const week = Array.from({ length: 168 }, (_, i) =>
      hour(i, i < 100 ? 'danger' : i < 120 ? 'caution' : 'ok', 5 - i * 0.02, i < 30 ? 'wind' : 'waveHeight'),
    );
    const o = safetyOutlook(week, 0.2);
    expect(o.hours).toEqual({ ok: 48, caution: 20, unknown: 0, danger: 100 });
    expect(o).toMatchObject({ mainCause: 'waveHeight', trend: 'falling', waveLimitM: 2.5, mode: 'shore' });
    expect(o.firstUsable).toBe(addHours(t0, 100));
    expect(o.to - o.from).toBe(168 * 3_600_000);
    expect(o.worst).toEqual({ t: t0, waveHeightM: 5 });
    expect(o.calmest).toMatchObject({ t: addHours(t0, 167), level: 'ok' });
  });
  it('never calls it easing when a higher peak comes first', () => {
    const height = (i: number) => (i < 24 ? 3 + i * 0.25 : Math.max(1, 9 - (i - 24) * 0.4));
    const o = safetyOutlook(
      Array.from({ length: 168 }, (_, i) => hour(i, 'danger', height(i), 'waveHeight')),
      0.4,
    );
    expect(o.trend).toBe('rising');
  });
  it('says so when nothing is known, and uses the strict limit without an exposure', () => {
    const o = safetyOutlook(
      Array.from({ length: 60 }, (_, i) => hour(i, 'unknown', null, 'waveHeight')),
      null,
    );
    expect(o).toMatchObject({
      worst: null,
      calmest: null,
      firstUsable: null,
      trend: 'unknown',
      waveLimitM: 2,
    });
    expect(o.mainCause).toBe('waveHeight');
  });
});
