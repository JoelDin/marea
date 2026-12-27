import { DEFAULT_LOCALE, LOCALES } from './i18n.ts';
import { zLatLon } from './schemas.ts';
import { METHOD_IDS, zFishingMode, zSpeciesChoice } from './species.ts';
import { DEFAULT_POINT } from './geo.ts';
import { type ParseResult, parseWith, z, zUtcMs } from './zod.ts';

export const MAP_LAYERS = [
  'score', 'depth', 'temperature', 'currents', 'waves', 'wind', 'seabed', 'zones', 'photo',
] as const; // prettier-ignore
export type MapLayer = (typeof MAP_LAYERS)[number];
export const THEMES = ['system', 'light', 'dark', 'night'] as const;

export const SETTINGS_VERSION = 1;
export const zSettings = z.object({
  version: z.literal(SETTINGS_VERSION),
  locale: z.enum(LOCALES),
  theme: z.enum(THEMES),
  species: zSpeciesChoice,
  /** null until the user chooses; the app then behaves as "shore". */
  mode: z.nullable(zFishingMode),
  methods: z.array(z.enum(METHOD_IDS)),
  maxDistanceKm: z.nullable(z.number().check(z.minimum(1), z.maximum(400))),
  layers: z.array(z.enum(MAP_LAYERS)),
  lastPoint: zLatLon,
  lastZoom: z.number().check(z.minimum(5), z.maximum(17)),
  windUnit: z.enum(['kmh', 'knots', 'ms']),
  reducedMotion: z.enum(['system', 'on']),
  alertsEnabled: z.boolean(),
  /** Text version of the safety and data notice that was accepted. */
  noticeAccepted: z.nullable(z.int()),
});
export type Settings = z.infer<typeof zSettings>;
export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  locale: DEFAULT_LOCALE,
  theme: 'system',
  species: 'any',
  mode: null,
  methods: [],
  maxDistanceKm: 30,
  layers: ['score', 'zones'],
  lastPoint: DEFAULT_POINT,
  lastZoom: 9.5,
  windUnit: 'kmh',
  reducedMotion: 'system',
  alertsEnabled: false,
  noticeAccepted: null,
};
/** Keeps every field that is still valid and replaces only the broken ones. */
export function readSettings(input: unknown): Settings {
  const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (Object.hasOwn(raw, key) && parseWith(zSettings, { ...DEFAULT_SETTINGS, [key]: raw[key] }).ok) {
      out[key] = raw[key];
    }
  }
  return out as Settings;
}

export const zFavourite = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(80)),
  name: z.string().check(z.minLength(1), z.maxLength(120)),
  ...zLatLon.shape,
  /** Alert when a window reaches this index; null = no alert. */
  alertFrom: z.nullable(z.int().check(z.minimum(1), z.maximum(100))),
  addedAt: zUtcMs,
});
export type Favourite = z.infer<typeof zFavourite>;
export const parseFavourite = (v: unknown): ParseResult<Favourite> => parseWith(zFavourite, v);
