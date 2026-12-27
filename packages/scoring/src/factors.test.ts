import { speciesConfig, speciesProfile } from '@marea/config';
import { type SeabedClass, type TideMoment, parseInstant } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import {
  chlorophyllFrontsFactor, currentFactor, depthFactor, lightFactor, pressureMoonFactor, seabedFactor, seasonFactor,
  structureFactor, structureGrade, structureStrength, swellFactor, temperatureFactor, tideFactor, trap, windFactor,
} from './factors.ts'; // prettier-ignore

const lubina = speciesProfile('lubina');
const maragota = speciesProfile('maragota');
const congrio = speciesProfile('congrio');
const all = speciesConfig().species;
const tide = (cycle: number, rate: number) => ({ cycle, rate }) as TideMoment;
const flat = { slopeDeg: 0, reliefNearM: 0, reliefWideM: 0, headland: 0, seabed: 'rock', shoreDistanceM: 200 } as const; // prettier-ignore
const steps = (from: number, to: number, n = 200) =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

describe('trap', () => {
  it('rises, stays and falls', () => {
    expect([0, 1.5, 2, 3, 4, 6].map((x) => trap(x, 1, 2, 3, 5))).toEqual([0, 0.5, 1, 1, 0.5, 0]);
  });
});

describe('1 temperature', () => {
  it('is 1 in the preferred range and 0 outside the tolerated one', () => {
    expect(temperatureFactor(lubina, 14.5, 0)).toBe(1);
    expect(temperatureFactor(lubina, 7, null)).toBe(0);
    expect(temperatureFactor(lubina, 9.5, 0)).toBeCloseTo(0.5);
    expect(temperatureFactor(lubina, 29, null)).toBe(0);
  });
  it('loses 15 % after a fall of 1.5 °C in 72 h, also when it is not known, and nothing when it rises', () => {
    expect(temperatureFactor(lubina, 14, -1.5)).toBeCloseTo(0.85);
    expect(temperatureFactor(lubina, 14, -0.5)).toBe(1);
    expect(temperatureFactor(lubina, 14, 2)).toBe(1);
    expect(temperatureFactor(lubina, 14, null)).toBeCloseTo(0.85);
    expect(temperatureFactor(lubina, null, -1)).toBeNull();
  });
});

describe('2 tide', () => {
  it('passes through the four values of the profile while the water moves', () => {
    const { low, flood, high, ebb } = lubina.tide.value;
    expect([0, 0.25, 0.5, 0.75, 1].map((c) => tideFactor(lubina, tide(c, 1)))).toEqual([low, flood, high, ebb, low]); // prettier-ignore
  });
  it('takes 10 % off when the water stands still, and is missing without a table', () => {
    expect(tideFactor(lubina, tide(0.25, 0))).toBeCloseTo(0.9);
    expect(tideFactor(lubina, tide(0.25, -0.8))).toBeCloseTo(1);
    expect(tideFactor(lubina, null)).toBeNull();
  });
});

describe('3 current', () => {
  it('forgives still water and punishes a strong current', () => {
    const caballa = speciesProfile('caballa');
    expect(currentFactor(caballa, 0)).toBeCloseTo(0.7);
    expect(currentFactor(caballa, 0.5)).toBe(1);
    expect(currentFactor(caballa, 1.8)).toBeCloseTo(0.1);
    expect(currentFactor(caballa, 5)).toBeCloseTo(0.1);
    expect(currentFactor(caballa, null)).toBeNull();
  });
});

describe('4 depth', () => {
  it('is 1 in the useful range, 0.3 at the surface and 0.1 far below it', () => {
    expect(depthFactor(maragota, 0)).toBeCloseTo(0.3);
    expect(depthFactor(maragota, 10)).toBe(1);
    expect(depthFactor(maragota, 50)).toBeCloseTo(0.1);
    expect(depthFactor(maragota, 500)).toBeCloseTo(0.1);
    expect(depthFactor(maragota, null)).toBeNull();
  });
});

