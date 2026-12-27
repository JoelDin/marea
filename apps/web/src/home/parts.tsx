/** Pieces that the sheet of the first screen and the lists share. All of it loads after the first answer. */
import { type LatLon, type RankedSpot, distanceKm } from '@marea/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { distanceOrigin } from '../app/selectors.ts';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { ExternalLink, Icon, Notice } from '../ui/index.tsx';
import './home.css';
import './texts.ts';

const AEMET = 'https://www.aemet.es/es/eltiempo/prediccion/avisos?k=gal';

/** Nearest town or village to where distances are measured from. null while it loads or when it is far. */
export function useReferenceName(): string | null {
  const { data } = useServices();
  const lat = useApp((s) => distanceOrigin(s).point.lat);
  const lon = useApp((s) => distanceOrigin(s).point.lon);
  const [found, setFound] = useState<{ readonly at: string; readonly name: string } | null>(null);
  const at = `${lat} ${lon}`;
  useEffect(() => {
    let live = true;
    const here: LatLon = { lat, lon };
    void data.gazetteer().then((r) => {
      if (!live || !r.ok) return;
      let best: { readonly name: string; readonly km: number } | null = null;
      for (const p of r.value.places) {
        if (p.kind !== 'town' && p.kind !== 'village') continue;
        const km = distanceKm(here, p);
        if (km < (best?.km ?? 25)) best = { name: p.name, km };
      }
      setFound(best && { at, name: best.name });
    });
    return () => void (live = false);
  }, [data, lat, lon, at]);
  return found?.at === at ? found.name : null;
}

/** Said once, above any distance. */
export function DistanceNote() {
  const { t } = useI18n();
  const user = useApp((s) => s.userLocation !== null);
  const place = useReferenceName();
  return (
    <>
      {user
        ? t('home.list.fromUser')
        : place
          ? t('home.list.fromMap', { place })
          : t('home.list.fromMapPlain')}
    </>
  );
}

/** Not being able to read the warnings never looks like "there are none". */
export function WarningsUnread() {
  const { t } = useI18n();
  return (
    <Notice
      icon="unknown"
      title={t('home.warnings.title')}
      actions={
        <ExternalLink href={AEMET} newTab={t('ui.newTab')}>
          {t('home.warnings.link')}
        </ExternalLink>
      }
    >
      {t('home.warnings.body')}
    </Notice>
  );
}
/** A row that opens in place. The browser gives it the keyboard and the state. */
export function Fold({
  icon,
  title,
  children,
  onOpen,
}: {
  readonly icon?: Parameters<typeof Icon>[0]['name'];
  readonly title: string;
  readonly children: ReactNode;
  readonly onOpen?: () => void;
}) {
  return (
    <details className="home-fold" onToggle={(e) => e.currentTarget.open && onOpen?.()}>
      <summary>
        {icon && <Icon name={icon} />}
        <span>{title}</span>
        <Icon name="chevronDown" size={20} />
      </summary>
      <div className="home-fold-body">{children}</div>
    </details>
  );
}

/** Distances that the filters offer, to widen a search that found nothing. */
export const nextDistance = (km: number): number | null => [10, 30, 60].find((d) => d > km) ?? null;

/** Offers what would find more spots: a longer distance, any method. */
export function useWiden() {
  const { t } = useI18n();
  const f = useFormat();
  const km = useApp((s) => s.settings.maxDistanceKm);
  const methods = useApp((s) => s.settings.methods.length);
  const { updateSettings } = useApp.getState();
  const out: { readonly label: string; readonly run: () => void }[] = [];
  if (km !== null) {
    const next = nextDistance(km);
    out.push({
      label: next === null ? t('home.act.noLimit') : t('home.act.wider', { km: f.distance(next) }),
      run: () => updateSettings({ maxDistanceKm: next }),
    });
  }
  if (methods > 0) out.push({ label: t('home.act.methods'), run: () => updateSettings({ methods: [] }) });
  return out;
}

/** The best hour of a spot has the index that every list shows. */
export const peakOf = (r: RankedSpot) => ({ score: r.result.score, band: r.result.confidence.band });
