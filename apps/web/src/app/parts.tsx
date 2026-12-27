import { type ComponentType, lazy } from 'react';
import { loadMessages } from '../i18n/index.ts';

/** A part with its texts, fetched the first time it is drawn. */
const part = <P,>(load: () => Promise<ComponentType<P>>) =>
  lazy(async () => {
    const [component] = await Promise.all([load(), loadMessages()]);
    return { default: component };
  });

const map = () => import('../map/index.ts');
const sheet = () => import('../sheet/index.ts');
const dialogs = () => import('./Dialogs.tsx');

export const MapView = part(async () => (await map()).MapView);
export const Search = part(async () => (await map()).Search);
export const PlaceSheet = part(async () => (await sheet()).PlaceSheet);
export const CompareSheet = part(async () => (await sheet()).CompareSheet);
export const LogView = part(async () => (await import('../log/LogView.tsx')).LogView);
export const CatchFormHost = part(async () => (await import('../log/CatchForm.tsx')).CatchFormHost);
export const AlertsHost = part(async () => (await import('../offline/AlertsHost.tsx')).AlertsHost);
export const ConnectionNote = part(
  async () => (await import('../offline/ConnectionLine.tsx')).ConnectionNote,
);
export const ConnectionBar = part(async () => (await import('./ConnectionBar.tsx')).ConnectionBar);
export const SpeciesDialog = part(async () => (await dialogs()).SpeciesDialog);
export const LayersDialog = part(async () => (await dialogs()).LayersDialog);
export const MoreDialog = part(async () => (await dialogs()).MoreDialog);
export const FavouritesDialog = part(async () => (await import('./Favourites.tsx')).FavouritesDialog);
export const SettingsView = part(async () => (await import('./Settings.tsx')).SettingsView);
export const AboutView = part(async () => (await import('./About.tsx')).AboutView);
