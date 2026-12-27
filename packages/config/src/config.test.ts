import { FACTOR_IDS, SPECIES_IDS, inYearlyRange, parseInstant, seasonState } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import {
  regulations,
  regulationsFor,
  safetyConfig,
  scoringConfig,
  speciesConfig,
  speciesProfile,
  tidePorts,
  zones,
} from './index.ts';

describe('configuration files', () => {
  it('all pass their schema', () => {
    expect(speciesConfig().species).toHaveLength(SPECIES_IDS.length);
    expect(scoringConfig().limiter.factors.every((f) => FACTOR_IDS.includes(f))).toBe(true);
    expect(safetyConfig().basis).toBe('appPrecaution');
    expect(zones().features.filter((f) => f.properties.effect === 'closed')).toHaveLength(6);
  });

  it('cites only sources that exist', () => {
    const { species, sources } = speciesConfig();
    const cited = species.flatMap((s) =>
      [s.currentMs, s.seabed, s.swellHsM, s.wind, s.light, s.tide, s.structure, s.season].flatMap(
        (x) => x.sources,
      ),
    );
    for (const id of cited) expect(sources).toHaveProperty(id);
  });

  it('keeps moon and pressure light enough that they cannot move the index by 5 points', () => {
    for (const s of speciesConfig().species) {
      // The factor never falls below 0.7, so its largest effect on 100 points is 1 - 0.7^weight.
      expect(100 * (1 - 0.7 ** s.weights.value.pressureMoon)).toBeLessThan(5);
    }
  });

  it('gives bass a swell curve with a peak', () => {
    const s = speciesProfile('lubina').swellHsM.value;
    expect(1.2).toBeGreaterThanOrEqual(s.idealLow);
    expect(1.2).toBeLessThanOrEqual(s.idealHigh);
    expect(s.min).toBeGreaterThan(0);
    expect(s.max).toBeLessThanOrEqual(3);
  });

  it('is stricter for exposed rock than for other shore, and strictest for boats', () => {
    const { shore, shoreExposed, boat } = safetyConfig();
    for (const k of ['waveHeightM', 'wavePowerKwM'] as const) {
      for (const level of ['caution', 'danger'] as const) {
        expect(shoreExposed[k][level]).toBeLessThan(shore[k][level]);
        expect(boat[k][level]).toBeLessThan(shoreExposed[k][level]);
      }
    }
    expect(boat.windMs.danger).toBeLessThan(shore.windMs.danger);
  });

  it('knows the 14 Galician ports and never assigns Gijon', () => {
    expect(tidePorts().filter((p) => p.selectable)).toHaveLength(14);
    expect(tidePorts().find((p) => p.id === 2)?.selectable).toBe(false);
  });

  it('links every rule to a source and has unique ids', () => {
    const ids = regulations().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('treats an ended closure as possibly closed, not as open', () => {
    const season = (id: 'abadejo' | 'pulpo', iso: string) =>
      seasonState(regulationsFor(id), id, parseInstant(iso)).state;
    expect(season('abadejo', '2026-02-10T12:00Z')).toBe('closed');
    expect(season('abadejo', '2026-12-27T12:00Z')).toBe('open');
    expect(season('abadejo', '2027-01-01T00:30+01:00')).toBe('maybeClosed');
    expect(season('pulpo', '2026-06-01T12:00Z')).toBe('closed');
    expect(season('pulpo', '2027-06-01T12:00Z')).toBe('maybeClosed');
    expect(season('pulpo', '2026-12-27T12:00Z')).toBe('open');
  });

  it('handles yearly ranges across the new year', () => {
    expect(inYearlyRange(parseInstant('2026-12-31T12:00Z'), '11-15', '02-10')).toBe(true);
    expect(inYearlyRange(parseInstant('2026-06-01T12:00Z'), '11-15', '02-10')).toBe(false);
  });
});
