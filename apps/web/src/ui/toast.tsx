import { useEffect, useSyncExternalStore } from 'react';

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

/** Mounted once by the shell. */
export function ToastHost() {
  const toast = useSyncExternalStore(subscribe, () => shown);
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
    const el = document.querySelector('.ui-toasts');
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
    <div className="ui-toasts" role="status">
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

let spoken = '';
const speakers = new Set<() => void>();
/** Says a sentence to screen readers, politely. The dock uses it when the hour settles. */
export function announce(text: string): void {
  spoken = text;
  for (const l of speakers) l();
}
/** Mounted once by the shell. */
export function Announcer() {
  const text = useSyncExternalStore(
    (l) => {
      speakers.add(l);
      return () => speakers.delete(l);
    },
    () => spoken,
  );
  return (
    <div className="ui-hidden" role="status" aria-live="polite">
      {text}
    </div>
  );
}
