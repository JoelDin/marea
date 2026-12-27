import { type MessageKey, isMessageKey } from './i18n.ts';
import { z, zLat, zLon } from './zod.ts';

export const zMessageKey = z.custom<MessageKey>(
  (v) => typeof v === 'string' && isMessageKey(v),
  'bad message key',
);
export const zLatLon = z.object({ lat: zLat, lon: zLon });
export const zLocalizedName = z.object({ es: z.string(), gl: z.string(), en: z.string() });
export type LocalizedName = z.infer<typeof zLocalizedName>;
