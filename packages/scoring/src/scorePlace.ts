import { safetyConfig, scoringConfig, speciesProfile } from '@marea/config';
import {
  type FactorId,
  type FactorResult,
  type FishingMode,
  type GroundInput,
  type HourInput,
  type ScoreResult,
  type ScoringApi,
  type ScoringConfig,
  type SpeciesId,
  type SpeciesProfile,
  type VetoReason,
  FACTOR_IDS,
  utcMs,
  vectorSpeed,
  waterDepth,
} from '@marea/shared';
import { blendHours, blendTideHeight, blendWind, onshoreAt } from './blend.ts';
import { type Suitabilities, combine } from './combine.ts';
import { confidenceOf } from './confidence.ts';
import { FAVOURS_FROM, HURTS_TO, type Facts, explain, explainVeto, valueMessage } from './explain.ts';
import {
  chlorophyllFrontsFactor, currentFactor, depthFactor, lightFactor, pressureMoonFactor, seabedFactor, seasonFactor,
  structureFactor, structureGrade, swellFactor, temperatureFactor, tideFactor, windFactor,
} from './factors.ts'; // prettier-ignore

/**
 * Without a tide table, water this shallow at chart datum may be dry: the lowest tides reach a little under zero.
 * Expert judgement, metres.
 */
export const MAYBE_DRY_M = 0.5;
/** Highest tides over chart datum in Galicia, metres. Without a table the water may stand anywhere up to here. */
export const HIGHEST_TIDE_M = 4.5;

/** The eight factors that belong to a model node. */
export const nodeFactors = (p: SpeciesProfile, h: HourInput): Suitabilities => ({
  temperature: temperatureFactor(p, h.seaTemperatureC, h.seaTemperatureTrendC),
  tide: tideFactor(p, h.tide),
  current: currentFactor(p, h.currentMs),
  swell: swellFactor(p, h.waveHeightM, h.wavePeriodS),
  light: lightFactor(p, h.sunAltitudeDeg, h.sunRising, h.cloudCover),
  pressureMoon: pressureMoonFactor(h.pressureTrendHpa, h.moonPhase, h.sunAltitudeDeg),
  chlorophyllFronts: chlorophyllFrontsFactor(h.chlorophyll, h.temperatureFront),
  season: seasonFactor(p, h.t),
});

/**
 * Behind a breakwater the model only has the wave of the open sea, which is not the one in there. It still decides
 * the safety. In the index it does not count, neither for nor against, and the confidence is lower for it.
 */
export const isSheltered = (exposure: number, mode: FishingMode): boolean =>
  mode === 'shore' && exposure <= safetyConfig().shelteredUpTo;
export const withoutSwell = (f: Suitabilities): Suitabilities =>
  Object.fromEntries(Object.entries(f).filter(([id]) => id !== 'swell'));

/**
 * Reasons that do not change with the hour or the species, before and after the two that do. The first of
 * VETO_REASONS that applies is the one reported.
 */
export const firstVeto = (g: GroundInput): VetoReason | null =>
  g.state === 'land'
    ? 'land'
    : g.zone === 'closed'
      ? 'closedZone'
      : g.zone === 'margin'
        ? 'closedZoneMargin'
        : null;
/** Zones closed for this species only, such as octopus inside the rías. */
export const speciesVeto = (g: GroundInput, id: SpeciesId): VetoReason | null => {
  const zone = g.speciesZone?.[id];
  return zone === 'closed' ? 'closedZone' : zone === 'margin' ? 'closedZoneMargin' : null;
};
export const lastVeto = (g: GroundInput, hasNodes: boolean, config: ScoringConfig): VetoReason | null =>
  g.shoreDistanceM > config.maxOffshoreKm * 1000
    ? 'tooFarOffshore'
    : !hasNodes
      ? 'noOceanModel'
      : g.depth === null
        ? 'noDepth'
        : null;
/** Against the depth at chart datum, so that the tide, known or not, never changes the answer. */
export const isTooDeep = (g: GroundInput, p: SpeciesProfile): boolean =>
  g.depth !== null && g.depth > p.depthM.total.value[1];
export const isOutOfReach = (g: GroundInput, mode: FishingMode, config: ScoringConfig): boolean =>
  mode === 'shore' && g.shoreDistanceM > config.shoreReachM;

