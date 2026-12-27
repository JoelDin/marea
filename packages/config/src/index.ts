import {
  type Regulation,
  type SafetyConfig,
  type ScoringConfig,
  type SpeciesConfig,
  type SpeciesId,
  type SpeciesProfile,
  type TidePort,
  type ZonesConfig,
  parseOrThrow,
  zRegulationsConfig,
  zSafetyConfig,
  zScoringConfig,
  zSpeciesConfig,
  zTidePortsConfig,
  zZonesConfig,
} from '@marea/shared';
import regulationsJson from '../data/regulations.json' with { type: 'json' };
import safetyJson from '../data/safety.json' with { type: 'json' };
import scoringJson from '../data/scoring.json' with { type: 'json' };
import speciesJson from '../data/species.json' with { type: 'json' };
import tidePortsJson from '../data/tide-ports.json' with { type: 'json' };
import zonesJson from '../data/zones.json' with { type: 'json' };

/**
 * Configuration is read and checked on first use, so a page that needs only one file does not pay for all.
 * A broken file stops the app with the exact path of the mistake: it never runs on half-valid numbers.
 */
function lazy<T>(read: () => T): () => T {
  let value: { readonly v: T } | undefined;
  return () => (value ??= { v: read() }).v;
}

export const speciesConfig: () => SpeciesConfig = lazy(() =>
  parseOrThrow(zSpeciesConfig, speciesJson, 'species.json'),
);
export const scoringConfig: () => ScoringConfig = lazy(() =>
  parseOrThrow(zScoringConfig, scoringJson, 'scoring.json'),
);
export const safetyConfig: () => SafetyConfig = lazy(() =>
  parseOrThrow(zSafetyConfig, safetyJson, 'safety.json'),
);
export const tidePorts: () => readonly TidePort[] = lazy(
  () => parseOrThrow(zTidePortsConfig, tidePortsJson, 'tide-ports.json').ports,
);
export const regulations: () => readonly Regulation[] = lazy(
  () => parseOrThrow(zRegulationsConfig, regulationsJson, 'regulations.json').regulations,
);
export const zones: () => ZonesConfig = lazy(() => parseOrThrow(zZonesConfig, zonesJson, 'zones.json'));

export function speciesProfile(id: SpeciesId): SpeciesProfile {
  return speciesConfig().species.find((s) => s.id === id)!;
}
/** Rules for one species plus those for every species. */
export const regulationsFor = (id: SpeciesId): readonly Regulation[] =>
  regulations().filter((r) => r.speciesId === null || r.speciesId === id);
