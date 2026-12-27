import { type ScoringApi, notImplemented } from '@marea/shared';

export { orderSpecies } from './orderSpecies.ts';
// Frozen names and types. Replace each body; do not change the signatures.
export const scorePlace: ScoringApi['scorePlace'] = notImplemented('scoring.scorePlace');
export const findWindows: ScoringApi['findWindows'] = notImplemented('scoring.findWindows');
export const rankSpots: ScoringApi['rankSpots'] = notImplemented('scoring.rankSpots');
export const homeAnswer: ScoringApi['homeAnswer'] = notImplemented('scoring.homeAnswer');
export const structureStrength: ScoringApi['structureStrength'] = notImplemented('scoring.structureStrength');
