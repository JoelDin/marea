import { type RankedSpot, type Spot, type UtcMs } from '@marea/shared';
import { spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { type I18n } from '../contracts.ts';

/** Opens a spot with the hand on its best hour, so that every figure there is the one of the list. */
export function openSpot(spot: Spot, t: UtcMs, i18n: Pick<I18n, 't'>): void {
  const { openPanel, flyTo, setTime } = useApp.getState();
  const point = { lat: spot.lat, lon: spot.lon };
  setTime(t, false);
  flyTo(point);
  openPanel({ kind: 'place', point, name: spotName(spot, i18n) });
}
/** Hour the list proposes for a spot; the present one when no hour stands out. */
export const hourOf = (r: Pick<RankedSpot, 't' | 'search'>, now: UtcMs): UtcMs =>
  r.search.kind === 'windows' ? r.t : now;
