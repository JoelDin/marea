import { type SafetyConfig, parseOrThrow, zSafetyConfig } from '@marea/shared';
import json from '../data/safety.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const safetyConfig: () => SafetyConfig = lazy(() => parseOrThrow(zSafetyConfig, json, 'safety.json'));
