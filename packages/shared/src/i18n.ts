/**
 * Message keys are `<namespace>.<lowerCamel>[.<lowerCamel>...]`, for example `sheet.tide.nextHigh`.
 * Plural forms end in `.one` and `.other`. Values use {name} placeholders. Logic returns MessageRef objects,
 * never finished text, so that one result can be shown in the three languages.
 */
export const LOCALES = ['es', 'gl', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';
/** For `Intl`. Galician uses the Spanish rules, which are the same for numbers: Chrome has no Galician data. */
export const INTL_LOCALE: Record<Locale, string> = { es: 'es-ES', gl: 'es-ES', en: 'en-GB' };

/** One namespace per owner. The Spanish text sits beside the code that uses it. */
export const MESSAGE_NAMESPACES = [
  'app', // shell, navigation, banners
  'home', // first answer, ranking, no safe window
  'ui', // shared controls
  'error',
  'empty',
  'map',
  'search',
  'sheet',
  'chart',
  'legal',
  'log',
  'offline',
  'settings',
  'species',
  'factor',
  'explain',
  'confidence',
  'safety',
  'compass',
  'glossary',
] as const;
export type MessageNamespace = (typeof MESSAGE_NAMESPACES)[number];
export type MessageKey = `${MessageNamespace}.${string}`;

const KEY = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;
export const isMessageKey = (s: string): s is MessageKey =>
  KEY.test(s) && (MESSAGE_NAMESPACES as readonly string[]).includes(s.slice(0, s.indexOf('.')));

export interface Quantity {
  /** Formatted by the interface with Intl and the user's unit settings. */
  readonly kind:
    'temperature' | 'height' | 'depth' | 'speed' | 'distance' | 'percent' | 'time' | 'duration' | 'number';
  readonly value: number;
}
/** A string parameter that is itself a key is written as a MessageRef, so it is translated too. */
export type MessageParam = string | number | Quantity | MessageRef;
export interface MessageRef {
  readonly key: MessageKey;
  readonly params?: Readonly<Record<string, MessageParam>>;
}
export const msg = (key: MessageKey, params?: Readonly<Record<string, MessageParam>>): MessageRef =>
  params ? { key, params } : { key };

export type Messages = Readonly<Record<MessageKey, string>>;
/** What each part exports from its `messages.ts`. Spanish is the source; the other two must match its keys. */
export type MessagesByLocale = Readonly<Record<Locale, Messages>>;
export const placeholders = (text: string): string[] =>
  [...new Set([...text.matchAll(/\{([a-zA-Z0-9]+)\}/g)].map((m) => m[1]!))].sort();

/** Problems between the Spanish source and a translation: missing or extra keys, or other placeholders. */
export function compareMessages(source: Messages, translation: Messages): string[] {
  const out: string[] = [];
  for (const name of Object.keys(source)) {
    const key = name as MessageKey;
    if (!isMessageKey(name)) out.push(`${name}: bad key`);
    const t = Object.hasOwn(translation, key) ? translation[key] : undefined;
    if (t === undefined || t.trim() === '') out.push(`${key}: missing`);
    else if (placeholders(source[key]!).join() !== placeholders(t).join())
      out.push(`${key}: placeholders differ`);
  }
  for (const key of Object.keys(translation))
    if (!Object.hasOwn(source, key)) out.push(`${key}: not in source`);
  return out;
}
