import {
  type SpeciesConfig,
  type SpeciesId,
  type SpeciesProfile,
  parseOrThrow,
  zSpeciesConfig,
} from '@marea/shared';
import json from '../data/species.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const speciesConfig: () => SpeciesConfig = lazy(() =>
  parseOrThrow(zSpeciesConfig, json, 'species.json'),
);

export function speciesProfile(id: SpeciesId): SpeciesProfile {
  return speciesConfig().species.find((s) => s.id === id)!;
}
