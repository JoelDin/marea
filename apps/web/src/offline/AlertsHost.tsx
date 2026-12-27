import { type Favourite, type FishingWindow, type UtcMs, floorHour } from '@marea/shared';
import { useEffect, useMemo, useState } from 'react';
import { speciesName } from '../app/names.ts';
import { scoreQuery } from '../app/selectors.ts';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Button, Icon, IconButton } from '../ui/index.tsx';
import { shortCause } from '../home/answer.ts';
import { alertFor, alertId } from './alerts.ts';
import './offline.css';

interface Found {
  readonly id: string;
  readonly favourite: Favourite;
  readonly window: FishingWindow;
  readonly validUntil: UtcMs;
}
const SEEN_KEY = 'marea.alertsSeen';
function readSeen(): readonly string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Mounted once by the shell. Works only while the app is open; it never asks for notification permission. */
export function AlertsHost() {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const { device, score } = useServices();
  const enabled = useApp((s) => s.settings.alertsEnabled);
  const species = useApp((s) => s.settings.species);
  const mode = useApp((s) => s.settings.mode);
  const now = useApp((s) => s.now);
  const view = useApp((s) => s.view);
  const hour = floorHour(now);
  const [favourites, setFavourites] = useState<readonly Favourite[]>([]);
  const [found, setFound] = useState<readonly Found[]>([]);
  const [seen, setSeen] = useState(readSeen);

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    const read = () => void device.favourites().then((r) => mounted && r.ok && setFavourites(r.value));
    read();
    const stop = device.subscribe(read);
    return () => {
      mounted = false;
      stop();
    };
  }, [device, enabled]);

  const watched = useMemo(() => favourites.filter((x) => x.alertFrom !== null), [favourites]);
  useEffect(() => {
    if (!enabled || watched.length === 0) return;
    const stop = new AbortController();
    const look = async () => {
      const out: Found[] = [];
      // One after another: this must never compete with what the user is looking at.
      for (const favourite of watched) {
        const state = useApp.getState();
        const r = await score.point(
          { lat: favourite.lat, lon: favourite.lon },
          scoreQuery(state),
          stop.signal,
        );
        if (stop.signal.aborted) return;
        if (!r.ok || r.value.freshness.level === 'expired') continue;
        const window = alertFor(favourite, r.value.value, state.now);
        if (window) {
          out.push({
            id: alertId(favourite, window),
            favourite,
            window,
            validUntil: r.value.value.validUntil,
          });
        }
      }
      setFound(out);
    };
    look().catch(() => undefined);
    return () => stop.abort();
  }, [enabled, watched, score, hour, species, mode]);

  // A verdict ends at the next full hour. Until it has been looked at again, it is not shown.
  const next =
    enabled && view === 'map'
      ? found.find((x) => !seen.includes(x.id) && now < x.validUntil && now < x.window.end)
      : undefined;
  if (!next) return <div role="status" />;
  const dismiss = () => {
    const list = [...seen, next.id].slice(-100);
    setSeen(list);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(list));
    } catch {
      // Without storage it is remembered until the app closes.
    }
  };
  const days = f.daysBetween(now, next.window.start);
  const hours = f.windowInWords(next.window.start, next.window.end);
  return (
    <div role="status">
      <section className="offline-alert" aria-label={t('offline.alert.label')}>
        <Icon name="bell" />
        <div>
          <p className="offline-alert-title">
            {t('offline.alert.title', { place: next.favourite.name, n: f.number(next.window.score) })}
          </p>
          <p>{t(`app.pill.${mode ?? 'shore'}`, { species: speciesName(i18n, next.window.species) })}</p>
          <p>
            {next.window.start <= now
              ? t('offline.alert.now', { hours })
              : days === 0
                ? t('offline.alert.today', { hours })
                : days === 1
                  ? t('offline.alert.tomorrow', { hours })
                  : t('offline.alert.day', { day: f.day(next.window.start), hours })}
          </p>
          <p>
            {next.window.safety.level === 'caution' && next.window.safety.reasons[0]
              ? t('offline.alert.caution', { cause: shortCause(next.window.safety.reasons[0], i18n) })
              : t('offline.alert.withinLimit')}
          </p>
          <div className="ui-actions">
            <Button
              onClick={() => {
                const { openPanel, setTime, flyTo } = useApp.getState();
                const point = { lat: next.favourite.lat, lon: next.favourite.lon };
                openPanel({ kind: 'place', point, name: next.favourite.name });
                flyTo(point);
                setTime(next.window.start, false);
                dismiss();
              }}
            >
              {t('offline.alert.see')}
            </Button>
          </div>
        </div>
        <IconButton icon="close" look="bare" label={t('offline.alert.close')} onClick={dismiss} />
      </section>
    </div>
  );
}
