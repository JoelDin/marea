/**
 * The twelve factors of section 5.3 of docs/ARCHITECTURE.md. Each is a pure function that answers "how suitable
 * is this for the species?" with 0 to 1, or null when its input is missing. Null is never replaced by a guess.
 *
 * What depends on the species comes from species.json. The shape constants in SHAPE are the same for all ten
 * species and are expert judgement: no published study gives any of these numbers.
 */
import {
  type FactorId,
  type HourInput,
  type ScoringConfig,
  type SeabedClass,
  type SpeciesProfile,
  type StructureKind,
  type UtcMs,
  clamp,
  ramp,
} from '@marea/shared';
import { scoringConfig } from '@marea/config';
import { DAY_ABOVE_DEG, NIGHT_BELOW_DEG, moonIllumination } from '@marea/astro';

/** Expert judgement, all of it. */
export const SHAPE = {
  /** A fall of sea temperature over 72 h: no effect up to `from`, all of it at `to` degrees. */
  cooling: { from: 0.5, to: 1.5, multiplier: 0.85 },
  /** Slack water takes 10 % off the tide curve; from `fullRate` metres per hour it takes nothing. */
  tideRate: { still: 0.9, fullRate: 0.8 },
  current: { atZero: 0.7, atLimit: 0.1 },
  depth: { atSurface: 0.3, atLimit: 0.1, limitTimesUseful: 3 },
  structure: { none: 0.45, headlandWithinM: 1000, reefNotOnRock: 0.7, bestShare: 0.75, grade: { slopeDeg: [0.8, 7], reefM: [1, 16], channelNearM: [1, 12], channelWideM: [2, 20] } },
  swell: { atMin: 0.25, atMax: 0.02, short: { s: 5, multiplier: 0.85 }, long: { s: 12, multiplier: 0.9 }, blendS: 1 },
  wind: { atLimit: 0.1, directionWithinM: 5000 },
  light: { blendDeg: 10, cloudShare: 0.1 },
  pressure: { fullChangeHpa: 12, effect: 0.15 },
  moon: { effect: 0.15 },
  water: { worst: 0.6, chlorophyll: [0.2, 2], cloudyAbove: 20, front: 0.15 },
} as const; // prettier-ignore

const mix = (a: number, b: number, x: number): number => a + (b - a) * x;

/** 0 at a, up to 1 at b, 1 until c, down to 0 at d. */
export const trap = (x: number, a: number, b: number, c: number, d: number): number =>
  x < b ? ramp(x, a, b) : x > c ? 1 - ramp(x, c, d) : 1;

/** 1. Water temperature in the preferred range, and whether it has just fallen. */
export function temperatureFactor(
  profile: SpeciesProfile,
  seaTemperatureC: number | null,
  trendC: number | null,
): number | null {
  if (seaTemperatureC === null) return null;
  const { tolerated, preferred } = profile.temperatureC;
  const { from, to, multiplier } = SHAPE.cooling;
  // Not knowing whether the water has just cooled is judged as if it had.
  const cooling = trendC === null ? multiplier : mix(1, multiplier, ramp(-trendC, from, to));
  return (
    trap(seaTemperatureC, tolerated.value[0], preferred.value[0], preferred.value[1], tolerated.value[1]) *
    cooling
  );
}

/** 2. Tide phase on a smooth curve through low, mid-flood, high and mid-ebb, and how fast the level moves. */
export function tideFactor(profile: SpeciesProfile, tide: HourInput['tide']): number | null {
  if (tide === null) return null;
  const { low, flood, high, ebb } = profile.tide.value;
  const points = [low, flood, high, ebb];
  const quarter = (((tide.cycle % 1) + 1) % 1) * 4;
  const i = Math.floor(quarter) % 4;
  const smooth = (1 - Math.cos(Math.PI * (quarter - Math.floor(quarter)))) / 2;
  const { still, fullRate } = SHAPE.tideRate;
  return (
    mix(points[i]!, points[(i + 1) % 4]!, smooth) * mix(still, 1, ramp(Math.abs(tide.rate), 0, fullRate))
  );
}

