import { parseInstant } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { dateFormat } from './dates.ts';
import { formatFor } from './format.ts';

describe('Galician dates, without Galician data in the browser', () => {
  const madrid = { timeZone: 'Europe/Madrid' } as const;
  it('names every weekday', () => {
    const long = dateFormat('gl', { weekday: 'long', ...madrid });
    const days = [27, 28, 29, 30, 31].map((d) => long.format(parseInstant(`2026-12-${d}T10:00Z`)));
    expect(days).toEqual(['domingo', 'luns', 'martes', 'mércores', 'xoves']);
    expect(long.format(parseInstant('2027-01-01T10:00Z'))).toBe('venres');
    expect(long.format(parseInstant('2027-01-02T10:00Z'))).toBe('sábado');
  });
  it('names every month', () => {
    const f = dateFormat('gl', { month: 'long', ...madrid });
    const months = Array.from({ length: 12 }, (_, m) =>
      f.format(parseInstant(`2026-${String(m + 1).padStart(2, '0')}-15T10:00Z`)),
    );
    expect(months.join(' ')).toBe(
      'xaneiro febreiro marzo abril maio xuño xullo agosto setembro outubro novembro decembro',
    );
  });
  it('writes whole dates in Galician', () => {
    const t = parseInstant('2026-12-28T10:00Z');
    expect(formatFor('gl').dateLong(t)).toBe('luns, 28 de decembro de 2026');
    expect(formatFor('gl').dayShort(t)).toBe('luns 28');
    expect(formatFor('gl').date(t)).toBe('28 dec 2026');
  });
});
