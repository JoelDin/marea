import { type Regulation, type SpeciesId, parseOrThrow, zRegulationsConfig } from '@marea/shared';
import json from '../data/regulations.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const regulations: () => readonly Regulation[] = lazy(
  () => parseOrThrow(zRegulationsConfig, json, 'regulations.json').regulations,
);

/** Rules for one species plus those for every species. */
export const regulationsFor = (id: SpeciesId): readonly Regulation[] =>
  regulations().filter((r) => r.speciesId === null || r.speciesId === id);
