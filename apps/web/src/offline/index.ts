export { createDeviceStore, eraseUserData } from './device.ts';
export { createOfflineAreas } from './areas.ts';
export { registerServiceWorker } from './register.ts';
/** Saved copies of server answers, for the data client. */
export { pruneCopies, readCopy, saveCopy } from './copies.ts';
export { AlertsHost } from './AlertsHost.tsx';
/** For the settings screen: "Zonas sin conexión". */
export { SavedAreas } from './SavedAreas.tsx';
/** Age of the forecast: the line alone, or with what still holds when it has expired. */
export { ConnectionLine, ConnectionNote } from './ConnectionLine.tsx';
export { type Connection, useConnection } from './useConnection.ts';
