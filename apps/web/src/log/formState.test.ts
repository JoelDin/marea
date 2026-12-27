import { HOUR, parseInstant, parseWith, zCatchEntry } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { NOW, conditions, entry, later } from '../offline/testing.ts';
import { check, fromDraft, fromEntry, fromField, toEntry, toField, toNumber, usable } from './formState.ts';

const base = fromDraft(
  { point: null, placeName: null, conditions: null },
  { now: NOW, mode: 'shore', species: 'lubina' },
);
const about = { id: crypto.randomUUID(), now: NOW, before: null, conditions: null };

describe('the hour in the form', () => {
  it('is that of Galicia, whatever the zone of the device', () => {
    expect(toField(NOW)).toBe('2026-12-27T11:20');
    expect(fromField('2026-12-27T11:20')).toBe(NOW);
    expect(fromField('2026-07-01T11:20')).toBe(parseInstant('2026-07-01T09:20Z'));
  });
  it('does not exist in the skipped hour of spring', () => {
    expect(fromField('2026-03-29T02:30')).toBeNull();
    expect(check({ ...base, when: '2026-03-29T02:30' }, NOW)).toEqual({ when: 'log.form.error.whenInvalid' });
  });
  it('keeps the second of the two repeated hours of autumn when an entry already had it', () => {
    const first = parseInstant('2026-10-25T00:30Z');
    expect(fromField('2026-10-25T02:30')).toBe(first);
    expect(fromField(toField(later(first, HOUR)), later(first, HOUR))).toBe(later(first, HOUR));
  });
  it('is the only thing required, and may not be to come', () => {
    expect(check(base, NOW)).toEqual({});
    expect(check({ ...base, when: '' }, NOW)).toEqual({ when: 'log.form.error.whenEmpty' });
    expect(check({ ...base, when: '2026-12-27T12:30' }, NOW)).toEqual({ when: 'log.form.error.whenFuture' });
    // What the import would refuse, the form must not accept.
    expect(check({ ...base, when: '1926-12-27T10:00' }, NOW)).toEqual({ when: 'log.form.error.whenTooOld' });
    expect(fromField('0000-13-45T99:99')).toBeNull();
  });
  it('starts now when the sheet was showing an hour to come, without its conditions', () => {
    const tomorrow = conditions({ t: later(NOW, 20 * HOUR) });
    const draft = { point: null, placeName: null, conditions: tomorrow };
    expect(usable(tomorrow, NOW)).toBeNull();
    expect(fromDraft(draft, { now: NOW, mode: 'shore', species: null }).when).toBe('2026-12-27T11:20');
    const before = { ...draft, conditions: conditions({ t: parseInstant('2026-12-27T07:00Z') }) };
    expect(fromDraft(before, { now: NOW, mode: 'shore', species: null }).when).toBe('2026-12-27T08:00');
  });
});

describe('from the form to an entry and back', () => {
  it('reads numbers with a comma or a point, and refuses the rest', () => {
    expect([
      toNumber('42,5'),
      toNumber('42.5'),
      toNumber(' '),
      toNumber('4 2'),
      toNumber('1e3'),
      toNumber('-3'),
    ]).toEqual([42.5, 42.5, null, NaN, NaN, NaN]);
    expect(check({ ...base, length: '0', weight: 'abc' }, NOW)).toEqual({
      length: 'log.form.error.length',
      weight: 'log.form.error.weight',
    });
  });
  it('gives a valid entry, and the same one after editing nothing', () => {
    const e = entry({ lengthCm: 42.5, notes: 'x', method: 'spinning' });
    const same = toEntry(fromEntry(e, String), { id: e.id, now: NOW, before: e, conditions: e.conditions });
    // Only newer, so that an import keeps it.
    expect(same).toEqual({ ...e, updatedAt: NOW + 1 });
    expect(parseWith(zCatchEntry, same).ok).toBe(true);
  });
  it('leaves no fish in a blank day, even when one had been written', () => {
    const e = toEntry({ ...base, outcome: 'blank', length: '45', weight: '1', released: true }, about);
    expect(e).toMatchObject({
      outcome: 'blank',
      lengthCm: null,
      weightKg: null,
      released: false,
      species: 'lubina',
    });
    expect(parseWith(zCatchEntry, e).ok).toBe(true);
  });
});