/** 3. Current speed. Too little water movement is a small loss; too much is a large one. */
export function currentFactor(profile: SpeciesProfile, currentMs: number | null): number | null {
  if (currentMs === null) return null;
  const [low, high, limit] = profile.currentMs.value;
  const { atZero, atLimit } = SHAPE.current;
  if (currentMs < low) return mix(atZero, 1, currentMs / low);
  return mix(1, atLimit, ramp(currentMs, high, limit));
}

/** 4. Water column now, metres. Deeper than useful falls with the logarithm: 30 to 40 m matters more than 80 to 90. */
export function depthFactor(profile: SpeciesProfile, depthNowM: number | null): number | null {
  if (depthNowM === null) return null;
  const [start, end] = profile.depthM.anglerUseful.value;
  const { atSurface, atLimit, limitTimesUseful } = SHAPE.depth;
  if (depthNowM < start) return mix(atSurface, 1, clamp(depthNowM / start, 0, 1));
  if (depthNowM <= end) return 1;
  const limit = Math.min(profile.depthM.total.value[1], limitTimesUseful * end);
  return limit <= end ? atLimit : mix(1, atLimit, ramp(Math.log(depthNowM), Math.log(end), Math.log(limit)));
}

interface Relief {
  readonly slopeDeg: number | null;
  readonly reliefNearM: number | null;
  readonly reliefWideM: number | null;
  readonly headland: number | null;
  readonly seabed: SeabedClass;
  readonly shoreDistanceM: number;
}
/** How marked each kind of structure is here, 0 to 1, the same for every species. */
export function structureStrength(g: Relief): Readonly<Record<StructureKind, number | null>> {
  const near = g.reliefNearM;
  const wide = g.reliefWideM;
  const hollows = [
    near === null ? null : ramp(-near, 1.1, 2.2),
    wide === null ? null : ramp(-wide, 2.8, 5.6),
  ].filter((v) => v !== null);
  return {
    dropOff: g.slopeDeg === null ? null : ramp(g.slopeDeg, 0.6, 2.7),
    reef: near === null ? null : ramp(near, 1, 3) * (g.seabed === 'rock' ? 1 : SHAPE.structure.reefNotOnRock),
    channel: hollows.length ? Math.max(...hollows) : null,
    headland: g.shoreDistanceM > SHAPE.structure.headlandWithinM ? 0 : g.headland,
  };
}

/**
 * The same four kinds, graded for the index. The ramps above answer "is there one?" and are full at a third of
 * the real spots, which then tied. These end beyond the 95th percentile of the committed spots, so a marked reef
 * counts for more than a slight one. That more relief is better is expert judgement.
 */
export function structureGrade(g: Relief): Readonly<Record<StructureKind, number | null>> {
  const near = g.reliefNearM;
  const wide = g.reliefWideM;
  const strength = structureStrength(g);
  return {
    dropOff: g.slopeDeg === null ? null : ramp(g.slopeDeg, ...SHAPE.structure.grade.slopeDeg),
    reef:
      near === null
        ? null
        : ramp(near, ...SHAPE.structure.grade.reefM) *
          (g.seabed === 'rock' ? 1 : SHAPE.structure.reefNotOnRock),
    channel:
      strength.channel === null
        ? null
        : Math.max(
            near === null ? 0 : ramp(-near, ...SHAPE.structure.grade.channelNearM),
            wide === null ? 0 : ramp(-wide, ...SHAPE.structure.grade.channelWideM),
          ),
    headland: strength.headland,
  };
}

/**
 * 5. Structure this species uses, from `structureGrade`: mostly the best kind, and a quarter for a second one,
 * because a reef beside a drop-off offers more than either. Missing without any relief data.
 */