describe('5 structure', () => {
  it('measures each kind and halves nothing it does not know', () => {
    expect(structureStrength(flat)).toEqual({ dropOff: 0, reef: 0, channel: 0, headland: 0 });
    expect(structureStrength({ ...flat, slopeDeg: 5, reliefNearM: 4 })).toMatchObject({
      dropOff: 1,
      reef: 1,
    });
    expect(structureStrength({ ...flat, reliefNearM: 4, seabed: 'sand' }).reef).toBeCloseTo(0.7);
    expect(structureStrength({ ...flat, reliefNearM: -3 }).channel).toBe(1);
    expect(structureStrength({ ...flat, reliefNearM: null, reliefWideM: -6 })).toMatchObject({ reef: null, channel: 1 }); // prettier-ignore
  });
  it('grades a marked reef above a slight one, where "is there one?" is already full', () => {
    const at = (reliefNearM: number) => ({ ...flat, reliefNearM });
    expect(structureStrength(at(3)).reef).toBe(structureStrength(at(10)).reef);
    expect(structureGrade(at(10)).reef! - structureGrade(at(3)).reef!).toBeGreaterThan(0.4);
  });
  it('counts a headland only near land', () => {
    expect(structureStrength({ ...flat, headland: 1 }).headland).toBe(1);
    expect(structureStrength({ ...flat, headland: 1, shoreDistanceM: 1500 }).headland).toBe(0);
  });
  it('goes from 0.45 on a flat bottom to 1, and is missing without relief', () => {
    expect(structureFactor(lubina, structureGrade(flat))).toBeCloseTo(0.45);
    const headland = structureFactor(lubina, structureGrade({ ...flat, headland: 1 }))!;
    const both = structureFactor(lubina, structureGrade({ ...flat, headland: 1, reliefNearM: 10 }))!;
    expect(headland).toBeCloseTo(0.45 + 0.55 * 0.75);
    expect(both).toBeCloseTo(0.45 + 0.55 * (0.75 + 0.25 * 0.9 * (9 / 15)));
    const none = { ...flat, slopeDeg: null, reliefNearM: null, reliefWideM: null, headland: 1 };
    expect(structureFactor(lubina, structureGrade(none))).toBeNull();
  });
});

describe('6 seabed', () => {
  it('reads the table, and an unknown bottom stays unknown', () => {
    expect(seabedFactor(maragota, 'rock')).toBe(1);
    expect(seabedFactor(maragota, 'mud')).toBe(0);
    expect(seabedFactor(maragota, 'unknown')).toBeNull();
  });
});

describe('7 swell', () => {
  it('prefers 1.2 m for sea bass to a flat or a heavy sea', () => {
    const at = (h: number) => swellFactor(lubina, h, 9)!;
    expect(at(1.2)).toBe(1);
    expect(at(0.2)).toBeCloseTo(0.25);
    expect(at(3)).toBeCloseTo(0.02);
    expect(at(9)).toBeCloseTo(0.02);
  });
  it('takes a little off for a short chop and for a long swell', () => {
    expect(swellFactor(lubina, 1.2, 4)).toBeCloseTo(0.85);
    expect(swellFactor(lubina, 1.2, 14)).toBeCloseTo(0.9);
    expect(swellFactor(lubina, 1.2, null)).toBeCloseTo(0.85);
    expect(swellFactor(lubina, null, 9)).toBeNull();
  });
  it('does not punish a flat sea where the profile has no minimum', () => {
    expect(swellFactor(speciesProfile('calamar'), 0, 8)).toBe(1);
  });
});

describe('8 wind', () => {
  it('is comfortable up to the ideal speed and poor at the limit', () => {
    expect(windFactor(lubina, 5, null)).toBe(1);
    expect(windFactor(lubina, 15, null)).toBeCloseTo(0.1);
    expect(windFactor(lubina, null, 1)).toBeNull();
  });
  it('uses the direction against the shore', () => {
    expect([1, 0, -1].map((r) => windFactor(lubina, 5, r))).toEqual([1, 0.9, 0.8]);
    expect(windFactor(speciesProfile('calamar'), 2, -1)).toBe(1);
  });
});

