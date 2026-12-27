import { scoringConfig, speciesConfig, speciesProfile } from '@marea/config';
import { recommend } from '@marea/safety';
import {
  FACTOR_IDS,
  type FactorId,
  type HourVerdict,
  type SafetyResult,
  type SpeciesProfile,
  parseInstant,
  waterDepth,
} from '@marea/shared';
import { describe, expect, it, vi } from 'vitest';
import { type Suitabilities, combine } from './combine.ts';
import { orderSpecies } from './index.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const config = scoringConfig();
const t = parseInstant('2026-12-27T10:00Z');
const GROUND: readonly FactorId[] = ['depth', 'structure', 'seabed', 'wind'];
const NODE = FACTOR_IDS.filter((f) => !GROUND.includes(f));
/** Never without data: they come from the clock, the calendar or, for depth, a veto. */
const ALWAYS: readonly FactorId[] = ['depth', 'light', 'season'];

let seed = 5;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const some = (ids: readonly FactorId[]): Suitabilities =>
  Object.fromEntries(ids.map((f) => [f, random() < 0.3 ? random() * 0.3 : random()]));
interface Place {
  readonly nodes: readonly { readonly weight: number; readonly factors: Suitabilities }[];
  readonly ground: Suitabilities;
}
const place = (): Place => {
  const w = random();
  return {
    nodes: [w, 1 - w].map((weight) => ({ weight, factors: some(NODE) })),
    ground: some(GROUND),
  };
};
/** Seabed is a table lookup, so its value must be one the species really has. */
const realSeabed = (p: Place, profile: SpeciesProfile, pick: number): Place => ({
  ...p,
  ground: { ...p.ground, seabed: Object.values(profile.seabed.value)[pick]! },
});

function verdict(
  p: Place,
  profile: SpeciesProfile,
  level: SafetyResult['level'],
  other: number,
): HourVerdict {
  const c = combine(p.nodes, p.ground, profile, config);
  const value =
    100 * other * c.present * config.confidence.unknownLimitMultiplier ** c.unknownLimits.length *
    config.confidence.profile[profile.profileConfidence]; // prettier-ignore
  const explanation = { template: 'average', species: profile.id, pros: [], cons: [] } as const;
  const result = {
    kind: 'scored', t, species: profile.id, score: c.score, factors: [], unknownLimits: c.unknownLimits,
    confidence: { value, band: 'low', causes: [] }, depthNow: waterDepth(8), outOfReach: false, explanation,
  } as const; // prettier-ignore
  const safety: SafetyResult = { t, mode: 'shore', level, reasons: [], warningsChecked: true };
  const recommendation = recommend({
    mode: 'shore', safety, season: { state: 'open' }, result, sunUp: true, horizonHours: 0, forecastExpired: false,
  }); // prettier-ignore
  return { t, result, recommendation };
}

describe('combine', () => {
  it('loses exactly the points it does not give, also with several bad factors', () => {
    for (let n = 0; n < 2000; n++) {
      const p = place();
      const c = combine(p.nodes, p.ground, speciesProfile('lubina'), config);
      expect(Object.values(c.pointsLost).reduce((a, b) => a + b, 0)).toBe(100 - c.score);
      for (const f of c.limiting) expect(config.limiter.factors).toContain(f);
    }
  });

  it('marks every limiting factor under the threshold and splits the loss between nodes', () => {
    const good = Object.fromEntries(NODE.map((f) => [f, 1]));
    const c = combine(
      [
        { weight: 0.5, factors: { ...good, temperature: 0.05 } },
        { weight: 0.5, factors: { ...good, swell: 0.05 } },
      ],
      Object.fromEntries(GROUND.map((f) => [f, 1])),
      speciesProfile('lubina'),
      config,
    );
    expect(c.limiting).toEqual(['temperature', 'swell']);
    expect(c.pointsLost.temperature).toBeGreaterThan(15);
    expect(c.pointsLost.swell).toBeGreaterThan(15);
  });

  it('would raise the index of a bad seabed when it is unknown, so it says so', () => {
    const sargo = speciesProfile('sargo');
    const good = Object.fromEntries(NODE.map((f) => [f, 0.9]));
    const at = (seabed: number | null) =>
      combine([{ weight: 1, factors: good }], { depth: 1, structure: 0.9, wind: 1, seabed }, sargo, config);
    expect(at(sargo.seabed.value.mud).score).toBeLessThan(30);
    expect(at(null).score).toBeGreaterThan(75);
    expect(at(null).unknownLimits).toEqual(['seabed']);
  });
});

describe('PROPERTY: hiding an input never turns "not allowed" into "allowed"', () => {
  const hide = (p: Place, f: FactorId, node: number | null): Place => ({
    nodes: p.nodes.map((n, i) =>
      f in n.factors && (node === null || i === node) ? { ...n, factors: { ...n.factors, [f]: null } } : n,
    ),
    ground: f in p.ground ? { ...p.ground, [f]: null } : p.ground,
  });
  const levels: readonly SafetyResult['level'][] = ['ok', 'ok', 'caution', 'unknown', 'danger'];

  it('for one species and for "any"', () => {
    let blockedOne = 0;
    let blockedAny = 0;
    let raised = 0;
    for (let n = 0; n < 1500; n++) {
      const base = place();
      const pick = Math.floor(random() * 6);
      const level = levels[Math.floor(random() * levels.length)]!;
      const other = 0.2 + random() * 0.5;
      const all = (edit: (p: Place) => Place) =>
        speciesConfig().species.map((s) => verdict(edit(realSeabed(base, s, pick)), s, level, other));
      const known = all((p) => p);
      for (const f of FACTOR_IDS.filter((x) => !ALWAYS.includes(x))) {
        for (const node of NODE.includes(f) ? [null, 0, 1] : [null]) {
          const hidden = all((p) => hide(p, f, node));
          known.forEach((k, i) => {
            const h = hidden[i]!;
            if (h.result.score > k.result.score + 20) raised++;
            if (k.recommendation.allowed) return;
            blockedOne++;
            expect(h.recommendation.allowed, `${k.result.species} ${f}`).toBe(false);
          });
          if (orderSpecies(known)[0]!.recommendation.allowed) continue;
          blockedAny++;
          expect(orderSpecies(hidden)[0]!.recommendation.allowed, `any ${f}`).toBe(false);
        }
      }
    }
    // The cases are not trivial: many are blocked, and hiding really does raise many indexes.
    expect(Math.min(blockedOne, blockedAny, raised)).toBeGreaterThan(1000);
  });

  it('shows a complete species before one inflated by a gap', () => {
    const p = place();
    const [a, b] = [speciesProfile('sargo'), speciesProfile('lubina')];
    const gap = verdict(
      hide({ ...p, ground: { ...p.ground, structure: 1 } }, 'seabed', null),
      a,
      'danger',
      1,
    );
    const full = verdict(realSeabed(p, b, 0), b, 'danger', 1);
    if (gap.result.kind !== 'scored') throw new Error('not scored');
    const inflated = { ...gap, result: { ...gap.result, score: 99 } };
    expect(orderSpecies([inflated, full])[0]).toBe(full);
  });
});
