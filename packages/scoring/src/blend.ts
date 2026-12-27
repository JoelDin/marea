import {
  type GroundInput,
  type HourInput,
  type Vector,
  clamp,
  onshoreRatio,
  towardsToFrom,
  vectorDirection,
  vectorSpeed,
  windVector,
} from '@marea/shared';
import { SHAPE } from './factors.ts';

export interface WeightedHour {
  readonly weight: number;
  readonly hour: HourInput;
}

/** Weighted mean over the nodes that have the value. null when none has it. */
function mean(
  nodes: readonly WeightedHour[],
  get: (h: HourInput) => number | null | undefined,
): number | null {
  let sum = 0;
  let weight = 0;
  for (const n of nodes) {
    const v = get(n.hour);
    if (v === null || v === undefined) continue;
    sum += n.weight * v;
    weight += n.weight;
  }
  return weight > 0 ? sum / weight : null;
}

/** Air motion between nodes. Directions are only ever averaged as vectors. */
export function blendWind(nodes: readonly WeightedHour[]): Vector | null {
  const vectors = nodes.map(({ weight, hour }) => ({
    weight,
    v: hour.windMs === null || hour.windFrom === null ? null : windVector(hour.windMs, hour.windFrom),
  }));
  let u = 0;
  let v = 0;
  let weight = 0;
  for (const n of vectors) {
    if (n.v === null) continue;
    u += n.weight * n.v.u;
    v += n.weight * n.v.v;
    weight += n.weight;
  }
  return weight > 0 ? { u: u / weight, v: v / weight } : null;
}

/**
 * Water above LAT between nodes, metres. A series whose zero is not tied to LAT counts as 0: the depth is then
 * the one at chart datum, which is on the safe side.
 */
export function blendTideHeight(nodes: readonly WeightedHour[]): {
  readonly height: number;
  readonly missing: boolean;
} {
  const height = mean(nodes, (h) => h.tide && (h.tide.level.datum === 'lat' ? h.tide.level.height : 0));
  return { height: height ?? 0, missing: nodes.some((n) => n.hour.tide === null) };
}

/** Cosine between the wind and the way to land, or null beyond the distance where the shore matters. */
export function onshoreAt(
  ground: Pick<GroundInput, 'toShore' | 'shoreDistanceM'>,
  wind: Vector,
): number | null {
  const towards = vectorDirection(wind);
  if (ground.toShore === null || towards === null || ground.shoreDistanceM > SHAPE.wind.directionWithinM) {
    return null;
  }
  return clamp(onshoreRatio(towardsToFrom(towards), ground.toShore), -1, 1);
}

/**
 * The values between nodes, for the sentence and the breakdown. The index itself blends the factors, not these.
 * Moments of the clock (tide, sun, moon) are those of the heaviest node.
 */
export function blendHours(nodes: readonly WeightedHour[]): HourInput {
  const main = nodes.reduce((a, b) => (b.weight > a.weight ? b : a)).hour;
  const wind = blendWind(nodes);
  const windTowards = wind && vectorDirection(wind);
  const waveFrom = (() => {
    const parts = nodes.flatMap(({ weight, hour }) =>
      hour.waveFrom === null
        ? []
        : [{ weight, hour: { ...hour, windMs: hour.waveHeightM ?? 1, windFrom: hour.waveFrom } }],
    );
    const v = blendWind(parts);
    const towards = v && vectorDirection(v);
    return towards === null ? null : towardsToFrom(towards);
  })();
  return {
    t: main.t,
    seaTemperatureC: mean(nodes, (h) => h.seaTemperatureC),
    seaTemperatureTrendC: mean(nodes, (h) => h.seaTemperatureTrendC),
    currentMs: mean(nodes, (h) => h.currentMs),
    waveHeightM: mean(nodes, (h) => h.waveHeightM),
    wavePeriodS: mean(nodes, (h) => h.wavePeriodS),
    waveFrom,
    windMs: wind && vectorSpeed(wind),
    windFrom: windTowards === null ? null : towardsToFrom(windTowards),
    cloudCover: mean(nodes, (h) => h.cloudCover),
    pressureTrendHpa: mean(nodes, (h) => h.pressureTrendHpa),
    tide: main.tide ?? nodes.find((n) => n.hour.tide)?.hour.tide ?? null,
    coefficient: main.coefficient,
    sunAltitudeDeg: main.sunAltitudeDeg,
    sunRising: main.sunRising,
    moonPhase: main.moonPhase,
    chlorophyll: mean(nodes, (h) => h.chlorophyll),
    temperatureFront: mean(nodes, (h) => h.temperatureFront),
  };
}
