import { type LatLon, type ScoreQuery, type TideSeries, type UtcMs, floorHour } from '@marea/shared';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { distanceOrigin, scoreQuery } from '../../app/selectors.ts';
import { useServices } from '../../app/services.ts';
import { useApp } from '../../app/store.ts';
import { type Loaded, type PointForecast } from '../../contracts.ts';
import { useAskAgain } from '../../score/again.ts';

/** Place the dock and the staff speak about: the chosen one, or the best spot when none is chosen. */
interface HandState {
  readonly point: LatLon | null;
  readonly forecast: PointForecast | null;
  readonly series: TideSeries | null;
  readonly loading: boolean;
}
const EMPTY: HandState = { point: null, forecast: null, series: null, loading: true };
export const useHand = create<HandState>()(() => EMPTY);

const queryKey = (q: ScoreQuery): string => `${q.species} ${q.mode} ${q.methods.join()} ${floorHour(q.now)}`;

/** Mounted once, by the map view. */
export function useHandData(): void {
  const { score, data } = useServices();
  const chosen = useApp((s) => (s.panel.kind === 'place' ? s.panel.point : null));
  const question = useApp((s) => queryKey(scoreQuery(s)));
  const origin = useApp((s) => distanceOrigin(s).point);
  const within = useApp((s) => s.settings.maxDistanceKm);
  const online = useApp((s) => s.online);
  const expired = useApp((s) => {
    const until = useHand.getState().forecast?.validUntil;
    return until !== undefined && s.now >= until;
  });
  const [asked, setAsked] = useState(0);
  const [answer, setAnswer] = useState<Loaded<unknown> | null>(null);
  useAskAgain(answer, setAsked);
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const load = async () => {
      const app = useApp.getState();
      const query = scoreQuery(app);
      useHand.setState({ loading: true });
      let point = chosen;
      if (!point) {
        const from = distanceOrigin(app);
        const r = await score.rank(
          { query, outlookAt: from.point, from, maxDistanceKm: within, period: 'week' },
          signal,
        );
        if (signal.aborted) return;
        const answer = r.ok ? r.value.value.answer : null;
        point = answer?.kind === 'go' || answer?.kind === 'flat' ? answer.spot : from.point;
      }
      const at = { lat: point.lat, lon: point.lon };
      // The tide does not wait for the index, and stays when the index cannot be computed.
      const tide = data.tides(at, signal).then((r) => {
        if (!signal.aborted && r.ok) useHand.setState({ point: at, series: r.value.value });
        return r;
      });
      const r = await score.point(at, query, signal);
      if (signal.aborted) return;
      setAnswer(r.ok ? r.value : null);
      if (r.ok) {
        const { tides } = r.value.value;
        useHand.setState({ point: at, forecast: r.value.value, ...(tides ? { series: tides } : {}) });
      } else useHand.setState({ point: at, forecast: null });
      const t = await tide;
      if (signal.aborted) return;
      if (!t.ok && !(r.ok && r.value.value.tides)) useHand.setState({ series: null });
      useHand.setState({ loading: false });
    };
    void load();
    return () => abort.abort();
  }, [score, data, chosen, question, origin, within, online, expired, asked]);
}

/**
 * Keeps the hand on the present until the user moves it: the clock would otherwise stay at the hour of opening
 * and the screen would call that "now".
 */
export function useFollowNow(): void {
  useEffect(() => {
    let last: UtcMs | null = null;
    const follow = (now: UtcMs) => {
      const { time, scrubbing, linkTime, setTime } = useApp.getState();
      const onNow = time === floorHour(now) || time === last || (last !== null && time === floorHour(last));
      last = now;
      if (onNow && !scrubbing && linkTime === null && time !== now) setTime(now, false);
    };
    follow(useApp.getState().now);
    return useApp.subscribe((s) => s.now, follow);
  }, []);
}
export const isAtNow = (time: UtcMs, now: UtcMs): boolean => Math.abs(time - now) < 60_000;
