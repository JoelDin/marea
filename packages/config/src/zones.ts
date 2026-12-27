import { type ZonesConfig, parseOrThrow, zZonesConfig } from '@marea/shared';
import json from '../data/zones.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const zones: () => ZonesConfig = lazy(() => parseOrThrow(zZonesConfig, json, 'zones.json'));
