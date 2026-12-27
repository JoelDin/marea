import { notImplemented } from '@marea/shared';
import { type AlertsHostComponent, type DeviceStore, type OfflineAreas } from '../contracts.ts';

export const createDeviceStore: () => DeviceStore = notImplemented('offline.createDeviceStore');
export const createOfflineAreas: () => OfflineAreas = notImplemented('offline.createOfflineAreas');
/** Resolves with a function that applies a waiting update; the shell offers it as a button. */
export const registerServiceWorker: (onUpdate: (apply: () => void) => void) => Promise<void> = notImplemented(
  'offline.registerServiceWorker',
);
export const AlertsHost: AlertsHostComponent = () => null;
