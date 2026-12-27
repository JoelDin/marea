import { regulationsFor } from '@marea/config';
import { parseInstant } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { NOW, entry } from '../offline/testing.ts';
import { declareRule, sizeAdvice } from './legal.ts';

const advice = (patch: Parameters<typeof entry>[0], at = NOW) => sizeAdvice(entry(patch), at, regulationsFor);
const under = (patch: Parameters<typeof entry>[0], at = NOW) => {
  const a = advice(patch, at);
  return a.kind === 'rules' ? a.checks.filter((c) => c.under).map((c) => c.rule.id) : a.kind;
};

describe('minimum sizes', () => {
  it('warns under the size and not at it, and always carries the source and the date', () => {
    expect(under({ species: 'lubina', lengthCm: 41.9 })).toEqual(['lubina-size']);
    expect(under({ species: 'lubina', lengthCm: 42 })).toEqual([]);
    const a = advice({ species: 'lubina', lengthCm: 30 });
    if (a.kind !== 'rules') throw new Error();
    expect(a.checks[0]!.rule.sourceUrl).toMatch(/^https:\/\/www\.boe\.es\//);
    expect(a.checks[0]!.rule.dateChecked).toBe('2026-12-27');
  });
  it('uses the weight where the rule is in kilos', () => {
    expect(under({ species: 'pulpo', lengthCm: 5, weightKg: 0.8 })).toEqual(['pulpo-size']);
    expect(under({ species: 'pulpo', lengthCm: 5, weightKg: 1.2 })).toEqual([]);
    const a = advice({ species: 'pulpo', lengthCm: 5, weightKg: null });
    expect(a.kind === 'rules' && a.checks[0]!.under).toBeNull();
  });
  it('checks every rule of a species, strictest first, and marks one whose text has ended', () => {
    expect(under({ species: 'abadejo', lengthCm: 35 })).toEqual(['abadejo-size-eu']);
    expect(under({ species: 'abadejo', lengthCm: 25 })).toEqual(['abadejo-size-eu', 'abadejo-size-galicia']);
    const a = advice({ species: 'abadejo', lengthCm: 35 }, parseInstant('2027-01-02T10:00Z'));
    expect(a.kind === 'rules' && a.checks.map((c) => c.unconfirmed)).toEqual([true, false]);
  });
  it('says that it does not know, instead of nothing, for other species and other coasts', () => {
    expect(under({ species: null, otherSpecies: 'Rodaballo' })).toBe('unknown');
    expect(under({ species: 'lubina', point: { lat: 48.4, lon: -4.8 } })).toBe('unknown');
    expect(under({ species: null })).toBe('none');
    expect(under({ outcome: 'blank', species: 'lubina', lengthCm: null })).toBe('none');
  });
});

describe('reporting a catch', () => {
  const rule = (patch: Parameters<typeof entry>[0]) => declareRule(entry(patch), NOW, regulationsFor)?.id;
  it('is recalled for sea bass and pollack that were kept', () => {
    expect(rule({ species: 'lubina' })).toBe('lubina-declare');
    expect(rule({ species: 'abadejo' })).toBe('abadejo-declare');
    expect(rule({ species: 'lubina', released: true })).toBeUndefined();
    expect(rule({ species: 'sargo' })).toBeUndefined();
  });
});
