import {
  type Confidence,
  type ConfidenceCause,
  type FactorId,
  type GroundInput,
  type MessageRef,
  type QualityInput,
  type ScoringConfig,
  type SpeciesProfile,
  msg,
  ramp,
} from '@marea/shared';

/**
 * Depth from GEBCO: a far coarser grid than EMODnet. The schema of scoring.json has no field for it.
 * Expert judgement, from section 5.5 of docs/ARCHITECTURE.md.
 */
const GEBCO_MULTIPLIER = 0.85;
const fall = (x: number, from: number, to: number, floor: number): number =>
  1 - (1 - floor) * ramp(x, from, to);

/** Causes under this multiplier are told to the user. */
const TELL_BELOW = 0.95;

type Multipliers = Record<ConfidenceCause, number>;

/** Everything that does not change from hour to hour. */
export function placeMultipliers(
  ground: Pick<GroundInput, 'exposure' | 'smoothedSeafloor' | 'depthSource' | 'maskFromDepth'>,
  q: Omit<QualityInput, 'horizonHours'>,
  config: ScoringConfig,
): Omit<Multipliers, 'missingInputs' | 'longHorizon' | 'speciesProfile'> {
  const c = config.confidence;
  const { full, floorAt, floor } = c.oceanDistanceKm;
  return {
    oceanCellFar: q.oceanDistanceKm === null ? floor : fall(q.oceanDistanceKm, full, floorAt, floor),
    cellAcrossLand: q.cellAcrossLand ? c.acrossLandMultiplier : 1,
    enclosedWater: ground.exposure < c.enclosedExposure ? c.enclosedMultiplier : 1,
    smoothedSeafloor:
      ground.depthSource === 'gebco'
        ? GEBCO_MULTIPLIER
        : ground.smoothedSeafloor || ground.maskFromDepth
          ? c.smoothedSeafloorMultiplier
          : 1,
    // Without any table the doubt is at least as large as with an approximate one.
    approximateTide: q.tideSource === 'port' ? 1 : c.approximateTideMultiplier,
    outsideGalicia: q.inGalicia ? 1 : c.outsideGaliciaMultiplier,
    oldForecast: fall(q.ageFraction, 0, 1, c.age.floor),
  };
}
export const horizonMultiplier = (hours: number, config: ScoringConfig): number => {
  const { fullHours, floorAtHours, floor } = config.confidence.horizon;
  return fall(hours, fullHours, floorAtHours, floor);
};
export const inputsMultiplier = (present: number, unknownLimits: number, config: ScoringConfig): number =>
  Math.min(1, present) * config.confidence.unknownLimitMultiplier ** unknownLimits;

export const confidenceBand = (value: number, config: ScoringConfig): Confidence['band'] =>
  value >= config.confidence.bands.high ? 'high' : value >= config.confidence.bands.medium ? 'medium' : 'low';

export function confidenceOf(
  ground: GroundInput,
  q: QualityInput,
  inputs: { readonly present: number; readonly unknownLimits: readonly FactorId[] },
  profile: SpeciesProfile,
  config: ScoringConfig,
): Confidence {
  const m: Multipliers = {
    missingInputs: inputsMultiplier(inputs.present, inputs.unknownLimits.length, config),
    ...placeMultipliers(ground, q, config),
    longHorizon: horizonMultiplier(q.horizonHours, config),
    speciesProfile: config.confidence.profile[profile.profileConfidence],
  };
  const message = (cause: ConfidenceCause): MessageRef => {
    switch (cause) {
      case 'missingInputs':
        return msg('confidence.cause.missingInputs', {
          share: { kind: 'percent', value: Math.round(100 * Math.min(1, inputs.present)) },
        });
      case 'oceanCellFar':
        return q.oceanDistanceKm === null
          ? msg('confidence.cause.oceanCellUnknown')
          : msg('confidence.cause.oceanCellFar', { distance: { kind: 'distance', value: q.oceanDistanceKm } });
      case 'longHorizon':
        return msg('confidence.cause.longHorizon', { hours: Math.round(q.horizonHours) });
      case 'approximateTide':
        return msg(
          q.tideSource === 'none' ? 'confidence.cause.missingTide' : 'confidence.cause.approximateTide',
        );
      case 'smoothedSeafloor':
        return msg(
          ground.depthSource === 'gebco' ? 'confidence.cause.coarseSeafloor' : 'confidence.cause.smoothedSeafloor',
        );
      case 'cellAcrossLand':
      case 'enclosedWater':
      case 'outsideGalicia':
      case 'oldForecast':
      case 'speciesProfile':
        return msg(`confidence.cause.${cause}`);
    }
  }; // prettier-ignore
  const entries = Object.entries(m) as [ConfidenceCause, number][];
  const value = Math.round(100 * entries.reduce((product, [, x]) => product * x, 1));
  return {
    value,
    band: confidenceBand(value, config),
    causes: entries
      .filter(([, x]) => x < TELL_BELOW)
      .sort((a, b) => a[1] - b[1])
      .map(([cause, multiplier]) => ({ cause, multiplier, message: message(cause) })),
  };
}
