import { type Messages } from '@marea/shared';
import { appMessages } from '../app/messages.ts';
import { logMessages } from '../log/messages.ts';
import { mapMessages } from '../map/messages.ts';
import { offlineMessages } from '../offline/messages.ts';
import { scoreMessages } from '../score/messages.ts';
import { sheetMessages } from '../sheet/messages.ts';

export const es: Messages = {
  ...appMessages,
  ...mapMessages,
  ...sheetMessages,
  ...logMessages,
  ...offlineMessages,
  ...scoreMessages,
};
