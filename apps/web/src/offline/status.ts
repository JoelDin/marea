/** What the interface may say about saved data: how old the forecast is and what still holds without a signal. */
import {
  type AgedData,
  type ForecastHeader,
  type FreshnessLevel,
  type LatLon,
  type MessageKey,
  type OfficialWarning,
  type TideSeries,
  type TideTurn,
  type UtcMs,
  type WarningsReport,
  FORECAST_GROUPS,
  FRESHNESS_LEVELS,
  freshnessOf,
  utcMs,
} from '@marea/shared';
import { warningsAt } from '@marea/safety';

export interface ForecastAge {
  readonly level: FreshnessLevel;
  /** Of the oldest part. An age is never made to look better than it is. */
  readonly fetchedAt: UtcMs;
  readonly ageMs: number;
}
/** Computed again with each tick: a level worked out when the data arrived grows old on the screen. */
export function forecastAge(groups: ForecastHeader['groups'], now: UtcMs): ForecastAge | null {
  let worst: ForecastAge | null = null;
  let level = 0;
  for (const group of FORECAST_GROUPS) {
    const { fetchedAt } = groups[group];
    if (fetchedAt === null) continue;
    const f = freshnessOf(group satisfies AgedData, fetchedAt, now, 'device');
    level = Math.max(level, FRESHNESS_LEVELS.indexOf(f.level));
    if (!worst || f.ageMs > worst.ageMs) worst = { level: f.level, fetchedAt, ageMs: f.ageMs };
  }
  return worst && { ...worst, level: FRESHNESS_LEVELS[level]! };
}

export interface ConnectionStatus {
  readonly offline: boolean;
  /** null = no forecast saved. */
  readonly age: ForecastAge | null;
  /** False when the forecast is missing or expired: no index, window or spot may be suggested. */
  readonly mayRecommend: boolean;
  /** Text with one parameter, `{age}`, written by `Format.age`. */
  readonly key: MessageKey;
}
export function connectionStatus(
  online: boolean,
  age: ForecastAge | null,
  /** The search has ended, so nothing found means nothing there. */
  settled = true,
): ConnectionStatus {
  const offline = !online;
  if (!age)
    return {
      offline,
      age,
      mayRecommend: false,
      key: !settled ? 'offline.age.loading' : offline ? 'offline.age.nothing' : 'offline.age.missing',
    };
  if (age.level === 'expired') return { offline, age, mayRecommend: false, key: 'offline.age.expired' };
  const key = offline
    ? 'offline.age.offline'
    : age.level === 'stale'
      ? 'offline.age.stale'
      : 'offline.age.fresh';
  return { offline, age, mayRecommend: true, key };
}

/**
 * Known official warnings for a place that have not ended, those still to begin included. A lost signal does
 * not clear them.
 */
export function warningsInForce(
  report: WarningsReport,
  point: LatLon,
  now: UtcMs,
): readonly OfficialWarning[] {
  const list = report.status === 'available' ? report.warnings : (report.lastKnown?.warnings ?? []);
  return list
    .filter((w) => now < w.expires && warningsAt(report, point, utcMs(Math.max(now, w.onset))).includes(w))
    .sort((x, y) => x.onset - y.onset);
}

/** The next high or low water, or null when the saved table ends before. */
export const nextTurn = (series: TideSeries, now: UtcMs): TideTurn | null =>
  series.turns.find((turn) => turn.t > now) ?? null;
