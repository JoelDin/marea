import { createEngine } from '@marea/scoring';
import { drawFrame } from '../map/gl/frame.ts';
import { type WorkerRequest } from '@marea/shared';

declare const self: DedicatedWorkerGlobalScope;

/** Back to the message queue at once: `setTimeout` would wait 4 ms after each hour. */
const { port1, port2 } = new MessageChannel();
const waiting: (() => void)[] = [];
port1.onmessage = () => waiting.shift()?.();
const nextTurn = () =>
  new Promise<void>((resolve) => {
    waiting.push(resolve);
    port2.postMessage(null);
  });

const engine = createEngine(
  (response, transfer) => self.postMessage(response, transfer),
  nextTurn,
  drawFrame,
);
self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => engine.handle(event.data));
