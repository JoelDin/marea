import { useSyncExternalStore } from 'react';

/** Not in the TypeScript library: only Chromium has it. */
interface InstallEvent extends Event {
  prompt: () => Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}
const KEY = 'marea.install';
interface Memory {
  readonly visits: number;
  readonly declined: boolean;
}
function read(): Memory {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Memory> | null;
    return { visits: Number(v?.visits) || 0, declined: v?.declined === true };
  } catch {
    return { visits: 0, declined: false };
  }
}
function remember(memory: Memory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Without storage the question is simply not asked: visits never reach two.
  }
}

/** `button` = the browser can install. `manual` = iOS, where only the user can. */
export type InstallWay = 'button' | 'manual' | null;
let event: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

const standalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches ||
  ('standalone' in navigator && navigator.standalone === true);
const isIos = (): boolean =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);

export function startInstall(): void {
  remember({ ...read(), visits: read().visits + 1 });
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    event = e as InstallEvent;
    changed();
  });
  addEventListener('appinstalled', () => {
    installed = true;
    event = null;
    changed();
  });
}
const way = (): InstallWay =>
  installed || standalone() ? null : event ? 'button' : isIos() ? 'manual' : null;
export const useInstallWay = (): InstallWay =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, way);

/** The bar appears once, from the second visit, and never again after "Ahora no". */
export const mayOfferInstall = (): boolean => read().visits >= 2 && !read().declined;
export const declineInstall = (): void => remember({ ...read(), declined: true });
export async function install(): Promise<void> {
  const asked = event;
  // The browser accepts one call per event.
  event = null;
  changed();
  if (!asked) return;
  const { outcome } = await asked.prompt();
  if (outcome === 'dismissed') declineInstall();
}
