import { type Locale, type MessageNamespace, type Messages, type MessagesByLocale } from '@marea/shared';
import { appLaterMessages } from '../app/messages-later.ts';
import { en } from '../app/messages.en.ts';
import { gl } from '../app/messages.gl.ts';
import { es } from '../app/messages.ts';
import { homeMessages } from '../home/messages.ts';
import { logMessages } from '../log/messages.ts';
import { mapMessages } from '../map/messages.ts';
import { offlineMessages } from '../offline/messages.ts';
import { scoreMessages } from '../score/messages.ts';
import { sheetMessages } from '../sheet/messages.ts';

/** The shell keeps its texts in several files, because only the first travels with the first download. */
const shell: MessagesByLocale = {
  es: { ...es, ...appLaterMessages.es },
  gl: { ...gl, ...appLaterMessages.gl },
  en: { ...en, ...appLaterMessages.en },
};
/** Each part and the namespaces only it may write. For tests: the app itself loads texts through `index.ts`. */
export const MESSAGE_PARTS: readonly (readonly [MessagesByLocale, readonly MessageNamespace[]])[] = [
  [shell, ['app', 'ui', 'error', 'empty', 'settings', 'glossary', 'compass']],
  [homeMessages, ['home']],
  [mapMessages, ['map', 'search']],
  [sheetMessages, ['sheet', 'chart', 'legal']],
  [logMessages, ['log']],
  [offlineMessages, ['offline']],
  [scoreMessages, ['species', 'factor', 'explain', 'confidence', 'safety']],
];
export const messagesFor = (locale: Locale): Messages =>
  Object.assign({}, ...MESSAGE_PARTS.map(([part]) => part[locale])) as Messages;