/** Suitability between nodes: the value whose logarithm is the blended one, as in the index. */
function blendedSuitability(
  id: FactorId,
  nodes: readonly { readonly weight: number; readonly factors: Suitabilities }[],
  ground: Suitabilities,
  floor: number,
): { readonly value: number | null; readonly present: number } {
  const own = ground[id];
  if (own !== undefined) return { value: own, present: own === null ? 0 : 1 };
  let log = 0;
  let present = 0;
  for (const n of nodes) {
    const v = n.factors[id];
    if (v === null || v === undefined) continue;
    log += n.weight * Math.log(Math.max(v, floor));
    present += n.weight;
  }
  if (present <= 0) return { value: null, present: 0 };
  const value = Math.exp(log / present);
  // The floor only keeps logarithms finite: a factor that is zero is shown as zero.
  return { value: value <= floor * 1.000001 ? 0 : Math.min(1, value), present };
}

/**
 * The readable definition of the index for one place, hour and species. kernel.ts is a faster version for whole
 * maps and must give the same numbers.
 */
export const scorePlace: ScoringApi['scorePlace'] = (place, species, mode): ScoreResult => {
  const config = scoringConfig();
  const profile = speciesProfile(species);
  const { ground, quality } = place;
  const total = place.nodes.reduce((sum, n) => sum + Math.max(0, n.weight), 0);
  const nodes = place.nodes
    .filter((n) => n.weight > 0)
    .map((n) => ({ weight: n.weight / total, hour: n.hour }));
  const t = nodes[0]?.hour.t ?? place.nodes[0]?.hour.t ?? utcMs(0);
  const tide = blendTideHeight(nodes);
  const depthNow = ground.depth === null ? null : ground.depth + tide.height;

  const veto =
    firstVeto(ground) ??
    speciesVeto(ground, species) ??
    (depthNow !== null && depthNow <= 0 ? 'dryNow' : null) ??
    (isTooDeep(ground, profile) ? 'tooDeep' : null) ??
    lastVeto(ground, nodes.length > 0, config);
  if (veto !== null || depthNow === null) {
    const reason = veto ?? 'noDepth';
    return { kind: 'vetoed', t, species, score: 0, veto: reason, explanation: explainVeto(reason, profile) };
  }

  const wind = blendWind(nodes);
  const onshore = wind && onshoreAt(ground, wind);
  const sheltered = isSheltered(ground.exposure, mode);
  const judged = nodes.map(({ weight, hour }) => {
    const all = nodeFactors(profile, hour);
    return { weight, factors: sheltered ? withoutSwell(all) : all };
  });
  const own: Suitabilities = {
    // Without a tide table, the worse of low and high water. The curve has one top, so the ends are the worst.
    depth: tide.missing
      ? Math.min(depthFactor(profile, depthNow)!, depthFactor(profile, ground.depth! + HIGHEST_TIDE_M)!)
      : depthFactor(profile, depthNow),
    structure: structureFactor(profile, structureGrade(ground)),
    seabed: seabedFactor(profile, ground.seabed),
    wind: windFactor(profile, wind && vectorSpeed(wind), onshore),
  };
  const combined = combine(judged, own, profile, config);
  // The table of a port can end before the week does: those hours have no tide.
  const hourQuality =
    tide.missing && quality.tideSource === 'port' ? { ...quality, tideSource: 'none' as const } : quality;
  // Not knowing the tide over very shallow ground is not knowing whether there is any water.
  const maybeDry = tide.missing && ground.depth! <= MAYBE_DRY_M;
  const unknownLimits = FACTOR_IDS.filter(
    (f) => combined.unknownLimits.includes(f) || (f === 'depth' && maybeDry),
  );

  const facts: Facts = { profile, ground, hour: blendHours(nodes), depthNowM: depthNow, onshore, sheltered };
  const factors = FACTOR_IDS.map((id): FactorResult => {
    const { value, present } = blendedSuitability(id, judged, own, config.factorFloor);
    return {
      id,
      suitability: value,
      weight: combined.present > 0 ? (present * profile.weights.value[id]) / combined.present : 0,
      pointsLost: combined.pointsLost[id],
      limiting: combined.limiting.includes(id),
      effect: value === null ? 'missing' : value >= FAVOURS_FROM ? 'favours' : value <= HURTS_TO ? 'hurts' : 'neutral',
      value: valueMessage(id, facts, value),
    }; // prettier-ignore
  });
  return {
    kind: 'scored',
    t,
    species,
    score: combined.score,
    factors,
    unknownLimits,
    confidence: confidenceOf(
      ground,
      hourQuality,
      { present: combined.present, unknownLimits },
      profile,
      config,
    ),
    depthNow: waterDepth(depthNow),
    outOfReach: isOutOfReach(ground, mode, config),
    explanation: explain(factors, facts),
  };
};
