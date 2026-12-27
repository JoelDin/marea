import { type MessagesByLocale } from '@marea/shared';

async function every(): Promise<MessagesByLocale> {
  const { plateMessages: a } = await import('./messages-plate.ts');
  const { homeLaterMessages: b } = await import('./messages-later.ts');
  return { es: { ...a.es, ...b.es }, gl: { ...a.gl, ...b.gl }, en: { ...a.en, ...b.en } };
}
/**
 * Namespaces: home. Write the three languages together; Spanish is the source. Nothing here travels with the
 * first download: each file registers its texts when its code arrives. Tests see all of them.
 */
export const homeMessages: MessagesByLocale =
  import.meta.env.MODE === 'test' ? await every() : { es: {}, gl: {}, en: {} };
