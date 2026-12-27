import { type Settings } from '@marea/shared';
import { type DeviceStore } from '../contracts.ts';
import { useApp } from './store.ts';

/**
 * Saves what the user changes, and only that. A shared link shows its own species and place for a while: they
 * are on screen but must not replace the user's own choices.
 */
export function persistSettings(
  saved: Settings,
  device: Pick<DeviceStore, 'writeSettings'> & Partial<Pick<DeviceStore, 'readSettings'>>,
  onFailure: () => void,
): () => void {
  let kept = saved;
  let failed = false;
  return useApp.subscribe(
    (s) => s.settings,
    (now, before) => {
      const changed = (Object.keys(now) as (keyof Settings)[]).filter((k) => now[k] !== before[k]);
      if (changed.length === 0) return;
      // What another tab saved meanwhile stays.
      if (!failed) kept = device.readSettings?.() ?? kept;
      kept = { ...kept, ...Object.fromEntries(changed.map((k) => [k, now[k]])) };
      const result = device.writeSettings(kept);
      if (!result.ok && !failed) onFailure();
      failed = !result.ok;
    },
  );
}
