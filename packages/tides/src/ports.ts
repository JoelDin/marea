import { tidePorts } from '@marea/config';
import { type TidePort, type TidesApi, GALICIA_BOUNDS, distanceKm, inBounds } from '@marea/shared';

export const nearestTidePort: TidesApi['nearestTidePort'] = (point) => {
  if (!inBounds(point, GALICIA_BOUNDS)) return null;
  let best: { readonly port: TidePort; readonly km: number } | null = null;
  for (const port of tidePorts()) {
    if (!port.selectable) continue;
    const km = distanceKm(point, port);
    if (!best || km < best.km) best = { port, km };
  }
  return best?.port ?? null;
};
