import { type Locale, type MessageNamespace, type Messages, type MessagesByLocale } from '@marea/shared';
import { appMessages } from '../app/messages.ts';
import { homeMessages } from '../home/messages.ts';
import { logMessages } from '../log/messages.ts';
import { mapMessages } from '../map/messages.ts';
import { offlineMessages } from '../offline/messages.ts';
import { scoreMessages } from '../score/messages.ts';
import { sheetMessages } from '../sheet/messages.ts';

/** Each part and the namespaces only it may write. */
export const MESSAGE_PARTS: readonly (readonly [MessagesByLocale, readonly MessageNamespace[]])[] = [
  [appMessages, ['app', 'ui', 'error', 'empty', 'settings', 'glossary', 'compass']],
  [homeMessages, ['home']],
  [mapMessages, ['map', 'search']],
  [sheetMessages, ['sheet', 'chart', 'legal']],
  [logMessages, ['log']],
  [offlineMessages, ['offline']],
  [scoreMessages, ['species', 'factor', 'explain', 'confidence', 'safety']],
];
export const messagesFor = (locale: Locale): Messages =>
  Object.assign({}, ...MESSAGE_PARTS.map(([part]) => part[locale])) as Messages;
