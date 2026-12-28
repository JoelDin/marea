import { HOUR } from '@marea/shared';
import { sitePath } from '../app/site.ts';
import { whenIdle } from './busy.ts';

/** Same-origin files loaded before the worker took over, so that the first visit already works offline. */
const loadedFiles = (): string[] =>
  performance
    .getEntriesByType('resource')
    .map((e) => e.name)
    .filter((name) => name.startsWith(`${location.origin}/`));

/**
 * Starts the service worker. `onUpdate` receives a function that applies a waiting version: nothing changes
 * until the user calls it, and even then the page reloads only when no form is open.
 */
export async function registerServiceWorker(onUpdate: (apply: () => void) => void): Promise<void> {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.register(sitePath('/sw.js'));
  } catch {
    // Blocked by the browser or by the user: the app works, only not without a connection.
    return;
  }
  let accepted = false;
  // Another window may accept the update. This one keeps running its own version until it is reloaded.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (accepted) location.reload();
  });
  let offered: ServiceWorker | null = null;
  const offer = (worker: ServiceWorker | null) => {
    // Without a controller this is the first installation, not an update.
    if (!worker || worker === offered || !navigator.serviceWorker.controller) return;
    offered = worker;
    onUpdate(() =>
      whenIdle(() => {
        accepted = true;
        (registration.waiting ?? worker).postMessage('apply');
      }),
    );
  };
  offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') offer(worker);
    });
  });
  void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ warm: loadedFiles() }));

  // An installed app can stay open for days.
  let checked = performance.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || performance.now() - checked < HOUR) return;
    checked = performance.now();
    registration.update().catch(() => undefined);
  });
}
