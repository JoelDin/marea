/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;
/** Filled in by vite-plugins/service-worker.ts. */
declare const __PRECACHE__: readonly { readonly url: string; readonly revision: string }[];
declare const __BUILD_ID__: string;

// Shell only: the offline builder writes install, activate and fetch. See docs/ARCHITECTURE.md, section 8.
self.addEventListener('message', (event) => {
  if (event.data === 'build') event.source?.postMessage({ build: __BUILD_ID__, files: __PRECACHE__.length });
});
export {};
