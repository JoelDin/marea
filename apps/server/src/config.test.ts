import { describe, expect, it } from 'vitest';
import { readConfig } from './config.ts';

describe('readConfig', () => {
  it('works with no variables at all', () => {
    expect(readConfig({})).toMatchObject({ PORT: 8787, MAREA_MODE: 'live', OPEN_METEO_DAILY_BUDGET: 5000 });
  });
  it('treats empty lines as unset', () => {
    expect(readConfig({ PORT: '', MAREA_MODE: '' }).PORT).toBe(8787);
  });
  it('rejects a budget near the provider limit and mock mode in production', () => {
    expect(() => readConfig({ OPEN_METEO_DAILY_BUDGET: '20000' })).toThrow(/OPEN_METEO_DAILY_BUDGET/);
    expect(() => readConfig({ MAREA_MODE: 'mock', NODE_ENV: 'production' })).toThrow(/tests only/);
  });
});
