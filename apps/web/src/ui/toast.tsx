import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

export interface Toast {
  readonly message: string;
  /** "Deshacer". The toast then stays 8 s instead of 5. */
  readonly action?: { readonly label: string; readonly run: () => void };
}
interface Shown extends Toast {
  readonly id: number;
}
let shown: Shown | null = null;
let count = 0;
const listeners = new Set<() => void>();
const set = (next: Shown | null): void => {
  shown = next;
  for (const l of listeners) l();
};
/**
 * One short message at a time; a new one replaces the old. Never for danger or for anything that must be read.
 * Whatever the action undoes must already be done: the toast may leave before anyone looks.
 */
export const showToast = (toast: Toast): void => set({ ...toast, id: ++count });
export const hideToast = (): void => set(null);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Places that can show it, the last one on top. */
let hosts: readonly symbol[] = [];
const setHosts = (next: readonly symbol[]): void => {
  hosts = next;
  for (const l of listeners) l();
};
/**
 * One in the shell and one in each dialog: behind an open dialog nothing can be pressed, so the message shows in
 * the one on top.
 */
export function ToastHost() {
  const [me] = useState(() => Symbol('toasts'));
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setHosts([...hosts, me]);
    return () => setHosts(hosts.filter((h) => h !== me));
  }, [me]);
  const toast = useSyncExternalStore(subscribe, () => (hosts.at(-1) === me ? shown : null));
  useEffect(() => {
    if (!toast) return;
    const wait = toast.action ? 8000 : 5000;
    let timer = setTimeout(hideToast, wait);
    // Nobody loses "Deshacer" while reaching for it.
    const hold = () => clearTimeout(timer);
    const release = () => {
      clearTimeout(timer);
      timer = setTimeout(hideToast, wait);
    };
    const el = box.current;
    el?.addEventListener('pointerenter', hold);
    el?.addEventListener('focusin', hold);
    el?.addEventListener('pointerleave', release);
    el?.addEventListener('focusout', release);
    return () => {
      clearTimeout(timer);
      el?.removeEventListener('pointerenter', hold);
      el?.removeEventListener('focusin', hold);
      el?.removeEventListener('pointerleave', release);
      el?.removeEventListener('focusout', release);
    };
  }, [toast]);
  return (
    <div className="ui-toasts" role="status" ref={box}>
      {toast && (
        <div className="ui-toast" key={toast.id}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.run();
                hideToast();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

let spoken = { text: '', urgent: false };
const speakers = new Set<() => void>();
/** Says a sentence to screen readers. `urgent` interrupts: only for a danger that was not there. */
export function announce(text: string, urgent = false): void {
  spoken = { text, urgent };
  for (const l of speakers) l();
}
/** Mounted once by the shell. */
export function Announcer() {
  const { text, urgent } = useSyncExternalStore(
    (l) => {
      speakers.add(l);
      return () => speakers.delete(l);
    },
    () => spoken,
  );
  return (
    <>
      <div className="ui-hidden" role="status" aria-live="polite">
        {!urgent && text}
      </div>
      <div className="ui-hidden" role="alert">
        {urgent && text}
      </div>
    </>
  );
}