export function structureFactor(
  profile: SpeciesProfile,
  grade: Readonly<Record<StructureKind, number | null>>,
): number | null {
  if (grade.dropOff === null && grade.reef === null && grade.channel === null) return null;
  const affinity = profile.structure.value;
  let best = 0;
  let second = 0;
  for (const kind of ['dropOff', 'reef', 'channel', 'headland'] as const) {
    const v = affinity[kind] * (grade[kind] ?? 0);
    if (v > best) [second, best] = [best, v];
    else if (v > second) second = v;
  }
  const { none, bestShare } = SHAPE.structure;
  return mix(none, 1, bestShare * best + (1 - bestShare) * second);
}

/** 6. Table by class of seabed. */
export const seabedFactor = (profile: SpeciesProfile, seabed: SeabedClass): number | null =>
  seabed === 'unknown' ? null : profile.seabed.value[seabed];

/**
 * 7. Significant height of the whole sea. Some species want whitewater, so a flat sea can be as poor as a rough
 * one. A short chop and a long swell each take a little off.
 */
export function swellFactor(
  profile: SpeciesProfile,
  waveHeightM: number | null,
  periodS: number | null,
): number | null {
  if (waveHeightM === null) return null;
  const { min, idealLow, idealHigh, max } = profile.swellHsM.value;
  const { atMin, atMax, short, long, blendS } = SHAPE.swell;
  const height =
    waveHeightM < idealLow
      ? mix(atMin, 1, ramp(waveHeightM, min, idealLow))
      : mix(1, atMax, ramp(waveHeightM, idealHigh, max));
  if (periodS === null) return height * Math.min(short.multiplier, long.multiplier);
  const half = blendS / 2;
  return (
    height *
    mix(short.multiplier, 1, ramp(periodS, short.s - half, short.s + half)) *
    mix(1, long.multiplier, ramp(periodS, long.s - half, long.s + half))
  );
}

/** Wind speed alone; the kernel reads it from a table. */
export function windSpeedPart(profile: SpeciesProfile, windMs: number): number {
  const { idealMaxMs, limitMs } = profile.wind.value;
  return mix(1, SHAPE.wind.atLimit, ramp(windMs, idealMaxMs, limitMs));
}
/** Direction alone. `onshore` is +1 from sea to land, -1 from land to sea, null where the shore does not matter. */
export function windDirectionPart(profile: SpeciesProfile, onshore: number | null): number {
  if (onshore === null) return 1;
  const w = profile.wind.value;
  return onshore >= 0 ? mix(w.cross, w.onshore, onshore) : mix(w.cross, w.offshore, -onshore);
}
/** 8. Wind: comfortable speed, and near the coast its direction against the shore. */
export const windFactor = (
  profile: SpeciesProfile,
  windMs: number | null,
  onshore: number | null,
): number | null =>
  windMs === null ? null : windSpeedPart(profile, windMs) * windDirectionPart(profile, onshore);

/** 1 in full night, 0 above it, over the same ten degrees as the light curve. */
export const nightShare = (sunAltitudeDeg: number): number =>
  1 -
  ramp(
    sunAltitudeDeg,
    NIGHT_BELOW_DEG - SHAPE.light.blendDeg / 2,
    NIGHT_BELOW_DEG + SHAPE.light.blendDeg / 2,
  );

/** 9. Light. Cloud brings the day part of the way to the better twilight, for species that prefer it. */
export function lightFactor(
  profile: SpeciesProfile,
  sunAltitudeDeg: number,
  rising: boolean,
  cloudCoverPct: number | null,
): number {
  const { dawn, day, dusk, night } = profile.light.value;
  const { blendDeg, cloudShare } = SHAPE.light;
  const cloudy = (cloudShare * clamp(cloudCoverPct ?? 0, 0, 100)) / 100;
  const lifted = day + cloudy * Math.max(0, Math.max(dawn, dusk) - day);
  // Cloud never turns a species of the night into one of midday: the day keeps limiting it.
  const { threshold } = scoringConfig().limiter;
  const daylight = day < threshold ? Math.min(lifted, day + (threshold - day) / 4) : lifted;
  const twilight = rising ? dawn : dusk;
  const half = blendDeg / 2;
  return sunAltitudeDeg < 0
    ? mix(twilight, night, nightShare(sunAltitudeDeg))
    : mix(twilight, daylight, ramp(sunAltitudeDeg, DAY_ABOVE_DEG - half, DAY_ABOVE_DEG + half));
}

