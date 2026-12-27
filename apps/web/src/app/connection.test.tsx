import { type Freshness, DEFAULT_SETTINGS, FORECAST_GROUPS, appError, err, ok, utcMs } from '@marea/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Services } from '../contracts.ts';
import { ConnectionBar } from './ConnectionBar.tsx';
import { ServicesContext } from './services.ts';
import { useApp } from './store.ts';

const HOUR = 3_600_000;
const show = (ageHours: number) => {
  const now = utcMs(Date.parse('2026-12-27T10:00Z'));
  useApp.setState({ now, settings: DEFAULT_SETTINGS });
  const freshness: Freshness = {
    level: 'fresh',
    ageMs: 0,
    fetchedAt: utcMs(now - ageHours * HOUR),
    via: 'device',
  };
  const groups = Object.fromEntries(FORECAST_GROUPS.map((g) => [g, { fetchedAt: now - ageHours * HOUR }]));
  const failed = () => Promise.resolve(err(appError('serverUnreachable')));
  const services = {
    data: {
      forecast: () => Promise.resolve(ok({ value: { header: { groups } }, freshness })),
      tides: failed,
      warnings: failed,
    },
  } as unknown as Services;
  return render(
    <ServicesContext value={services}>
      <ConnectionBar />
    </ServicesContext>,
  );
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ConnectionBar', () => {
  it('says that the forecast has expired', async () => {
    show(74);
    expect((await screen.findByText(/Previsión caducada/)).textContent).toMatch(/hace 3\sdías/);
  });
  it('is empty while the forecast helps', async () => {
    const { container } = show(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });
});
