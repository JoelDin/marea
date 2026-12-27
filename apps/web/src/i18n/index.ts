import { type Locale } from '@marea/shared';
import { useMemo, useSyncExternalStore } from 'react';
import { es } from '../app/messages.ts';
import { useApp } from '../app/store.ts';
import { type I18n } from '../contracts.ts';
import { homeMessages } from '../home/messages.ts';
import { scoreMessages } from '../score/messages.ts';
import { type Format, type WindUnit, formatFor } from './format.ts';
import { messagesRevision, register, subscribeMessages, translator } from './translator.ts';

export { type Format, formatFor } from './format.ts';
export { compassKey } from './compass.ts';

// What the first answer needs. The rest comes from `loadMessages`.
register({ es, gl: {}, en: {} }, homeMessages, scoreMessages);
// Component tests of any part see every text without asking. The build drops this line.
if (import.meta.env.MODE === 'test') await loadMessages();

/** Texts of the parts that are not in the first download. */
export async function loadMessages(): Promise<void> {
  const parts = await import('./later.ts');
  register(...parts.laterMessages);
}

/** The first screen in another language than Spanish. Without it (no signal, first visit) it is in Spanish. */
export async function loadLocale(locale: Locale): Promise<void> {
  try {
    if (locale === 'gl') register({ es: {}, en: {}, gl: (await import('../app/messages.gl.ts')).gl });
    if (locale === 'en') register({ es: {}, gl: {}, en: (await import('../app/messages.en.ts')).en });
  } catch (e) {
    console.warn('The texts of this language did not load', e);
  }
}

const cache = new Map<string, I18n>();
/** For code outside React. Components use `useI18n`, which follows the settings. */
export function i18nFor(locale: Locale, windUnit: WindUnit = 'kmh'): I18n {
  const id = `${locale} ${windUnit}`;
  let i = cache.get(id);
  if (!i) cache.set(id, (i = translator(locale, formatFor(locale, windUnit))));
  return i;
}

export function useI18n(): I18n {
  const locale = useApp((s) => s.settings.locale);
  const windUnit = useApp((s) => s.settings.windUnit);
  const revision = useSyncExternalStore(subscribeMessages, messagesRevision);
  // A new object when texts arrive, so that memoised children draw them.
  return useMemo(
    () => (revision >= 0 ? { ...i18nFor(locale, windUnit) } : i18nFor(locale)),
    [locale, windUnit, revision],
  );
}
/** Numbers, units, hours and dates in the language and units of the settings. */
export function useFormat(): Format {
  const locale = useApp((s) => s.settings.locale);
  const windUnit = useApp((s) => s.settings.windUnit);
  return formatFor(locale, windUnit);
}