/**
 * 10. Pressure change over 24 h and moonlight. The evidence is weak, so together they never go under 0.7. By day
 * without pressure there is nothing to say, so it is missing.
 */
export function pressureMoonFactor(
  pressureTrendHpa: number | null,
  moonPhase: number,
  sunAltitudeDeg: number,
): number | null {
  const night = nightShare(sunAltitudeDeg);
  if (pressureTrendHpa === null && night === 0) return null;
  const { fullChangeHpa, effect } = SHAPE.pressure;
  const pressure =
    pressureTrendHpa === null ? effect : effect * ramp(Math.abs(pressureTrendHpa), 0, fullChangeHpa);
  return 1 - pressure - SHAPE.moon.effect * moonIllumination(moonPhase) * night;
}

/** 11. Food chain signals: chlorophyll (mg/m3) and the steepest temperature change nearby (°C per km). */
export function chlorophyllFrontsFactor(
  chlorophyll: number | null,
  temperatureFront: number | null,
): number | null {
  const { worst, chlorophyll: range, cloudyAbove, front } = SHAPE.water;
  const parts: number[] = [];
  // Very high values are mud or a coastal pixel, not plankton.
  if (chlorophyll !== null && chlorophyll > 0 && chlorophyll <= cloudyAbove) {
    parts.push(mix(worst, 1, ramp(Math.log(chlorophyll), Math.log(range[0]), Math.log(range[1]))));
  }
  if (temperatureFront !== null) parts.push(mix(worst, 1, ramp(temperatureFront, 0, front)));
  if (parts.length === 0) return null;
  // The half that is missing counts as poor, never as good as the other.
  return ((parts[0] ?? worst) + (parts[1] ?? worst)) / 2;
}

/** 12. Time of year: monthly values at mid-month, straight lines between them. */
export function seasonFactor(profile: SpeciesProfile, t: UtcMs): number {
  const d = new Date(t);
  const month = d.getUTCMonth();
  const days = new Date(Date.UTC(d.getUTCFullYear(), month + 1, 0)).getUTCDate();
  const position = month + (d.getUTCDate() - 1 + d.getUTCHours() / 24) / days - 0.5;
  const before = Math.floor(position);
  const values = profile.season.value;
  return mix(values[(before + 12) % 12]!, values[(before + 1) % 12]!, position - before);
}

/**
 * What a missing factor counts as in the index: the worst it could be for this species. Leaving it out would
 * raise the index whenever the hidden value was a poor one. null for those that block the recommendation when
 * they are missing, whose index stays as a rough figure.
 */
export function worstCase(profile: SpeciesProfile, factor: FactorId, config: ScoringConfig): number | null {
  switch (factor) {
    case 'tide': {
      const { low, flood, high, ebb } = profile.tide.value;
      return Math.min(low, flood, high, ebb) * SHAPE.tideRate.still;
    }
    case 'current':
      return Math.min(SHAPE.current.atZero, SHAPE.current.atLimit);
    case 'structure':
      return SHAPE.structure.none;
    case 'wind': {
      const { onshore, cross, offshore } = profile.wind.value;
      return SHAPE.wind.atLimit * Math.min(1, onshore, cross, offshore);
    }
    case 'pressureMoon':
      return 1 - SHAPE.pressure.effect - SHAPE.moon.effect;
    case 'chlorophyllFronts':
      return SHAPE.water.worst;
    case 'seabed': {
      const least = Math.min(...Object.values(profile.seabed.value));
      return least < config.limiter.threshold ? null : least;
    }
    case 'temperature':
    case 'depth':
    case 'swell':
    case 'light':
    case 'season':
      return null;
  }
}
