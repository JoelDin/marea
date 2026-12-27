import { type ConditionsSnapshot, type LatLon, type ScoreQuery, type UtcMs, floorHour } from '@marea/shared';
import { useEffect, useRef, useState } from 'react';
import { useServices } from '../app/services.ts';
import { samePlaceAndHour, withoutIndex } from './formState.ts';

export interface ConditionsState {
  readonly status: 'loading' | 'ready' | 'none' | 'noPlace';
  readonly value: ConditionsSnapshot | null;
}
interface Subject {
  readonly point: LatLon | null;
  readonly t: UtcMs | null;
  readonly query: ScoreQuery;
}
const idOf = (s: Subject): string =>
  JSON.stringify([
    s.point?.lat, s.point?.lon, s.t === null ? null : floorHour(s.t), s.query.species, s.query.mode, s.query.methods,
  ]); // prettier-ignore

/**
 * Conditions of the place and hour in the form. They start as the ones the user was looking at, or those saved
 * with the entry, and are asked for again only when place, hour, species or mode change. An hour that is no
 * longer in the saved forecast has none, and nothing is made up.
 */
export function useConditions(
  subject: Subject,
  initial: ConditionsSnapshot | null,
  /** An entry already saved keeps what it had, even when that was nothing. */
  saved: boolean,
): { readonly state: ConditionsState; readonly settle: () => Promise<ConditionsSnapshot | null> } {
  const { score } = useServices();
  const id = idOf(subject);
  const [start] = useState({ id, subject });
  /** Nothing has changed since the form opened. */
  const asOpened = id === start.id && (initial !== null || saved);
  const [answer, setAnswer] = useState<{
    readonly id: string;
    readonly value: ConditionsSnapshot | null;
  } | null>(null);
  const pending = useRef<Promise<ConditionsSnapshot | null>>(Promise.resolve(null));

  useEffect(() => {
    if (asOpened) return;
    const { point, t, query } = subject;
    // Same sea, other fish: without a new answer the old one stays, minus its index.
    const spare = initial && samePlaceAndHour(start.subject, subject) ? withoutIndex(initial) : null;
    let current = true;
    const work = async (): Promise<ConditionsSnapshot | null> => {
      if (!point || t === null || t > query.now) return spare;
      const r = await score.snapshotAt(point, query, t).catch(() => null);
      return r?.ok && r.value ? r.value : spare;
    };
    pending.current = work();
    void pending.current.then((value) => {
      if (current) setAnswer({ id, value });
    });
    return () => {
      current = false;
    };
    // `id` stands for everything in `subject`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, asOpened, score]);

  const known = asOpened || answer?.id === id;
  const value = asOpened ? initial : answer?.id === id ? answer.value : null;
  const status = !known ? 'loading' : value ? 'ready' : subject.point ? 'none' : 'noPlace';
  return {
    state: { status, value },
    /** For saving: waits for an answer on its way, but not for ever. */
    settle: () =>
      known
        ? Promise.resolve(value)
        : Promise.race([
            pending.current,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
          ]),
  };
}
