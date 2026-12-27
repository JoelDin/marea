import { MINUTE, SECOND } from '@marea/shared';
import { type Dispatch, type SetStateAction, useEffect } from 'react';
import { useApp } from '../app/store.ts';
import { type Loaded } from '../contracts.ts';

/** A little longer than the pause after a failure, so that what failed is really asked for. */
const AGAIN_MS = MINUTE + 5 * SECOND;
/** The store asks for the warnings again after ten minutes. */
const ROUTINE_MS = 11 * MINUTE;

/**
 * `setAsked` counts the times the question is asked.
 * An answer does not wait for the warnings or the satellite for long. When they come later, or something failed, the
 * question is asked again by itself: without this the first screen kept what it said without them for an hour.
 */
export function useAskAgain(
  answer: Loaded<unknown> | null,
  setAsked: Dispatch<SetStateAction<number>>,
): void {
  const online = useApp((s) => s.online);
  useEffect(() => {
    if (!answer || !online) return;
    let live = true;
    const again = () => setAsked((n) => n + 1);
    void answer.later?.then(() => {
      if (live) again();
    });
    // Also when all is well: a warning may be issued while the app is open.
    const timer = setTimeout(again, answer.incomplete ? AGAIN_MS : ROUTINE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [answer, online, setAsked]);
}
