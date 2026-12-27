import { type WorkerRequest, type WorkerResponse, appError } from '@marea/shared';

declare const self: DedicatedWorkerGlobalScope;

// Shell only: the scoring builder writes the job queue. See docs/ARCHITECTURE.md, section 2.
self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  const id = request.type === 'point' || request.type === 'rank' ? request.id : null;
  self.postMessage({ type: 'failed', id, error: appError('internal') } satisfies WorkerResponse);
});
