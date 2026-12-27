import 'fake-indexeddb/auto';
import {
  type CatchEntry,
  type ConditionsSnapshot,
  DEFAULT_SETTINGS,
  type Meta,
  type Result,
  appError,
  err,
  ok,
} from '@marea/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { type DeviceStore, type Services } from '../contracts.ts';
import { DB_NAME, closeDb } from '../offline/db.ts';
import { createDeviceStore } from '../offline/device.ts';
import { NOW, SECRET, blank, conditions, entry, jpegWith, later } from '../offline/testing.ts';
import { ToastHost } from '../ui/index.tsx';
import { closeForm } from './host.ts';
import { CatchFormHost, DataControls, LogView, openCatchForm } from './index.ts';

vi.mock('../offline/photo.ts', () => ({
  preparePhoto: (file: Blob) => Promise.resolve({ ok: true, value: file }),
}));

const meta: Meta = {
  version: 't',
  mode: 'live',
  now: NOW,
  fixedNow: NOW,
  budgetExhausted: false,
  basemapTiles: '/basemap/tiles.json',
};
const failed = () => Promise.resolve(err(appError('offline')));
let device: DeviceStore;
let snapshotAt: ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<Result<ConditionsSnapshot | null>>>>;
const show = () => {
  const services = {
    device,
    data: { forecast: failed, tides: failed, warnings: failed },
    score: { snapshotAt },
    areas: {},
  } as unknown as Services;
  render(
    <ServicesContext value={services}>
      <LogView />
      <DataControls erase />
      <CatchFormHost />
      <ToastHost />
    </ServicesContext>,
  );
};
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => fireEvent.click(await button(name));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saved = async (): Promise<readonly CatchEntry[]> => {
  const r = await device.catches();
  return r.ok ? r.value : [];
};

