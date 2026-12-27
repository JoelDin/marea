import {
  type CivilDate,
  type ForecastTile,
  type ForecastTileId,
  type ModelNode,
  type TideSeries,
  type UtcMs,
  DAY,
  distanceKm,
  forecastTileBounds,
  nodeCentre,
  parseWith,
  utcMs,
  zTideSeries,
} from '@marea/shared';

/** Days of one request, the most the server allows. Two of them make the saved copy. */
export const PAGE_DAYS = 31;
/** The temperature trend and the past hours of the day are drawn too. */
export const DAYS_BACK = 3;
/** A copy that ends sooner than this is asked for again, however new it is. */
const DAYS_AHEAD = 9;

export const utcDay = (t: UtcMs, plusDays = 0): CivilDate =>
  new Date(Math.floor(t / DAY) * DAY + plusDays * DAY).toISOString().slice(0, 10) as CivilDate;

/** Two pages of the same table as one series. When they do not fit together, the first alone. */
export function mergeTides(a: TideSeries, b: TideSeries): TideSeries {
  const same = a.source.kind === 'port' && b.source.kind === 'port' && a.source.portId === b.source.portId;
  // A hole in between would be drawn as one very long tide.
  if (!same || a.datum !== b.datum || b.from > a.to) return a;
  const end = a.turns.at(-1)?.t ?? -Infinity;
  const r = parseWith(zTideSeries, {
    ...a,
    turns: [...a.turns, ...b.turns.filter((x) => x.t > end)],
    to: Math.max(a.to, b.to),
    fetchedAt: Math.min(a.fetchedAt, b.fetchedAt),
  });
  return r.ok ? r.value : a;
}

export const coversNow = (s: TideSeries, now: UtcMs): boolean => s.from <= now && now < s.to;
export const coversWeek = (s: TideSeries, now: UtcMs): boolean =>
  coversNow(s, now) && s.to >= utcMs(now + DAYS_AHEAD * DAY - DAY);

/** One model series serves a whole tile: that of the sea node nearest to its centre. null = no sea in it. */
export function tideNode(tile: ForecastTile, id: ForecastTileId): ModelNode | null {
  const b = forecastTileBounds(id);
  if (!b) return null;
  const centre = { lat: (b.north + b.south) / 2, lon: (b.east + b.west) / 2 };
  let best: ModelNode | null = null;
  let km = Infinity;
  tile.header.nodes.forEach((n, i) => {
    const source = tile.header.groups.ocean.sources[i];
    const d = distanceKm(centre, nodeCentre(n));
    if (source && d < km) [best, km] = [n, d];
  });
  return best;
}
