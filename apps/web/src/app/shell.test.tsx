import { DEFAULT_SETTINGS, appError, err, ok, utcMs } from '@marea/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Services } from '../contracts.ts';
import { hideToast } from '../ui/index.tsx';
import { COLOUR_LAYERS, chooseLayer, toggleLayer } from './layers.ts';
import { persistSettings } from './persist.ts';
import { ServicesContext } from './services.ts';
import { Shell } from './Shell.tsx';
import { useApp } from './store.ts';

const broken = () => Promise.resolve(err(appError('internal')));
const none = () => Promise.resolve(ok([]));
/** Only what the shell itself calls. */
const services = {
  data: { meta: broken, gazetteer: broken, spots: broken },
  device: { favourites: none, catches: none, subscribe: () => () => undefined },
  areas: { list: () => Promise.resolve([]) },
  score: {},
} as unknown as Services;
const show = (answer: React.ReactNode) =>
  render(
    <ServicesContext value={services}>
      <Shell answer={answer} />
    </ServicesContext>,
  );
const initial = useApp.getInitialState();

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  useApp.setState(initial, true);
});
afterEach(() => {
  cleanup();
  act(hideToast);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Shell', () => {
  it('keeps a safety line when the answer fails, and recommends nothing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = () => {
      throw new Error('test');
    };
    show(<Broken />);
    expect(screen.getByRole('region', { name: 'Respuesta' }).textContent).toMatch(/Seguridad sin comprobar/);
    const plate = screen.getByRole('region', { name: 'Respuesta' });
    expect(plate.textContent).toMatch(/No recomendamos ninguna zona/);
    expect(within(plate).getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });
  it('says that the data are samples on every screen', () => {
    const now = utcMs(Date.parse('2026-12-27T10:00Z'));
    useApp.getState().setMeta({
      version: '0', mode: 'demo', now, fixedNow: now, budgetExhausted: false, basemapTiles: '',
    }); // prettier-ignore
    show(<p>Respuesta de prueba</p>);
    for (const view of ['map', 'settings', 'about', 'log'] as const) {
      act(() => useApp.getState().navigate(view));
      expect(screen.getByText(/Datos de ejemplo/)).toBeTruthy();
    }
  });
  it('says which hour a link asked for when it is over', () => {
    useApp.setState({ linkTime: utcMs(Date.now() - 48 * 3_600_000) });
    show(null);
    expect(screen.getByText(/ya pasó/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Entendido' })[0]!);
    expect(screen.queryByText(/ya pasó/)).toBeNull();
  });
  it('opens a dialog, closes it with Escape and gives the focus back', async () => {
    show(null);
    const more = screen.getByRole('button', { name: 'Más opciones' });
    more.focus();
    fireEvent.click(more);
    const dialog = await screen.findByRole('dialog', {}, { timeout: 5000 });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(more);
  });
});

describe('layers', () => {
  it('keep one colour layer', () => {
    expect(chooseLayer(['score', 'depth'], COLOUR_LAYERS, 'temperature')).toEqual(['depth', 'temperature']);
    expect(chooseLayer(['score', 'depth'], COLOUR_LAYERS, null)).toEqual(['depth']);
  });
  it('never repeat a line layer', () => {
    expect(toggleLayer(['depth'], 'depth', true)).toEqual(['depth']);
    expect(toggleLayer(['depth'], 'depth', false)).toEqual([]);
  });
});

describe('persistSettings', () => {
  it('keeps what a link shows out of the choices of the user', () => {
    const write = vi.fn(() => ok(undefined));
    useApp.setState({ settings: { ...DEFAULT_SETTINGS, species: 'lubina' } });
    const stop = persistSettings(DEFAULT_SETTINGS, { writeSettings: write }, () => undefined);
    useApp.getState().updateSettings({ theme: 'night' });
    expect(write).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, theme: 'night' });
    stop();
  });
  it('warns once when nothing can be saved', () => {
    const failed = vi.fn();
    const stop = persistSettings(
      DEFAULT_SETTINGS,
      { writeSettings: () => err(appError('storageUnavailable')) },
      failed,
    );
    useApp.getState().updateSettings({ theme: 'night' });
    useApp.getState().updateSettings({ theme: 'dark' });
    expect(failed).toHaveBeenCalledTimes(1);
    stop();
  });
});
