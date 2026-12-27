import {
  SECOND,
  type AppError,
  type LatLon,
  type Loadable,
  type SpeciesRecords,
  type SpotWithGround,
  type TideSeries,
  floorHour,
  isCurrent,
} from '@marea/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { scoreQuery } from '../app/selectors.ts';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useAskAgain } from '../score/again.ts';
import { retryNow } from '../score/store.ts';
import { type Loaded, type PointForecast } from '../contracts.ts';

type Ready = Loaded<PointForecast>;
interface Held {
  /** Question the answer belongs to: place, species, mode and methods. */
  readonly id: string;
  readonly ready: Ready | null;
  readonly error: AppError | null;
  /** Which asking this answers. */
  readonly asking: string;
}

/**
 * The week of one place. Asks again every new hour, when the connection comes back and when
 * the question changes. While it asks, the last answer to the SAME question stays; never one to another question.
 */
export function usePlace(point: LatLon): {
  readonly state: Loadable<PointForecast>;
  /** False when the answer may no longer be shown as today's. */
  readonly current: boolean;
  readonly retry: () => void;
} {
  const { score } = useServices();
  const settings = useApp((s) => s.settings);
  const now = useApp((s) => s.now);
  const online = useApp((s) => s.online);
  const query = scoreQuery({ settings, now });
  const id = JSON.stringify([point.lat, point.lon, query.species, query.mode, query.methods]);
  const [held, setHeld] = useState<Held | null>(null);
  const [asked, setAsked] = useState(0);
  const asking = JSON.stringify([id, asked, online, floorHour(now)]);
  const mine = held?.id === id ? held : null;
  const busy = mine?.asking !== asking;
  const current = mine?.ready ? isCurrent(mine.ready.value, now) : true;
  // `now` moves every minute; the question is asked again only when `asking` changes.
  const latest = useRef(query);
  useEffect(() => {
    latest.current = query;
  });

  useEffect(() => {
    const stop = new AbortController();
    void score.point({ lat: point.lat, lon: point.lon }, latest.current, stop.signal).then((r) => {
      if (stop.signal.aborted) return;
      setHeld((h) => ({
        id,
        ready: r.ok ? r.value : h?.id === id ? h.ready : null,
        error: r.ok ? null : r.error,
        asking,
      }));
    });
    return () => stop.abort();
  }, [id, asking, score, point.lat, point.lon]);

  useAskAgain(!busy && !mine.error ? mine.ready : null, setAsked);

  // The error says that it will be tried again, so it is.
  const failed = !busy && mine.error?.retryable === true && online;
  const pause = Math.max(65, mine?.error?.retryAfter ?? 0) * SECOND;
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setAsked((n) => n + 1), pause);
    return () => clearTimeout(timer);
  }, [failed, pause, asking]);

  const state = useMemo<Loadable<PointForecast>>(() => {
    if (!mine) return { status: 'loading' };
    if (mine.ready)
      return {
        status: 'ready',
        value: mine.ready.value,
        freshness: mine.ready.freshness,
        refreshing: busy,
        ...(mine.error ? { refreshError: mine.error } : {}),
      };
    if (mine.error && !busy) return { status: 'error', error: mine.error };
    return { status: 'loading' };
  }, [mine, busy]);
  return {
    state,
    current,
    retry: () => {
      // Without this, a tile that failed waits its minute.
      retryNow();
      setAsked((n) => n + 1);
    },
  };
}

/** The tide does not need the forecast: it is shown also when the forecast failed. */
export function useTideAlone(
  point: LatLon,
  wanted: boolean,
): { readonly series: TideSeries | null; readonly failed: boolean } {
  const { data } = useServices();
  const [found, setFound] = useState<{ readonly id: string; readonly series: TideSeries | null } | null>(
    null,
  );
  const id = `${point.lat},${point.lon}`;
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    void data.tides({ lat: point.lat, lon: point.lon }, stop.signal).then((r) => {
      if (stop.signal.aborted) return;
      if (r.ok) setFound({ id, series: r.value.value });
      else if (r.error.retryable) setFound({ id, series: null });
    });
    return () => stop.abort();
  }, [data, id, wanted, point.lat, point.lon]);
  const mine = wanted && found?.id === id ? found : null;
  return { series: mine?.series ?? null, failed: mine !== null && mine.series === null };
}

/** Files that come with the app. null while they load and when they fail: the sheet then leaves the part out. */
export function useSpots(): readonly SpotWithGround[] | null {
  const { data } = useServices();
  const [spots, setSpots] = useState<readonly SpotWithGround[] | null>(null);
  useEffect(() => {
    let alive = true;
    void data.spots().then((r) => {
      if (alive && r.ok) setSpots(r.value);
    });
    return () => {
      alive = false;
    };
  }, [data]);
  return spots;
}
export function useRecords(): SpeciesRecords | null {
  const { data } = useServices();
  const [records, setRecords] = useState<SpeciesRecords | null>(null);
  useEffect(() => {
    let alive = true;
    void data.speciesRecords().then((r) => {
      if (alive && r.ok) setRecords(r.value);
    });
    return () => {
      alive = false;
    };
  }, [data]);
  return records;
}
