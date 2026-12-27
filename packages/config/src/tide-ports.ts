import { type TidePort, parseOrThrow, zTidePortsConfig } from '@marea/shared';
import json from '../data/tide-ports.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export const tidePorts: () => readonly TidePort[] = lazy(
  () => parseOrThrow(zTidePortsConfig, json, 'tide-ports.json').ports,
);
