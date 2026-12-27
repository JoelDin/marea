import { type CatchEntry, DAY, HOUR } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { NOW, blank, conditions, entry, later } from '../offline/testing.ts';
import { insightsFrom } from './insights.ts';
import { logMessages } from './messages.ts';

type Phase = 'rising' | 'falling';
const day = (n: number) => later(NOW, -n * DAY);
const good = (n: number, tidePhase: Phase = 'rising', patch: Partial<CatchEntry> = {}) =>
  entry({ caughtAt: day(n), conditions: conditions({ tidePhase }), ...patch });
const bad = (n: number, tidePhase: Phase = 'rising') =>
  blank({ caughtAt: day(n), conditions: conditions({ tidePhase }) });
const ready = (entries: readonly CatchEntry[], species: Parameters<typeof insightsFrom>[1] = null) => {
  const r = insightsFrom(entries, species);
  if (r.kind !== 'ready') throw new Error('too few');
  return r;
};
const tide = (entries: readonly CatchEntry[]) =>
  ready(entries).comparisons.find((c) => c.dimension === 'tide');

describe('insights', () => {
  it('start at 10 entries and say how many are missing', () => {
    const nine = Array.from({ length: 9 }, (_, i) => good(i));
    expect(insightsFrom(nine, null)).toEqual({ kind: 'tooFew', entries: 9, missing: 1 });
    expect(insightsFrom([...nine, bad(20)], null).kind).toBe('ready');
  });
  it('count days, not fish: a shoal in one morning is one good day', () => {
    const shoal = Array.from({ length: 12 }, (_, i) =>
      good(1, 'rising', { caughtAt: later(day(1), i * 60_000) }),
    );
    expect(ready([...shoal, bad(2), bad(3)])).toMatchObject({ entries: 14, days: 3, good: 1 });
  });
  it('compare nothing without blank days, or without good ones', () => {
    const entries = Array.from({ length: 12 }, (_, i) => good(i, i % 2 ? 'rising' : 'falling'));
    expect(ready(entries)).toMatchObject({ comparable: false, comparisons: [] });
    expect(ready(Array.from({ length: 12 }, (_, i) => bad(i)))).toMatchObject({ comparable: false, good: 0 });
  });
  it('show each group with its days, and name one only when the difference is wide', () => {
    const entries = [
      good(1),
      good(2),
      good(3),
      good(4),
      bad(5),
      good(6, 'falling'),
      bad(7, 'falling'),
      bad(8, 'falling'),
      bad(9, 'falling'),
      bad(10, 'falling'),
    ];
    expect(tide(entries)).toMatchObject({
      groups: [
        { label: 'log.insight.tide.rising', days: 5, good: 4 },
        { label: 'log.insight.tide.falling', days: 5, good: 1 },
      ],
      standsOut: { label: 'log.insight.tide.rising' },
    });
    const even = [
      good(1),
      good(2),
      bad(3),
      bad(4),
      bad(5),
      good(6, 'falling'),
      good(7, 'falling'),
      bad(8, 'falling'),
      bad(9, 'falling'),
      bad(10, 'falling'),
    ];
    expect(tide(even)?.standsOut).toBeNull();
  });
  it('say nothing about a group of one or two days', () => {
    const entries = [
      ...Array.from({ length: 8 }, (_, i) => bad(i)),
      good(20, 'falling'),
      good(21, 'falling'),
    ];
    expect(tide(entries)).toBeUndefined();
  });
  it('keep one species apart, and count its blank days together with those of no species', () => {
    const entries = [
      ...Array.from({ length: 6 }, (_, i) => good(i)),
      ...Array.from({ length: 3 }, (_, i) => good(10 + i, 'falling', { species: 'pulpo' })),
      ...Array.from({ length: 4 }, (_, i) => bad(20 + i)),
    ];
    expect(ready(entries, 'lubina')).toMatchObject({ entries: 10, days: 10, good: 6 });
    expect(insightsFrom(entries, 'pulpo')).toMatchObject({ kind: 'tooFew', entries: 7 });
  });
  it('count entries without conditions as days, but not in the comparisons', () => {
    const entries = [
      ...Array.from({ length: 9 }, (_, i) => good(i)),
      blank({ caughtAt: day(30), conditions: null }),
    ];
    expect(ready(entries)).toMatchObject({ days: 10, withoutConditions: 1, comparisons: [] });
  });
  it('use the days of Galicia: 23:30 and 00:30 are two', () => {
    const midnight = later(day(0), 13 * HOUR - 20 * 60_000);
    const entries = Array.from({ length: 10 }, (_, i) =>
      good(0, 'rising', { caughtAt: later(midnight, ((i % 2 ? 1 : -1) * HOUR) / 2) }),
    );
    expect(ready(entries).days).toBe(2);
  });
  it('never claim a cause or a chance of success, in any language', () => {
    const claims =
      /porque|gracias a|debido|garanti|éxito|probabilidad|mellor momento|mejor momento|grazas a|because|thanks to|due to|guarantee|success|probability/i;
    for (const texts of Object.values(logMessages))
      for (const [key, text] of Object.entries(texts))
        if (key.startsWith('log.insight.')) expect(text, key).not.toMatch(claims);
  });
});
