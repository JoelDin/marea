import { type DistanceOrigin, type ScoreQuery, type UtcMs } from '@marea/shared';
import { type AppState } from '../contracts.ts';

/** Where "a 12 km" starts. The screen names the place it uses. */
export const distanceOrigin = (s: Pick<AppState, 'userLocation' | 'openingPoint'>): DistanceOrigin =>
  s.userLocation ? { kind: 'user', point: s.userLocation } : { kind: 'mapAtOpening', point: s.openingPoint };

/** The one way to build a query, so map, sheet and lists always ask the same question. */
export const scoreQuery = (s: Pick<AppState, 'settings' | 'now'>): ScoreQuery => ({
  species: s.settings.species,
  mode: s.settings.mode ?? 'shore',
  methods: s.settings.methods,
  now: s.now,
});

/** Not null when the hour on screen is not the one a shared link asked for. The screen must say it. */
export const linkNotice = (
  s: Pick<AppState, 'linkTime' | 'time'>,
): { readonly asked: UtcMs; readonly status: 'past' | 'beyondHorizon' } | null =>
  s.linkTime === null || s.linkTime === s.time
    ? null
    : { asked: s.linkTime, status: s.linkTime < s.time ? 'past' : 'beyondHorizon' };
