import { lightPhase } from '@marea/astro';
import { scoringConfig, speciesConfig } from '@marea/config';
import { type SnapshotOf } from '../contracts.ts';

/** Both files change the index, so both count: scoring version x 1000 + species version. */
const scoringVersion = () => scoringConfig().version * 1000 + speciesConfig().version;

export const snapshotOf: SnapshotOf = (hour, forecast) => {
  const { shown, input } = hour;
  const result = hour.verdicts[0]?.result;
  const scored = result?.kind === 'scored' ? result : null;
  const fetched = Object.values(forecast.provenance).flatMap((p) => (p ? [p.fetchedAt] : []));
  return {
    t: hour.t,
    // The oldest of the groups in use: the snapshot is no newer than that.
    forecastFetchedAt: fetched.length ? fetched.reduce((a, b) => (b < a ? b : a)) : null,
    scoringVersion: scoringVersion(),
    // A veto is a rule, not a measure of how good the hour was.
    score: scored?.score ?? null,
    confidence: scored?.confidence.value ?? null,
    factors: Object.fromEntries((scored?.factors ?? []).map((f) => [f.id, f.suitability])),
    seaTemperatureC: shown.seaTemperatureC,
    currentMs: shown.currentMs,
    currentTowards: shown.currentTowards,
    waveHeightM: shown.waveHeightM,
    wavePeriodS: shown.wavePeriodS,
    waveFrom: shown.waveFrom,
    windMs: shown.windMs,
    windFrom: shown.windFrom,
    pressureHpa: shown.pressureHpa,
    cloudCover: shown.cloudCover,
    depthLatM: forecast.ground.depth,
    // Above mean sea level is another scale: better unknown than mixed with heights above the chart's zero.
    tideHeightM: input.tide?.level.datum === 'lat' ? input.tide.level.height : null,
    tidePhase: input.tide?.phase ?? null,
    coefficient: input.coefficient?.value ?? null,
    lightPhase: lightPhase(input.sunAltitudeDeg, input.sunRising),
    moonPhase: input.moonPhase,
    origin: forecast.origin,
  };
};
