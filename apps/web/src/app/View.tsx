import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { type View as ViewName } from '../contracts.ts';
import { useI18n } from '../i18n/index.ts';
import { IconButton, usingKeyboard } from '../ui/index.tsx';
import { useApp } from './store.ts';

/** Frame of the screens that are not the map: a page on phones, a wide panel at the right on a desktop. */
export function View({
  view,
  children,
}: {
  readonly view: Exclude<ViewName, 'map'>;
  readonly children: ReactNode;
}) {
  const { t } = useI18n();
  const title = { log: t('app.view.log'), settings: t('settings.title'), about: t('app.view.about') }[view];
  const heading = useRef<HTMLHeadingElement>(null);
  const back = () => useApp.getState().navigate('map');
  useLayoutEffect(() => {
    if (usingKeyboard()) heading.current?.focus();
  }, []);
  return (
    <section
      className="app-view"
      aria-labelledby="app-view-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) back();
      }}
    >
      <header>
        <IconButton icon="back" look="bare" label={t('app.back')} onClick={back} />
        <h2 id="app-view-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
      </header>
      <div className="app-view-body">
        <div>{children}</div>
      </div>
    </section>
  );
}
