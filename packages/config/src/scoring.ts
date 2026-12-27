import { type ScoringConfig, parseOrThrow, zScoringConfig } from '@marea/shared';
import json from '../data/scoring.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const scoringConfig: () => ScoringConfig = lazy(() =>
  parseOrThrow(zScoringConfig, json, 'scoring.json'),
);
