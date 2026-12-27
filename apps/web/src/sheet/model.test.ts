import {
  type FactorResult,
  type PointHour,
  type SafetyLevel,
  type ScoreResult,
  type TideSeries,
  HOUR,
  utcMs,
} from '@marea/shared';
import { regulations, zones } from '@marea/config';
import { describe, expect, it } from 'vitest';
import {
  changePer100m,
  compareVerdicts,
  heightTicks,
  orderBlocks,
  orderFactors,
  rulesAt,
  shownResult,
  turnsBetween,
  verdictOf,
  wordFor,
  zoneAt,
} from './model.ts';

const T = utcMs(Date.UTC(2026, 11, 27, 10));
const scored = (score = 72, band: 'high' | 'medium' | 'low' = 'medium') =>
  ({
    kind: 'scored', t: T, species: 'lubina', score, factors: [], unknownLimits: [],
    confidence: { value: 50, band, causes: [] },
  }) as unknown as ScoreResult; // prettier-ignore
const vetoed = {
  kind: 'vetoed',
  t: T,
  species: 'lubina',
  score: 0,
  veto: 'closedZone',
} as unknown as ScoreResult;
const hour = (result: ScoreResult, level: SafetyLevel = 'ok', blocked: readonly string[] = []) =>
  ({
    t: T,
    verdicts: [
      {
        t: T,
        result,
        recommendation: { allowed: blocked.length === 0, blocked, safety: { level, reasons: [] } },
      },
    ],
  }) as unknown as PointHour;

describe('verdictOf', () => {
  it('puts danger before everything and never shows a figure then', () => {
    for (const result of [scored(95), vetoed])
      for (const current of [true, false]) {
        const v = verdictOf(hour(result, 'danger', ['danger']), current);
        expect(v.kind).toBe('danger');
        expect(shownResult(v)).toBeNull();
      }
  });
  it('does not show an old answer as today’s', () => {
    expect(verdictOf(hour(scored()), false).kind).toBe('expired');
    expect(verdictOf(null, true).kind).toBe('expired');
    expect(verdictOf(hour(scored(), 'unknown', ['safetyUnknown', 'forecastExpired']), true).kind).toBe(
      'expired',
    );
  });
  it('hides the figure when a decisive value is missing, and keeps it for other reasons', () => {
    expect(shownResult(verdictOf(hour(scored(), 'ok', ['missingKeyInput']), true))).toBeNull();
    expect(shownResult(verdictOf(hour(scored(), 'ok', ['closedSeason']), true))?.score).toBe(72);
  });
  it('names a veto, and a filter that leaves no species', () => {
    expect(verdictOf(hour(vetoed, 'ok', ['vetoed']), true)).toMatchObject({
      kind: 'vetoed',
      veto: 'closedZone',
    });
    expect(verdictOf({ t: T, verdicts: [] } as unknown as PointHour, true).kind).toBe('noSpecies');
  });
});

describe('comparison', () => {
  const v = (score: number, band?: 'low') => verdictOf(hour(scored(score, band)), true);
  it('chooses only between two allowed places with a clear gap', () => {
    expect(compareVerdicts(v(80), v(60))).toBe(0);
    expect(compareVerdicts(v(60), v(80))).toBe(1);
    expect(compareVerdicts(v(74), v(70))).toBe('equal');
    expect(compareVerdicts(v(90, 'low'), v(60))).toBe('equal');
    expect(compareVerdicts(verdictOf(hour(scored(99), 'danger', ['danger']), true), v(10))).toBe('none');
  });
});

describe('rules', () => {
  const galicia = { lat: 43.7, lon: -7.4 };
  const at = (species: 'abadejo' | 'pulpo', t: number, mode: 'shore' | 'boat' = 'shore') =>
    rulesAt(galicia, species, mode, utcMs(t), regulations());
  const find = (r: ReturnType<typeof at>, id: string) =>
    r.kind === 'known' ? [...r.species, ...r.general].find((x) => x.rule.id === id) : undefined;
  it('warns before a rule ends and marks it as not confirmed after', () => {
    expect(find(at('abadejo', T), 'abadejo-size-eu')).toMatchObject({ status: 'inForce', endsSoon: true });
    expect(find(at('abadejo', Date.UTC(2027, 0, 2)), 'abadejo-size-eu')).toMatchObject({
      status: 'unconfirmed',
      endsSoon: false,
    });
    expect(find(at('pulpo', T), 'pulpo-closure-2026')?.status).toBe('unconfirmed');
  });
  it('keeps the rules of boats and shore apart', () => {
    expect(find(at('pulpo', T), 'boat-daylight')).toBeUndefined();
    expect(find(at('pulpo', T, 'boat'), 'boat-daylight')).toBeDefined();
    expect(find(at('pulpo', T, 'boat'), 'ports')).toBeUndefined();
  });
  it('says that it does not know the rules elsewhere', () => {
    expect(rulesAt({ lat: 43.46, lon: -3.76 }, 'lubina', 'shore', T, regulations()).kind).toBe('unknownArea');
  });
});

describe('small helpers', () => {
  it('uses the words of the scale', () => {
    expect([39, 40, 59, 60, 74, 75].map(wordFor)).toEqual([
      'poor',
      'fair',
      'fair',
      'good',
      'good',
      'veryGood',
    ]);
  });
  it('orders factors by what they cost, missing ones last', () => {
    const f = (id: string, pointsLost: number, effect = 'neutral') =>
      ({ id, pointsLost, effect }) as unknown as FactorResult;
    expect(orderFactors([f('a', 0, 'missing'), f('b', 2), f('c', 9), f('d', 0)]).map((x) => x.id)).toEqual([
      'c',
      'b',
      'd',
      'a',
    ]);
  });
  it('says danger first', () => {
    expect(orderBlocks(['outOfReach', 'danger'])).toEqual(['danger', 'outOfReach']);
  });
  it('gives the change of depth only when it says something', () => {
    expect(changePer100m(null)).toBeNull();
    expect(changePer100m(0.3)).toBeNull();
    expect(changePer100m(2)).toBeCloseTo(3.49, 2);
  });
  it('marks heights below zero too', () => {
    expect(heightTicks(0, 4.3)).toEqual([0, 1, 2, 3, 4]);
    expect(heightTicks(-1.9, 1.8)).toEqual([-1, 0, 1]);
  });
  it('keeps the turns of the day', () => {
    const turns = [0, 6, 12, 25].map((h) => ({ t: utcMs(T + h * HOUR), kind: 'high', height: 1 }));
    expect(turnsBetween({ turns } as unknown as TideSeries, T, utcMs(T + 24 * HOUR))).toHaveLength(3);
  });
  it('finds the closed zone around a point, and none in open water', () => {
    expect(zoneAt(zones(), { lat: 43.6385, lon: -8.0625 }, 'shore')?.id).toBe('cedeira-esteiro');
    expect(zoneAt(zones(), { lat: 44.2, lon: -7.5 }, 'shore')).toBeNull();
    // The Pantín inlet is closed to boats and, around low tide, to rods; the Magdalena beach beside it is not.
    expect(zoneAt(zones(), { lat: 43.6378, lon: -8.0826 }, 'boat')?.id).toBe('cedeira-interior');
    expect(zoneAt(zones(), { lat: 43.6494, lon: -8.063 }, 'boat')?.id).not.toBe('cedeira-interior');
  });
});
