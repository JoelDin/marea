import { type MessagesByLocale } from '@marea/shared';
import { appLaterMessages } from '../app/messages-later.ts';
import { en } from '../app/messages.en.ts';
import { gl } from '../app/messages.gl.ts';
import { logMessages } from '../log/messages.ts';
import { mapMessages } from '../map/messages.ts';
import { offlineMessages } from '../offline/messages.ts';
import { sheetMessages } from '../sheet/messages.ts';

/** Loaded on their own, after the first answer. */
export const laterMessages: readonly MessagesByLocale[] = [
  { es: {}, gl, en },
  appLaterMessages,
  mapMessages,
  sheetMessages,
  logMessages,
  offlineMessages,
];
