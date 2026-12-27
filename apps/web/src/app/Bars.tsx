import { utcMs } from '@marea/shared';
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { type IconName } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Button, Icon } from '../ui/index.tsx';
import { declineInstall, install, mayOfferInstall, useInstallWay } from './install.ts';
import { linkNotice } from './selectors.ts';
import { useServices } from './services.ts';
import { useApp } from './store.ts';

/** A waiting version, from `registerServiceWorker`. */
let applyUpdate: (() => void) | null = null;
const listeners = new Set<() => void>();
export const offerUpdate = (apply: (() => void) | null): void => {
  applyUpdate = apply;
  for (const l of listeners) l();
};
const useUpdate = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => applyUpdate,
  );

/** Demo and test modes: on every screen, at the very top, and nothing closes it. */
export function DemoStrip() {
  const { t } = useI18n();
  const f = useFormat();
  const meta = useApp((s) => s.meta);
  // The server writes it into the page, so that the strip has its place before anything else arrives.
  const sample = Number(document.documentElement.dataset['sample'] ?? 0);
  const now = meta ? (meta.mode === 'live' ? null : meta.now) : sample > 0 ? utcMs(sample) : null;
  if (now === null) return null;
  return (
    <div className="app-demo">
      <p>
        <b>{t('app.demo', { date: f.date(now) })}</b> <span>{t('app.demo.detail')}</span>
      </p>
    </div>
  );
}

export function Bar({
  icon,
  kind,
  children,
  actions,
}: {
  readonly icon: IconName;
  readonly kind: 'connection' | 'link' | 'update' | 'install';
  readonly children: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="app-bar" data-kind={kind}>
      <Icon name={icon} size={20} />
      <p>{children}</p>
      {actions && <div>{actions}</div>}
    </div>
  );
}

/** Only one at a time, in this order: the hour of the link, a new version, installing (hidden by CSS in danger). */
export function Bars() {
  const { t } = useI18n();
  const f = useFormat();
  const { device } = useServices();
  const linkTime = useApp((s) => s.linkTime);
  const time = useApp((s) => s.time);
  const way = useInstallWay();
  const update = useUpdate();
  const [applying, setApplying] = useState(false);
  const [offered, setOffered] = useState(mayOfferInstall);
  const [collects, setCollects] = useState(false);
  // Someone with a favourite or a catch comes back for a reason: only then is installing worth a question.
  useEffect(() => {
    if (!offered || !way) return;
    void Promise.all([device.favourites(), device.catches()]).then((lists) =>
      setCollects(lists.some((r) => r.ok && r.value.length > 0)),
    );
  }, [device, offered, way]);

  const notice = linkNotice({ linkTime, time });
  if (notice)
    return (
      <Bar
        kind="link"
        icon="clock"
        actions={
          <Button onClick={() => useApp.getState().setTime(useApp.getState().time, false)}>
            {t('app.understood')}
          </Button>
        }
      >
        {t(`app.link.${notice.status}`, { day: f.day(notice.asked), time: f.clock(notice.asked) })}
      </Bar>
    );
  if (update)
    return (
      <Bar
        kind="update"
        icon="download"
        actions={
          <>
            <Button onClick={() => offerUpdate(null)}>{t('app.later')}</Button>
            <Button
              tone="primary"
              busy={applying}
              onClick={() => {
                setApplying(true);
                update();
              }}
            >
              {t(applying ? 'app.update.applying' : 'app.update.apply')}
            </Button>
          </>
        }
      >
        {t('app.update.text')}
      </Bar>
    );
  if (offered && way && collects)
    return (
      <Bar
        kind="install"
        icon="download"
        actions={
          <>
            <Button
              onClick={() => {
                declineInstall();
                setOffered(false);
              }}
            >
              {t(way === 'manual' ? 'app.understood' : 'app.later')}
            </Button>
            {way === 'button' && (
              <Button tone="primary" onClick={() => void install().then(() => setOffered(false))}>
                {t('app.install.action')}
              </Button>
            )}
          </>
        }
      >
        {t('app.install.text')} {way === 'manual' && t('app.install.ios')}
      </Bar>
    );
  return null;
}
