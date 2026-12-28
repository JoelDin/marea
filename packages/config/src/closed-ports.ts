import { type LatLon, distanceKm, parseOrThrow, z, zLat, zLon } from '@marea/shared';
import json from '../data/closed-ports.json' with { type: 'json' };
import { lazy } from './lazy.ts';

export interface ClosedPort extends LatLon {
  readonly name: string;
}
const zClosedPorts = z.object({
  radiusM: z.number(),
  ports: z.array(z.object({ name: z.string(), lat: zLat, lon: zLon })),
});
const read = lazy(() => parseOrThrow(zClosedPorts, json, 'closed-ports.json'));

/** Harbours where Portos de Galicia allows no recreational fishing. */
export const closedPorts = (): readonly ClosedPort[] => read().ports;
/** The one this place belongs to, if any. We have a point for each and not its limits, so the distance decides. */
export const closedPortAt = (p: LatLon): ClosedPort | null =>
  closedPorts().find((c) => distanceKm(c, p) * 1000 <= read().radiusM) ?? null;