describe('9 light', () => {
  it('has one value for night, dawn, day and dusk', () => {
    expect(lightFactor(congrio, -20, true, 0)).toBe(1);
    expect(lightFactor(congrio, 0, true, 0)).toBeCloseTo(0.4);
    expect(lightFactor(congrio, 0, false, 0)).toBeCloseTo(0.8);
    expect(lightFactor(congrio, 40, true, 0)).toBeCloseTo(0.1);
  });
  it('changes without steps', () => {
    for (const p of all) {
      const curve = steps(-20, 20, 400).map((a) => lightFactor(p, a, false, 50));
      curve.slice(1).forEach((v, i) => expect(Math.abs(v - curve[i]!)).toBeLessThan(0.03));
    }
  });
  it('lets cloud help by day only where twilight is better', () => {
    const { dawn, day, dusk } = lubina.light.value;
    expect(lightFactor(lubina, 40, true, null)).toBeCloseTo(day);
    expect(lightFactor(lubina, 40, true, 100)).toBeCloseTo(day + 0.1 * (Math.max(dawn, dusk) - day));
    expect(lightFactor(maragota, 40, true, 100)).toBe(1);
  });
  it('an overcast noon keeps limiting the species of the night', () => {
    for (const profile of speciesConfig().species) {
      if (profile.light.value.day >= 0.3) continue;
      expect(lightFactor(profile, 23, true, 100), profile.id).toBeLessThan(0.3);
    }
  });
});

describe('10 pressure and moon', () => {
  it('stays between 0.7 and 1', () => {
    expect(pressureMoonFactor(0, 0, -30)).toBe(1);
    expect(pressureMoonFactor(-30, 0.5, -30)).toBeCloseTo(0.7);
    expect(pressureMoonFactor(6, 0.5, 30)).toBeCloseTo(0.925);
  });
  it('takes unknown pressure as the worst at night, and says nothing by day', () => {
    expect(pressureMoonFactor(null, 0.5, -30)).toBeCloseTo(0.7);
    expect(pressureMoonFactor(null, 0.5, 30)).toBeNull();
  });
});

describe('11 chlorophyll and fronts', () => {
  it('goes from 0.6 to 1, and counts a missing half as poor', () => {
    expect(chlorophyllFrontsFactor(0.1, null)).toBeCloseTo(0.6);
    expect(chlorophyllFrontsFactor(3, null)).toBeCloseTo(0.8);
    expect(chlorophyllFrontsFactor(3, 0)).toBeCloseTo(0.8);
    expect(chlorophyllFrontsFactor(null, 0.2)).toBeCloseTo(0.8);
    expect(chlorophyllFrontsFactor(25, null)).toBeNull();
    expect(chlorophyllFrontsFactor(null, null)).toBeNull();
  });
});

describe('12 season', () => {
  it('has the monthly value at mid-month and joins December to January', () => {
    expect(seasonFactor(lubina, parseInstant('2026-10-16T12:00Z'))).toBeCloseTo(0.95, 2);
    expect(seasonFactor(lubina, parseInstant('2027-01-01T00:00Z'))).toBeCloseTo((0.7 + 0.55) / 2, 2);
  });
});

describe('PROPERTY: every factor of every species stays between 0 and 1', () => {
  it('over the whole range of its input', () => {
    const ok = (v: number | null) => v === null || (v >= 0 && v <= 1);
    const beds: readonly SeabedClass[] = ['mud', 'sand', 'muddySand', 'coarse', 'mixed', 'rock'];
    for (const p of all) {
      for (const x of steps(0, 1)) {
        const values = [
          temperatureFactor(p, x * 45 - 5, x * 8 - 4), tideFactor(p, tide(x, x * 3 - 1.5)), currentFactor(p, x * 4),
          depthFactor(p, x * 3000), swellFactor(p, x * 15, x * 25), windFactor(p, x * 50, x * 2 - 1),
          lightFactor(p, x * 180 - 90, x > 0.5, x * 100), pressureMoonFactor(x * 80 - 40, x, x * 180 - 90),
          chlorophyllFrontsFactor(x * 30, x), seasonFactor(p, parseInstant('2026-01-01T00:00Z')),
          seabedFactor(p, beds[Math.floor(x * 5)]!),
          structureFactor(p, structureGrade({ ...flat, slopeDeg: x * 12, reliefNearM: x * 60 - 30, headland: x })),
        ]; // prettier-ignore
        expect(values.every(ok), `${p.id} ${x} ${values.join(' ')}`).toBe(true);
      }
    }
  });
});
