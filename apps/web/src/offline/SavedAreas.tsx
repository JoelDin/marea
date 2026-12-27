import { type AppError, type Bounds, type Favourite, type LatLon } from '@marea/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useMap } from '../map/engine/state.ts';
import { type SavedArea } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import {
  Button,
  ConfirmDialog,
  ErrorNote,
  Field,
  IconButton,
  List,
  ListRow,
  RadioList,
  Segmented,
  showToast,
} from '../ui/index.tsx';
import { MAX_AREAS, planArea } from './areas.ts';
import { onChange } from './changes.ts';
import './offline.css';

/** Half the side of the square, in km. */
const SIZES = ['10', '20', '30'] as const;
type Size = (typeof SIZES)[number];
export function boundsAround(p: LatLon, km: number): Bounds {
  const lat = km / 111.2;
  const lon = lat / Math.cos((p.lat * Math.PI) / 180);
  return { west: p.lon - lon, east: p.lon + lon, south: p.lat - lat, north: p.lat + lat };
}

type Progress = { readonly done: number; readonly total: number };

/** "Zonas sin conexión", for the settings screen. Nothing is downloaded until the user presses the button. */
export function SavedAreas() {
  const { t, plural } = useI18n();
  const f = useFormat();
  const { areas, device } = useServices();
  const now = useApp((s) => s.now);
  const online = useApp((s) => s.online);
  const lastSaved = useApp((s) => s.settings.lastPoint);
  // What the map shows, which after a search or a link is not the place kept as one's own.
  const lastPoint = useMap((s) => (s.status === 'ready' ? s.centre : null)) ?? lastSaved;
  const [saved, setSaved] = useState<readonly SavedArea[]>([]);
  const [favourites, setFavourites] = useState<readonly Favourite[]>([]);
  const [centre, setCentre] = useState('map');
  const [size, setSize] = useState<Size>('20');
  const [name, setName] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failure, setFailure] = useState<AppError | null>(null);
  const [removing, setRemoving] = useState<SavedArea | null>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;
    const read = () =>
      void Promise.all([areas.list(), device.favourites()]).then(([list, places]) => {
        if (!mounted) return;
        setSaved(list);
        if (places.ok) setFavourites(places.value);
      });
    read();
    const stopListening = onChange(read);
    return () => {
      mounted = false;
      stopListening();
    };
  }, [areas, device]);
  // Leaving the screen cancels: a download nobody sees is not one the user asked for.
  useEffect(() => () => stop.current?.abort(), []);

  const place = favourites.find((x) => x.id === centre);
  const bounds = useMemo(() => boundsAround(place ?? lastPoint, Number(size)), [place, lastPoint, size]);
  const plan = useMemo(() => planArea(bounds), [bounds]);
  const save = async () => {
    const abort = new AbortController();
    stop.current = abort;
    setFailure(null);
    setProgress({ done: 0, total: plan.tiles });
    const title = name.trim() || place?.name || t('offline.areas.defaultName', { date: f.date(now) });
    let shownAt = 0;
    const r = await areas.save(
      title,
      bounds,
      (done, total) => {
        // A bar needs no more than ten steps a second.
        if (done < total && performance.now() - shownAt < 100) return;
        shownAt = performance.now();
        setProgress({ done, total });
      },
      abort.signal,
    );
    setProgress(null);
    stop.current = null;
    if (abort.signal.aborted) return showToast({ message: t('offline.areas.cancelled') });
    if (!r.ok) return setFailure(r.error);
    setName('');
    showToast({ message: t('offline.areas.saved', { size: f.bytes(r.value.bytes) }) });
  };

  return (
    <div className="offline-areas">
      <p>{t('offline.areas.about')}</p>
      {saved.length > 0 && (
        <List label={t('offline.areas.list')}>
          {saved.map((a) => (
            <ListRow
              key={a.id}
              icon="download"
              title={<bdi>{a.name}</bdi>}
              detail={
                <>
                  <span className="offline-detail">
                    {t('offline.areas.detail', { size: f.bytes(a.bytes), date: f.date(a.savedAt) })}
                  </span>
                  <span className="offline-detail">
                    {t('offline.areas.age', { age: f.age(Math.max(0, now - a.savedAt)) })}
                  </span>
                </>
              }
              actions={
                <IconButton
                  icon="trash"
                  look="bare"
                  label={t('offline.areas.remove', { name: a.name })}
                  onClick={() => setRemoving(a)}
                />
              }
            />
          ))}
        </List>
      )}
      {progress ? (
        <div className="offline-progress">
          <p id="offline-progress">
            {t('offline.areas.progress', { done: f.number(progress.done), total: f.number(progress.total) })}
          </p>
          <progress aria-labelledby="offline-progress" value={progress.done} max={progress.total} />
          <p>{t('offline.areas.stay')}</p>
          <Button onClick={() => stop.current?.abort()}>{t('offline.areas.cancel')}</Button>
        </div>
      ) : saved.length >= MAX_AREAS ? (
        <p>{t('offline.areas.full', { n: f.number(MAX_AREAS) })}</p>
      ) : (
        <div className="offline-new">
          <RadioList
            label={t('offline.areas.centre')}
            value={place ? centre : 'map'}
            onChange={setCentre}
            options={[
              { value: 'map', label: t('offline.areas.centreMap'), icon: 'map' },
              ...favourites.map((x) => ({ value: x.id, label: x.name, icon: 'favouriteOn' as const })),
            ]}
          />
          <Segmented
            label={t('offline.areas.size')}
            value={size}
            options={SIZES.map((v) => ({ value: v, label: f.distance(Number(v)) }))}
            onChange={setSize}
          />
          <Field
            label={t('offline.areas.name')}
            maxLength={120}
            value={name}
            placeholder={place?.name ?? ''}
            onChange={(e) => setName(e.target.value)}
          />
          <p role="status">
            {plan.tooLarge
              ? t('offline.areas.tooLarge')
              : plural('offline.areas.estimate', plan.tiles, { size: f.bytes(plan.bytes) })}
          </p>
          {!online && <p>{t('offline.areas.needsSignal')}</p>}
          <Button
            tone="primary"
            icon="download"
            disabled={plan.tooLarge || !online}
            onClick={() => void save()}
          >
            {t('offline.areas.save')}
          </Button>
        </div>
      )}
      {failure &&
        (failure.code === 'badRequest' ? (
          <p role="alert">{t('offline.areas.tooLarge')}</p>
        ) : (
          <ErrorNote code={failure.code} />
        ))}
      {removing && (
        <ConfirmDialog
          title={t('offline.areas.removeTitle', { name: removing.name })}
          confirmLabel={t('offline.areas.removeConfirm')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            void areas.remove(removing.id);
            setRemoving(null);
          }}
        >
          <p>{t('offline.areas.removeBody')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
