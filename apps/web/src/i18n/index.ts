import { type MessageKey } from '@marea/shared';
import { type I18n } from '../contracts.ts';
import { messagesFor } from './messages.ts';

// Shell only: placeholders, plurals, units and the other languages belong to the translations builder.
const es = messagesFor('es');
const t = (key: MessageKey): string => (Object.hasOwn(es, key) ? es[key]! : key);
const spanish: I18n = {
  locale: 'es',
  t,
  ref: (m) => t(m.key),
  plural: (key, count) => t(`${key}.${count === 1 ? 'one' : 'other'}` as MessageKey),
  list: (items) => new Intl.ListFormat('es').format(items),
};
export const useI18n = (): I18n => spanish;
