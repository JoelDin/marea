import { type LatLon, type SpotWithGround, type UtcMs, distanceKm, encodeView } from '@marea/shared';
import { useState } from 'react';
import { useFavourites } from '../app/Favourites.tsx';
import { useServices } from '../app/services.ts';
import { sitePath } from '../app/site.ts';
import { useApp } from '../app/store.ts';
import { type PointForecast } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { openCatchForm } from '../log/host.ts';
import { snapshotOf } from '../score/snapshot.ts';
import { Button, Dialog, IconButton, List, ListRow, showToast } from '../ui/index.tsx';
import { SAME_SPOT_KM, hourAt, namedNear } from './model.ts';

/** The star of one place. The same place saved twice would only confuse. */
function useStar(point: LatLon, name: string) {
  const { t } = useI18n();
  const { device } = useServices();
  const list = useFavourites();
  const saved =
    list && !('code' in list) ? (list.find((f) => distanceKm(f, point) < SAME_SPOT_KM) ?? null) : null;
  const failed = (code: string) => showToast({ message: t(`error.${code}.title`) });
  const toggle = async () => {
    if (saved) {
      const r = await device.removeFavourite(saved.id);
      if (!r.ok) return failed(r.error.code);
      return showToast({
        message: t('sheet.actions.removedToast'),
        action: { label: t('sheet.actions.undo'), run: () => void device.saveFavourite(saved) },
      });
    }
    const r = await device.saveFavourite({
      id: crypto.randomUUID(),
      name: name.slice(0, 120),
      lat: point.lat,
      lon: point.lon,
      alertFrom: null,
      addedAt: useApp.getState().now,
    });
    if (!r.ok) return failed(r.error.code);
    showToast({ message: t('sheet.actions.savedToast') });
  };
  return { saved: saved !== null, toggle: () => void toggle() };
}
export function StarButton({ point, name }: { readonly point: LatLon; readonly name: string }) {
  const { t } = useI18n();
  const star = useStar(point, name);
  return (
    <IconButton
      icon={star.saved ? 'favouriteOn' : 'favourite'}
      look="bare"
      label={t('sheet.actions.save')}
      pressed={star.saved}
      onClick={star.toggle}
    />
  );
}

export function Actions({
  point,
  name,
  forecast,
  time,
  danger,
  spots,
}: {
  readonly point: LatLon;
  readonly name: string;
  readonly forecast: PointForecast | null;
  readonly time: UtcMs;
  readonly danger: boolean;
  readonly spots: readonly SpotWithGround[] | null;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const star = useStar(point, name);
  const [picking, setPicking] = useState(false);
  const log = () => {
    const hour = forecast && hourAt(forecast.hours, time);
    openCatchForm({ point, placeName: name, conditions: hour ? snapshotOf(hour, forecast) : null });
  };
  const share = async () => {
    const { settings } = useApp.getState();
    const url = `${location.origin}${sitePath('/')}${encodeView({
      point,
      time,
      species: settings.species,
      mode: settings.mode ?? 'shore',
    })}`;
    // The text carries the danger but never the index: whoever opens the link sees their own forecast.
    const text = t(danger ? 'sheet.actions.shareNotRecommended' : 'sheet.actions.shareText', {
      place: name,
      day: f.day(time),
      time: f.clock(time),
    });
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: name, text, url });
        return;
      } catch (e) {
        // Closing the menu is not a failure. Anything else falls back to copying.
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      showToast({ message: t('sheet.actions.copied') });
    } catch {
      showToast({ message: t('sheet.actions.copyFailed') });
    }
  };
  return (
    <div className="sheet-actions" role="group" aria-label={t('sheet.actions.label')}>
      <Button icon={star.saved ? 'favouriteOn' : 'favourite'} onClick={star.toggle}>
        {t(star.saved ? 'sheet.actions.saved' : 'sheet.actions.save')}
      </Button>
      <Button icon="log" onClick={log}>
        {t('sheet.actions.log')}
      </Button>
      <Button icon="compare" onClick={() => setPicking(true)}>
        {t('sheet.actions.compare')}
      </Button>
      <Button icon="share" onClick={() => void share()}>
        {t('sheet.actions.share')}
      </Button>
      {picking && <PickSecond point={point} spots={spots} onClose={() => setPicking(false)} />}
    </div>
  );
}

function PickSecond({
  point,
  spots,
  onClose,
}: {
  readonly point: LatLon;
  readonly spots: readonly SpotWithGround[] | null;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const list = useFavourites();
  const favourites = (list && !('code' in list) ? list : []).filter(
    (x) => distanceKm(x, point) >= SAME_SPOT_KM,
  );
  const near = namedNear(spots ?? [], point, 9, 60)
    .filter((x) => x.km >= SAME_SPOT_KM)
    .slice(0, 8);
  const choose = (p: LatLon) => {
    onClose();
    useApp.getState().openPanel({ kind: 'compare', points: [point, { lat: p.lat, lon: p.lon }] });
  };
  return (
    <Dialog title={t('sheet.compare.pick')} onClose={onClose}>
      {favourites.length + near.length === 0 && <p>{t('sheet.compare.nothing')}</p>}
      {favourites.length > 0 && (
        <>
          <h3 className="sheet-pick-title">{t('sheet.compare.favourites')}</h3>
          <List>
            {favourites.map((x) => (
              <ListRow
                key={x.id}
                icon="favouriteOn"
                title={x.name}
                figure={f.distance(distanceKm(x, point))}
                onClick={() => choose(x)}
              />
            ))}
          </List>
        </>
      )}
      {near.length > 0 && (
        <>
          <h3 className="sheet-pick-title">{t('sheet.compare.nearby')}</h3>
          <List>
            {near.map((x) => (
              <ListRow
                key={x.spot.id}
                icon={x.spot.mode === 'boat' ? 'boat' : 'shore'}
                title={x.name}
                {...(x.spot.near && x.spot.near !== x.name ? { detail: x.spot.near } : {})}
                figure={f.distance(x.km)}
                onClick={() => choose(x.spot)}
              />
            ))}
          </List>
        </>
      )}
    </Dialog>
  );
}
