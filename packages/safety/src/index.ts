import { type SafetyApi, notImplemented } from '@marea/shared';

export { assessSafety, warningsAt, worstOfNodes } from './assess.ts';
export { recommend } from './recommend.ts';
// Frozen name and type. Replace the body; do not change the signature.
export const safetyOutlook: SafetyApi['safetyOutlook'] = notImplemented('safety.safetyOutlook');
