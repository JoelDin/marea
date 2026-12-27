import { useState } from 'react';
import { useApp } from '../../app/store.ts';
import { useI18n } from '../../i18n/index.ts';
import { Dialog, List, ListRow } from '../../ui/index.tsx';

const SOURCES = [
  { name: 'OpenStreetMap', what: 'map.credits.osm', href: 'https://www.openstreetmap.org/copyright' },
  { name: 'OpenFreeMap', what: 'map.credits.openFreeMap', href: 'https://openfreemap.org' },
  { name: 'OpenMapTiles', what: 'map.credits.openMapTiles', href: 'https://openmaptiles.org' },
  { name: 'EMODnet Bathymetry', what: 'map.credits.emodnet', href: 'https://emodnet.ec.europa.eu/en/bathymetry' },
  { name: 'Open-Meteo', what: 'map.credits.openMeteo', href: 'https://open-meteo.com' },
  { name: 'MeteoGalicia', what: 'map.credits.meteogalicia', href: 'https://www.meteogalicia.gal' },
  { name: 'IGN · NGBE', what: 'map.credits.ngbe', href: 'https://www.ign.es' },
] as const; // prettier-ignore

/** Always on the map, as the licences ask: a short name that opens the whole list. */
export function Credits() {
  const { t } = useI18n();
  const photo = useApp((s) => s.settings.layers.includes('photo'));
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="map-credits" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>{photo ? '© OpenStreetMap · PNOA IGN' : '© OpenStreetMap'}</span>
        <span className="ui-hidden">{t('map.credits.open')}</span>
      </button>
      {open && (
        <Dialog title={t('map.credits.title')} onClose={() => setOpen(false)}>
          <List>
            {SOURCES.map((s) => (
              <ListRow key={s.name} title={s.name} detail={t(s.what)} href={s.href} />
            ))}
            {photo && <ListRow title="PNOA" detail={t('map.credits.photo')} href="https://pnoa.ign.es" />}
          </List>
        </Dialog>
      )}
    </>
  );
}
