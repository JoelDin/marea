import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { offerUpdate } from './app/Bars.tsx';
import { Shell } from './app/Shell.tsx';
import { ServicesContext } from './app/services.ts';
import { followPanels } from './app/shell.ts';
import { start } from './app/start.ts';
import { i18nFor, loadLocale } from './i18n/index.ts';
import { useApp } from './app/store.ts';
import { showToast } from './ui/index.tsx';
import './styles/index.css';

/** Every control in every state. The build drops it, with the address that opens it. */
const Gallery =
  import.meta.env.DEV && location.pathname === '/galeria' ? lazy(() => import('./app/Gallery.tsx')) : null;
// Before the router writes the address of the screen.
const query = location.search;
const services = start({
  onUpdate: offerUpdate,
  onStorageFailure: () =>
    showToast({ message: i18nFor(useApp.getState().settings.locale).t('app.fallback.settings') }),
});
followPanels();
// Not a top-level await: the build would cut the first download into many pieces.
void loadLocale(useApp.getState().settings.locale).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ServicesContext value={services}>
        <Suspense>{Gallery ? <Gallery query={query} /> : <Shell />}</Suspense>
      </ServicesContext>
    </StrictMode>,
  ),
);