/** Everything the page could use to send something out. */
const sent: string[] = [];
beforeEach(async () => {
  await closeDb();
  await deleteDB(DB_NAME);
  localStorage.clear();
  sent.length = 0;
  const record = (...args: unknown[]) => {
    sent.push(JSON.stringify(args));
    return Promise.reject(new TypeError('no network'));
  };
  vi.stubGlobal('fetch', record);
  vi.stubGlobal('WebSocket', record);
  vi.stubGlobal('EventSource', record);
  Object.assign(navigator, { sendBeacon: record });
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation((...args: unknown[]) => {
    sent.push(JSON.stringify(args));
  });
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
  device = createDeviceStore();
  snapshotAt = vi.fn(() => Promise.resolve(ok(conditions())));
  useApp.getState().restore({ ...DEFAULT_SETTINGS, species: 'lubina', speciesChosen: true }, {});
  useApp.getState().setMeta(meta);
});
afterEach(() => {
  closeForm();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the log', () => {
  it('invites to write down blank days when it is empty, and saves one with a single press', async () => {
    show();
    expect(await screen.findByText('Tu diario está vacío')).toBeTruthy();
    await press('Día sin captura');
    await press('Guardar');
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]).toMatchObject({
      outcome: 'blank',
      species: 'lubina',
      caughtAt: NOW - (NOW % 60_000),
      conditions: null,
    });
    expect(await button(/Sin captura · Lubina/)).toBeTruthy();
  });
  it('saves a catch with the conditions the user was looking at, without asking again', async () => {
    show();
    openCatchForm({ point: { lat: 43.7, lon: -7.4 }, placeName: 'Morás', conditions: conditions() });
    await button('Guardar');
    type('Longitud', '45,5');
    await press('Guardar');
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]).toMatchObject({
      lengthCm: 45.5,
      placeName: 'Morás',
      conditions: conditions(),
    });
    expect(snapshotAt).not.toHaveBeenCalled();
  });
  it('asks for the conditions of another hour, and keeps none when that hour is gone', async () => {
    show();
    openCatchForm({ point: { lat: 43.7, lon: -7.4 }, placeName: null, conditions: conditions() });
    await button('Guardar');
    snapshotAt.mockResolvedValue(ok(null));
    type(/Día y hora/, '2026-12-20T09:00');
    expect(await screen.findByText(/No la inventamos/)).toBeTruthy();
    await press('Guardar');
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]!.conditions).toBeNull();
  });
  it('drops the index, not the sea, when the species changes and there is no new answer', async () => {
    show();
    openCatchForm({ point: { lat: 43.7, lon: -7.4 }, placeName: null, conditions: conditions() });
    await button('Guardar');
    snapshotAt.mockResolvedValue(err(appError('offline')));
    type('Especie', 'pulpo');
    await press('Guardar');
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    expect((await saved())[0]!.conditions).toEqual({
      ...conditions(),
      score: null,
      confidence: null,
      factors: {},
    });
  });
  it('never fills in later the conditions of an entry that had none', async () => {
    await device.saveCatch(entry({ conditions: null }), new Map());
    show();
    await press(/Lubina/);
    await button('Guardar');
    type('Notas', 'una nota');
    await press('Guardar');
    await waitFor(async () => expect((await saved())[0]!.notes).toBe('una nota'));
    expect((await saved())[0]!.conditions).toBeNull();
    expect(snapshotAt).not.toHaveBeenCalled();
  });
  it('warns under the minimum size with the official link and the date it was checked', async () => {
    show();
    await press('Anotar captura');
    await button('Guardar');
    expect(screen.queryByText('Por debajo de la talla mínima')).toBeNull();
    type('Longitud', '30');
    expect(await screen.findByText('Por debajo de la talla mínima')).toBeTruthy();
    expect(screen.getByRole('link', { name: /RD 347\/2011/ }).getAttribute('href')).toMatch(/boe\.es/);
    expect(screen.getAllByText(/Comprobado el 27 dic 2026/).length).toBeGreaterThan(0);
    expect(screen.getByText('Declárala en PescaREC en menos de 24 horas')).toBeTruthy();
  });
  it('puts the error under its field, moves the focus there and saves nothing', async () => {
    show();
    await press('Anotar captura');
    await button('Guardar');
    type(/Día y hora/, '2027-01-05T09:00');
    await press('Guardar');
    const field = screen.getByLabelText(/Día y hora/);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Esa hora aún no ha llegado.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(await saved()).toEqual([]);
  });
  it('asks before losing what was written', async () => {
    show();
    await press('Anotar captura');
    await button('Guardar');
    type('Longitud', '44');
    await press('Cerrar');
    await press('Seguir editando');
    expect(screen.getByLabelText<HTMLInputElement>('Longitud').value).toBe('44');
    await press('Cerrar');
    await press('Descartar');
    await waitFor(() => expect(screen.queryByLabelText('Longitud')).toBeNull());
    expect(await saved()).toEqual([]);
  });
  it('brings back a deleted entry with its photo', async () => {
    const id = crypto.randomUUID();
    const e = entry({ photoIds: [id] });
    await device.saveCatch(e, new Map([[id, new Blob([jpegWith('')], { type: 'image/jpeg' })]]));
    show();
    await press(/Lubina/);
    await press('Borrar anotación');
    await waitFor(async () => expect(await saved()).toEqual([]));
    await press('Deshacer');
    await waitFor(async () => expect(await saved()).toEqual([e]));
    expect((await device.photo(id)).ok).toBe(true);
  });
  it('keeps the form open, with everything in it, when the disk is full', async () => {
    show();
    await press('Anotar captura');
    await button('Guardar');
    type('Longitud', '44');
    vi.spyOn(device, 'saveCatch').mockResolvedValue(err(appError('storageFull')));
    await press('Guardar');
    expect(await screen.findByText('No queda espacio')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Longitud').value).toBe('44');
  });
  it('writes names from an import as text, never as part of the page', async () => {
    await device.saveCatch(
      entry({ species: null, otherSpecies: '<img src=x onerror=alert(1)>', placeName: '<b>x</b>' }),
      new Map(),
    );
    show();
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('b, img[src="x"]')).toBeNull();
  });
  it('shows insights from ten entries on, with their doubt', async () => {
    for (let i = 0; i < 9; i++)
      await device.saveCatch(entry({ caughtAt: later(NOW, -i * 86_400_000) }), new Map());
    show();
    expect(await screen.findByText('Falta 1 anotación para empezar a comparar.')).toBeTruthy();
    await device.saveCatch(blank({ caughtAt: later(NOW, -30 * 86_400_000) }), new Map());
    expect(await screen.findByText('9 de 10 días')).toBeTruthy();
  });
});

describe('privacy', () => {
  it('sends nothing, by any way out, while a catch with photo and place is written, edited, exported, erased and imported', async () => {
    show();
    openCatchForm({
      point: { lat: 43.73123, lon: -7.48456 },
      placeName: 'Mi sitio secreto',
      conditions: null,
    });
    await button('Guardar');
    type('Notas', 'nota privada');
    fireEvent.change(document.querySelector('.log-photos input')!, {
      target: { files: [new File([jpegWith(SECRET)], 'IMG_1.jpg', { type: 'image/jpeg' })] },
    });
    await screen.findByAltText('Foto 1 de la captura');
    await press('Guardar');
    await waitFor(async () => expect(await saved()).toHaveLength(1));
    await press(/Mi sitio secreto/);
    await button('Guardar');
    type('Longitud', '50');
    await press('Guardar');
    await waitFor(async () => expect((await saved())[0]!.lengthCm).toBe(50));

    const files: Blob[] = [];
    Object.assign(URL, { createObjectURL: (b: Blob) => (files.push(b), 'blob:x') });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Exportar' }))[0]!);
    await waitFor(() => expect(click).toHaveBeenCalled());
    const file = files.find((b) => b.type === 'application/json')!;
    await press('Borrar todo');
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Borrar todo' }),
    );
    await waitFor(async () => expect(await saved()).toEqual([]));
    fireEvent.change(document.querySelector('.log-data input')!, {
      target: { files: [new File([file], 'marea.json')] },
    });
    await waitFor(async () => expect(await saved()).toHaveLength(1));

    expect((await saved())[0]).toMatchObject({
      placeName: 'Mi sitio secreto',
      notes: 'nota privada',
      lengthCm: 50,
    });
    expect(sent).toEqual([]);
  });
});
