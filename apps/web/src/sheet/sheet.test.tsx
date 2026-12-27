import 'fake-indexeddb/auto';
import { DEFAULT_SETTINGS, type Meta, HOUR, utcMs } from '@marea/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, XOVE } from '../../../../packages/scoring/src/testWorld.ts';
import { ServicesContext } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { type DataClient, type Services } from '../contracts.ts';
import { useFormHost } from '../log/host.ts';
import { DB_NAME, closeDb } from '../offline/db.ts';
import { createDeviceStore } from '../offline/device.ts';
import { createScoreClient } from '../score/client.ts';
import { type FakeData, fakeData, fakeWorkers } from '../score/testing.ts';
import { ToastHost } from '../ui/index.tsx';
import { CompareSheet, PlaceSheet } from './index.ts';

const meta = {
  version: 't',
  mode: 'live',
  now: NOW,
  fixedNow: NOW,
  budgetExhausted: false,
} as unknown as Meta;
let sea: FakeData;
const services = (fake: FakeData): Services => {
  const data: DataClient = {
    ...fake.client,
    speciesRecords: () =>
      Promise.resolve({
        ok: true,
        value: {
          version: 1,
          retrieved: '2026-12-27',
          attribution: [],
          cells: [{ south: 43.5, west: -7.5, counts: { lubina: 3 }, allSpecies: 9 }],
        },
      }),
  };
  return {
    data,
    score: createScoreClient(data, fakeWorkers().make),
    device: createDeviceStore(),
    areas: {},
  } as unknown as Services;
};
const show = (fake: FakeData, what = <PlaceSheet point={XOVE} name="Punta de Xove" />) =>
  render(
    <ServicesContext value={services(fake)}>
      {what}
      <ToastHost />
    </ServicesContext>,
  );
beforeEach(async () => {
  await closeDb();
  await deleteDB(DB_NAME);
  localStorage.clear();
  useApp
    .getState()
    .restore({ ...DEFAULT_SETTINGS, species: 'lubina', speciesChosen: true, mode: 'shore' }, {});
  useApp.getState().setMeta(meta);
  useApp.getState().setTime(NOW, false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a place in a calm sea', () => {
  beforeEach(async () => {
    sea = await fakeData({ waves: 0.2, wind: 0.4 });
  });
  it('shows an index whose factors add up, and what is missing', async () => {
    show(sea);
    const section = (await screen.findByRole('heading', { name: 'De qué depende' })).closest('section')!;
    fireEvent.click(within(section).getByRole('button', { name: /Ver los/ }));
    const rows = [...section.querySelectorAll('.sheet-factors > li')];
    const lost = rows.reduce((sum, li) => sum + Number(/−(\d+)/.exec(li.textContent)?.[1] ?? 0), 0);
    const total = Number(/= ≈?(\d+)/.exec(section.querySelector('.sheet-total')!.textContent)![1]);
    if (!section.textContent.includes('≈')) expect(100 - lost).toBe(total);
    expect(rows).toHaveLength(12);
  });
  it('moves the hour from the keyboard on the tide curve, and reads it', async () => {
    show(sea);
    const slider = await screen.findByRole('slider', { name: /Altura de la marea/ });
    const before = slider.getAttribute('aria-valuetext');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    await waitFor(() => expect(useApp.getState().time).toBe(NOW + HOUR));
    expect(slider.getAttribute('aria-valuetext')).not.toBe(before);
    expect(slider.getAttribute('aria-valuetext')).toMatch(/\d\d:\d\d: .+\sm, (subiendo|bajando|parada)/);
  });
  it('saves the place once and undoes it', async () => {
    show(sea);
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardada' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByRole('button', { name: 'Guardada' })).toBeTruthy();
  });
  it('opens the log with the conditions on screen', async () => {
    show(sea);
    fireEvent.click(await screen.findByRole('button', { name: 'Anotar captura' }));
    const { open } = useFormHost.getState();
    expect(open).toMatchObject({
      kind: 'new',
      draft: { placeName: 'Punta de Xove', conditions: { t: NOW } },
    });
  });
  it('shares the place and the hour, never the index', async () => {
    const writeText = vi.fn((_: string) => Promise.resolve());
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText } }),
    );
    show(sea);
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir' }));
    await screen.findByText('Enlace copiado');
    const text = writeText.mock.calls[0]![0];
    expect(text).toContain('Punta de Xove');
    expect(text).toMatch(/\?p=[\d.,-]+&t=2026-12-27T\d\d&s=lubina&m=shore$/);
    expect(text).not.toMatch(/índice|de 100/i);
  });
  it('gives the rules with their source and date', async () => {
    show(sea);
    expect(await screen.findByText(/Talla mínima: 42 cm/)).toBeTruthy();
    expect(screen.getAllByText(/Comprobado el 27 dic 2026/).length).toBeGreaterThan(1);
    expect(screen.getByRole('link', { name: /RD 347\/2011/ }).getAttribute('href')).toMatch(
      /^https:\/\/www\.boe\.es/,
    );
  });
  it('compares two places', async () => {
    show(sea, <CompareSheet points={[XOVE, { lat: XOVE.lat, lon: XOVE.lon + 0.01 }]} />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getByRole('rowheader', { name: 'Olas' })).toBeTruthy();
  });
  it('tells an answer that has run out from a current one', async () => {
    show(sea);
    await screen.findByRole('heading', { name: 'De qué depende' });
    sea.rules.set('forecast', 'offline');
    act(() => useApp.setState({ now: utcMs(NOW + 40 * HOUR), time: utcMs(NOW + 40 * HOUR) }));
    await waitFor(() => expect(document.querySelector('.sheet-figure')).toBeNull());
    expect(screen.queryByText('Mejores ratos de la semana aquí')).toBeNull();
  });
});

describe('a place in danger', () => {
  it('leads with the danger and reads as no recommendation anywhere', async () => {
    show(await fakeData({ waves: 2 }));
    await screen.findByText('No recomendado');
    const all = document.querySelector('.sheet')!.textContent;
    expect(all).toContain('Mantente lejos de la orilla');
    expect(all).toMatch(/Índice retirado/);
    expect(document.querySelector('.sheet-figure')).toBeNull();
    expect(all).not.toMatch(/Condiciones (buenas|muy buenas)|favorece|Mejores ratos/);
    expect(all).toMatch(/Sin contar la seguridad saldría \d+\. No es una recomendación\./);
    expect(all.indexOf('No recomendado')).toBeLessThan(all.indexOf('Índice de condiciones'));
  });
});

describe('without a forecast', () => {
  it('says what happened, keeps the tide and the rules, and tries again', async () => {
    sea = await fakeData();
    sea.rules.set('forecast', 'upstreamDown');
    show(sea);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(await screen.findByRole('slider', { name: /Altura de la marea/ })).toBeTruthy();
    expect(screen.getByText(/Talla mínima/)).toBeTruthy();
    sea.rules.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'De qué depende' })).toBeTruthy();
  });
});
