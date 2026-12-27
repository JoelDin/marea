import {
  type LatLon,
  type LessExposedPlace,
  type Spot,
  type TideSeries,
  civilDayBounds,
  distanceKm,
  toCivilDate,
} from '@marea/shared';
import { sunMoonDay } from '@marea/astro';
import { Suspense, lazy, useEffect, useState } from 'react';
import { useServices } from '../app/services.ts';
import { spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { type PointForecast } from '../contracts.ts';
import { compassKey, useFormat, useI18n } from '../i18n/index.ts';
import { List, ListRow, Switch, showToast } from '../ui/index.tsx';
import { DistanceNote, Fold } from './parts.tsx';

const TideCurve = lazy(async () => ({ default: (await import('../sheet/index.ts')).TideCurve }));

/** Tide, sun and moon of today, with no advice. */
function Light({ forecast, point }: { readonly forecast: PointForecast | null; readonly point: LatLon }) {
  const { t } = useI18n();
  const f = useFormat();
  const now = useApp((s) => s.now);
  const time = useApp((s) => s.time);
  const today = toCivilDate(now);
  const day = sunMoonDay(point, today);
  const { data } = useServices();
  const { lat, lon } = point;
  const known = forecast?.tides ?? null;
  const [asked, setAsked] = useState<TideSeries | null>(null);
  // Tide tables outlive the forecast: without one, they are asked for on their own.
  useEffect(() => {
    if (known) return;
    let live = true;
    void data.tides({ lat, lon }).then((r) => live && r.ok && setAsked(r.value.value));
    return () => void (live = false);
  }, [data, known, lat, lon]);
  const series = known ?? asked;
  const { start, end } = civilDayBounds(today);
  const approx = series?.source.kind === 'model' ? '≈ ' : '';
  const turns = series?.turns.filter((x) => toCivilDate(x.t) === today) ?? [];
  return (
    <>
      {series && (
        <Suspense fallback={null}>
          <TideCurve series={series} from={start} to={end} now={now} time={time} />
        </Suspense>
      )}
      <dl className="home-facts">
        {turns.map((x) => (
          <div key={x.t}>
            <dt>{t(x.kind === 'high' ? 'home.light.high' : 'home.light.low')}</dt>
            <dd>
              {approx}
              {f.clock(x.t)}
              {series?.datum === 'lat' && <small>{f.height(x.height)}</small>}
            </dd>
          </div>
        ))}
        {day.sunrise !== null && (
          <div>
            <dt>{t('home.light.sunrise')}</dt>
            <dd>{f.clock(day.sunrise)}</dd>
          </div>
        )}
        {day.sunset !== null && (
          <div>
            <dt>{t('home.light.sunset')}</dt>
            <dd>{f.clock(day.sunset)}</dd>
          </div>
        )}
        <div>
          <dt>{t('home.light.moon')}</dt>
          <dd>{f.percent(day.moonIllumination * 100)}</dd>
        </div>
      </dl>
      {turns.length === 0 && <p className="home-note">{t('home.light.none')}</p>}
      {approx && <p className="home-note">{t('home.light.approx')}</p>}
    </>
  );
}

/** The lowest index a window may have: any recommended hour rings. */
const ANY_WINDOW = 40;
/** Watches the nearest spot, as a favourite with an alert, which is what the app knows how to watch. */
function EaseAlert({ point }: { readonly point: LatLon }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { data, device } = useServices();
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const enabled = useApp((s) => s.settings.alertsEnabled);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [saved, setSaved] = useState(false);
  const { lat, lon } = point;
  useEffect(() => {
    let live = true;
    void data.spots().then((r) => {
      if (!live || !r.ok) return;
      const near = r.value
        .filter((s) => s.spot.mode === mode)
        .map((s) => ({ spot: s.spot, km: distanceKm({ lat, lon }, s.spot) }));
      setSpot(near.length ? near.reduce((a, b) => (b.km < a.km ? b : a)).spot : null);
    });
    return () => void (live = false);
  }, [data, mode, lat, lon]);
  const id = spot && `ease-${spot.id}`;
  useEffect(() => {
    if (!id) return;
    let live = true;
    const read = () =>
      void device.favourites().then((r) => {
        if (live && r.ok) setSaved(r.value.some((x) => x.id === id && x.alertFrom !== null));
      });
    read();
    const stop = device.subscribe(read);
    return () => {
      live = false;
      stop();
    };
  }, [device, id]);
  if (!spot || !id) return null;
  const name = spotName(spot, i18n);
  const change = async (on: boolean) => {
    const { now, updateSettings } = useApp.getState();
    const r = on
      ? await device.saveFavourite({
          id, name: name.slice(0, 120), lat: spot.lat, lon: spot.lon, alertFrom: ANY_WINDOW, addedAt: now,
        }) // prettier-ignore
      : await device.removeFavourite(id);
    if (!r.ok) return showToast({ message: t('home.alert.failed') });
    if (on) updateSettings({ alertsEnabled: true });
  };
  return (
    <Switch
      label={t('home.alert.title')}
      detail={t('home.alert.note', { place: name })}
      checked={saved && enabled}
      onChange={(on) => void change(on)}
    />
  );
}

/** What stays true when nothing can be recommended. */
export function StillUseful({
  forecast,
  point,
  lessExposed,
  alert,
}: {
  readonly forecast: PointForecast | null;
  readonly point: LatLon;
  readonly lessExposed: readonly LessExposedPlace[];
  readonly alert: boolean;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const waveFrom = forecast?.hours[0]?.shown.waveFrom ?? null;
  return (
    <section className="home-part" aria-labelledby="home-still">
      <h3 id="home-still">{t('home.still')}</h3>
      {alert && <EaseAlert point={point} />}
      <Fold icon="tide" title={t('home.light.title')}>
        <Light forecast={forecast} point={point} />
      </Fold>
      {lessExposed.length > 0 && waveFrom !== null && (
        <Fold icon="shelter" title={t('home.lessExposed.title')}>
          <p className="home-advice">
            {t('home.lessExposed.notAdvice', { bearing: t(compassKey(waveFrom, 'long')) })}
          </p>
          <ul className="home-places">
            {lessExposed.map((p) => (
              <li key={p.spotId}>
                <span>
                  {p.name}
                  {p.near && <small>{p.near}</small>}
                </span>
                <span>{f.distance(p.distanceKm)}</span>
              </li>
            ))}
          </ul>
          <p className="home-note">
            <DistanceNote />
          </p>
        </Fold>
      )}
      <List>
        <ListRow icon="log" title={t('home.log')} onClick={() => useApp.getState().navigate('log')} />
      </List>
    </section>
  );
}
