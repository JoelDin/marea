import { type MessageNamespace, LOCALES, MESSAGE_NAMESPACES, compareMessages } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { MESSAGE_PARTS } from './messages.ts';

describe('messages', () => {
  it('have the same keys and placeholders in the three languages', () => {
    for (const [part] of MESSAGE_PARTS)
      for (const locale of LOCALES) expect(compareMessages(part.es, part[locale]), locale).toEqual([]);
  });
  it('use only the namespaces of their own part, and every namespace has one part', () => {
    for (const [part, own] of MESSAGE_PARTS)
      for (const key of Object.keys(part.es)) expect(own).toContain(key.split('.')[0] as MessageNamespace);
    expect(MESSAGE_PARTS.flatMap(([, own]) => own).sort()).toEqual([...MESSAGE_NAMESPACES].sort());
  });
});
