/** Tells every part of the app, in this tab and the others, that saved data changed. */
const listeners = new Set<() => void>();
const CHANNEL = 'marea.device';
let channel: BroadcastChannel | null = null;

function open(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel === 'undefined') return channel;
  channel = new BroadcastChannel(CHANNEL);
  // Only the fact that something changed travels, never what.
  channel.onmessage = () => listeners.forEach((l) => l());
  return channel;
}
export function changed(): void {
  listeners.forEach((l) => l());
  open()?.postMessage('changed');
}
export function onChange(listener: () => void): () => void {
  open();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      channel?.close();
      channel = null;
    }
  };
}
