import {
  type OfficialWarning,
  type TideSeries,
  type UtcMs,
  type WarningsReport,
  type ForecastHeader,
  floorHour,
  forecastTileAt,
} from '@marea/shared';
import { useEffect, useMemo, useState } from 'react';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useOpenPlace } from '../score/openPlace.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { type ConnectionStatus, connectionStatus, forecastAge, nextTurn, warningsInForce } from './status.ts';

/** Says "in force" only once it has begun, and always for which area. */
export function useWarningTitle(): (w: OfficialWarning) => string {
  const { t } = useI18n();
  const f = useFormat();
  const now = useApp((s) => s.now);
  return (w) => {
    const params = { area: w.areaName, until: f.dateTime(w.expires) };
    return w.onset <= now
      ? t('offline.warning.title', params)
      : t('offline.warning.coming', { ...params, from: f.dateTime(w.onset) });
  };
}

export interface Connection {
  readonly status: ConnectionStatus;
  readonly nextTurn: ReturnType<typeof nextTurn>;
  readonly warnings: readonly OfficialWarning[];
}
interface Loaded {
  readonly settled: boolean;
  readonly groups: ForecastHeader['groups'] | null;
  readonly tides: TideSeries | null;
  readonly warnings: WarningsReport | null;
}
/**
 * Age of the forecast around the place on screen, or else where the app opened, and what stays true without a signal. The age is
 * worked out again every minute, so an app left open does not keep saying "hace 5 min".
 */
export function useConnection(): Connection {
  const { data } = useServices();
  const online = useApp((s) => s.online);
  const now = useApp((s) => s.now);
  const point = useApp((s) => (s.panel.kind === 'place' ? s.panel.point : s.openingPoint));
  const [loaded, setLoaded] = useState<Loaded>({ settled: false, groups: null, tides: null, warnings: null });
  const hour = floorHour(now);
  // The sheet got its answer after a failure: what is said of the forecast must follow.
  const answered = useOpenPlace((s) => s.forecast !== null);
  useEffect(() => {
    const stop = new AbortController();
    const load = async () => {
      const [forecast, tides, warnings] = await Promise.all([
        data.forecast(forecastTileAt(point), stop.signal),
        data.tides(point, stop.signal),
        data.warnings(stop.signal),
      ]);
      if (stop.signal.aborted) return;
      setLoaded({
        settled: true,
        groups: forecast.ok ? forecast.value.value.header.groups : null,
        tides: tides.ok ? tides.value.value : null,
        warnings: warnings.ok ? warnings.value.value : null,
      });
    };
    load().catch(() => setLoaded((l) => ({ ...l, settled: true })));
    return () => stop.abort();
    // Again when the signal changes and at every full hour.
  }, [data, point, online, hour, answered]);
  return useMemo(() => read(loaded, online, point, now), [loaded, online, point, now]);
}
const read = (
  l: Loaded,
  online: boolean,
  point: Parameters<typeof warningsInForce>[1],
  now: UtcMs,
): Connection => ({
  status: connectionStatus(online, l.groups && forecastAge(l.groups, now), l.settled),
  nextTurn: l.tides && nextTurn(l.tides, now),
  warnings: l.warnings ? warningsInForce(l.warnings, point, now) : [],
});
