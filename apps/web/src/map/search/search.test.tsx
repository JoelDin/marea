import { readFileSync } from 'node:fs';
import { type Place, zGazetteer, DEFAULT_SETTINGS, err, ok, appError } from '@marea/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext } from '../../app/services.ts';
import { useApp } from '../../app/store.ts';
import { type Services } from '../../contracts.ts';
import { indexPlaces, nearbyPlaces, onlineHits, searchPlaces, words } from './match.ts';
import { Search } from './Search.tsx';

const place = (id: string, name: string, kind: Place['kind'], lat: number, lon: number): Place => ({
  id,
  name,
  kind,
  lat,
  lon,
  alt: [],
});
const gazetteer = {
  source: '',
  licence: '',
  retrieved: '',
  places: [
    place('1', 'Praia de Esteiro', 'beach', 43.71, -7.56),
    place('2', 'Esteiro', 'village', 43.4, -8.2),
    place('3', 'Cabo de San Cibrao', 'cape', 43.7, -7.46),
    place('4', 'Praia do Rostro', 'beach', 42.97, -9.26),
    place('5', 'Xove', 'town', 43.68, -7.51),
  ],
};
const near = { lat: 43.7, lon: -7.5 };

describe('before typing', () => {
  it('offers the places around, nearest first, without villages', () => {
    const names = nearbyPlaces(indexPlaces(gazetteer), near, 3).map((h) => h.name);
    expect(names).toEqual(['Xove', 'Cabo de San Cibrao', 'Praia de Esteiro']);
  });
});
describe('the committed list', () => {
  const all = indexPlaces(zGazetteer.parse(JSON.parse(readFileSync('data/v1/gazetteer.json', 'utf8'))));
  it.each([
    ['Finisterre', 'Fisterra'], ['finist', 'Fisterra'], ['Sangenjo', 'Sanxenxo'], ['Islas Cíes', 'Illas Cíes'],
    ['Playa de las Catedrales', 'Praia das Catedrais'], ['Riveira', 'Ribeira'], ['Vivero', 'Viveiro'],
    ['La Guardia', 'A Guarda'], ['Puerto del Barquero', 'Porto do Barqueiro'], ['Bayona', 'Baiona'],
  ])('finds %s', (typed, name) => {
    expect(searchPlaces(all, typed, near)[0]?.name).toBe(name);
  }); // prettier-ignore
});
describe('Spanish names', () => {
  it('finds San Cibrao when it is written San Ciprián', () => {
    expect(searchPlaces(indexPlaces(gazetteer), 'San Ciprián', near)[0]?.name).toBe('Cabo de San Cibrao');
  });
});
const index = indexPlaces(gazetteer);
const names = (q: string) => searchPlaces(index, q, near).map((h) => h.name);

describe('names', () => {
  it('ignores accents, joining words and the language of the generic word', () => {
    expect(words('Praia do Rostro')).toEqual(words('Playa de Rostro'));
    expect(names('cabo san cibráo')).toEqual(['Cabo de San Cibrao']);
    expect(names('rost')).toEqual(['Praia do Rostro']);
  });
  it('puts the beach of a name before a far village', () => {
    expect(names('esteiro')).toEqual(['Praia de Esteiro', 'Esteiro']);
  });
  it('tells the nearest town and never repeats a place found online', () => {
    const own = searchPlaces(index, 'esteiro', near);
    expect(own[0]!.near).toBe('Xove');
    const online = { results: [
      { name: 'Playa de Esteiro', detail: 'Xove', lat: 43.712, lon: -7.561, source: 'photon' as const },
      { name: 'Esteiro', detail: 'Muros', lat: 42.79, lon: -8.98, source: 'photon' as const },
    ] }; // prettier-ignore
    expect(onlineHits(online, own, near).map((h) => h.near)).toEqual(['Muros']);
  });
});

describe('search box', () => {
  const geocode = vi.fn(() => Promise.resolve(err(appError('timeout'))));
  const services = {
    data: { gazetteer: () => Promise.resolve(ok(gazetteer)), geocode },
    device: { favourites: () => Promise.resolve(ok([])) },
  } as unknown as Services;
  beforeEach(() =>
    useApp.setState({
      online: true,
      settings: { ...DEFAULT_SETTINGS, recentSearches: [{ name: 'Foz', lat: 43.57, lon: -7.25 }] },
    }),
  );
  afterEach(cleanup);
  const open = (onChoose = vi.fn()) => {
    render(
      <ServicesContext value={services}>
        <Search onChoose={onChoose} />
      </ServicesContext>,
    );
    return { field: screen.getByRole('combobox'), onChoose };
  };

  it('offers the last searches before typing', () => {
    open();
    expect(screen.getByRole('option').textContent).toContain('Foz');
  });
  it('chooses with the keyboard and remembers the place', async () => {
    const { field, onChoose } = open();
    fireEvent.change(field, { target: { value: 'esteiro' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2));
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0]!.id);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledWith({ lat: 43.71, lon: -7.56 }, 'Praia de Esteiro');
    expect(useApp.getState().settings.recentSearches.map((r) => r.name)).toEqual(['Praia de Esteiro', 'Foz']);
  });
  it('keeps the bundled answers when the online search fails, and says so', async () => {
    const { field } = open();
    fireEvent.change(field, { target: { value: 'esteiro' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('no responde'));
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
  it('empties the field with Escape before the dialog hears it', () => {
    const { field } = open();
    fireEvent.change(field, { target: { value: 'es' } });
    expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(false);
    expect((field as HTMLInputElement).value).toBe('');
    expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(true);
  });
});
