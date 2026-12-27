import {
  INTL_LOCALE,
  type Locale,
  type MessageKey,
  type MessageParam,
  type MessagesByLocale,
} from '@marea/shared';
import { type I18n } from '../contracts.ts';
import { type Format } from './format.ts';

/**
 * Texts loaded so far. The parts needed for the first answer are here from the start; the others arrive with
 * their code (`loadMessages`), so three languages of every screen do not delay the first one.
 */
const loaded: Record<Locale, Map<string, string>> = { es: new Map(), gl: new Map(), en: new Map() };
let revision = 0;
const listeners = new Set<() => void>();

export function register(...parts: readonly MessagesByLocale[]): void {
  for (const part of parts)
    for (const locale of ['es', 'gl', 'en'] as const)
      for (const [key, text] of Object.entries(part[locale])) loaded[locale].set(key, text);
  revision++;
  for (const l of listeners) l();
}
export const subscribeMessages = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const messagesRevision = (): number => revision;

const warned = new Set<string>();
function find(locale: Locale, key: string): string {
  const text = loaded[locale].get(key) ?? loaded.es.get(key);
  if (text !== undefined) return text;
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test' && !warned.has(key)) {
    warned.add(key);
    console.warn(`Missing text: ${key}`);
  }
  return key;
}

export function translator(locale: Locale, format: Format): I18n {
  const plurals = new Intl.PluralRules(INTL_LOCALE[locale]);
  const lists = new Intl.ListFormat(INTL_LOCALE[locale]);
  const param = (v: MessageParam): string => {
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return format.quantity({ kind: 'number', value: v });
    return 'key' in v ? i18n.ref(v) : format.quantity(v);
  };
  const t = (key: MessageKey, params?: Readonly<Record<string, MessageParam>>): string => {
    const text = find(locale, key);
    if (!params) return text;
    return text.replace(/\{([a-zA-Z0-9]+)\}/g, (whole, name: string) =>
      Object.hasOwn(params, name) ? param(params[name]!) : whole,
    );
  };
  const i18n: I18n = {
    locale,
    t,
    ref: (m) => t(m.key, m.params),
    // Spanish has a third form, "many", only for millions: nothing here counts that far.
    plural: (key, count, params) =>
      t(`${key}.${plurals.select(count) === 'one' ? 'one' : 'other'}` as MessageKey, { count, ...params }),
    // Galician joins with "e" where Spanish has "y"; only the joint changes, never the items.
    list: (items) =>
      lists
        .formatToParts(items)
        .map((p) => (locale === 'gl' && p.type === 'literal' ? p.value.replace(/ [ye] /, ' e ') : p.value))
        .join(''),
  };
  return i18n;
}
