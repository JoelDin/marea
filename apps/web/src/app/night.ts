import { HOUR, toCivilDate } from '@marea/shared';
import { useEffect } from 'react';
import { useI18n } from '../i18n/index.ts';
import { showToast } from '../ui/index.tsx';
import { useApp } from './store.ts';

const KEY = 'marea.nightOffer';
const offered = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    // Without storage it could not be offered only once, so it is not offered.
    return true;
  }
};

/** An hour after sunset, once in the life of the app and only for whoever has not chosen a theme. */
export function useNightOffer(ready: boolean): void {
  const { t } = useI18n();
  const now = useApp((s) => s.now);
  const theme = useApp((s) => s.settings.theme);
  const point = useApp((s) => s.settings.lastPoint);
  useEffect(() => {
    if (!ready || theme !== 'system' || offered()) return;
    let live = true;
    void import('@marea/astro').then(({ sunMoonDay }) => {
      const { dawn, sunset } = sunMoonDay(point, toCivilDate(now));
      const dark = (sunset !== null && now > sunset + HOUR) || (dawn !== null && now < dawn);
      if (!live || !dark || offered()) return;
      localStorage.setItem(KEY, '1');
      showToast({
        message: t('app.night.offer'),
        action: {
          label: t('app.night.accept'),
          run: () => useApp.getState().updateSettings({ theme: 'night' }),
        },
      });
    });
    return () => {
      live = false;
    };
  }, [ready, theme, now, point, t]);
}
