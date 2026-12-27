import { type EmptyReason, type Freshness, type SafetyLevel } from '@marea/shared';
import { type ReactNode, useEffect, useState } from 'react';
import {
  type ErrorNoteProps,
  type IconName,
  type LoadableViewProps,
  type ScoreBadgeProps,
} from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Button } from './buttons.tsx';
import { Icon } from './icons.tsx';

type Band = NonNullable<ScoreBadgeProps['band']>;
const FILLED: Record<Band, number> = { high: 3, medium: 2, low: 1 };

/** Three blocks and always the word. `cause` is the sentence that explains a low band. */
export function Confidence({
  band,
  size = 'small',
  cause,
}: {
  readonly band: Band;
  readonly size?: 'small' | 'large';
  readonly cause?: string;
}) {
  const { t } = useI18n();
  return (
    <span className="ui-confidence" data-size={size}>
      <span className="ui-blocks" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <i key={n} data-on={n <= FILLED[band] || undefined} />
        ))}
      </span>
      <span>
        {t(size === 'large' ? `ui.confidence.word.${band}` : `ui.confidence.${band}`)}
        {cause && `: ${cause}`}
      </span>
    </span>
  );
}

/** Numbers lose their false precision when confidence is low: 77 becomes "≈75". */
export const shownScore = (score: number, band: ScoreBadgeProps['band']): string =>
  band === 'low' ? `≈${Math.round(score / 5) * 5}` : String(Math.round(score));

/** The index as a figure in ink. A blocked place shows the octagon and never a number. */
export function ScoreBadge({ score, band, blocked, size = 'small' }: ScoreBadgeProps) {
  const { t } = useI18n();
  if (blocked)
    return (
      <span className="ui-score" data-size={size} data-blocked>
        <Icon name="danger" size={size === 'large' ? 44 : 24} />
        <span className={size === 'large' ? undefined : 'ui-hidden'}>{t('ui.notRecommended')}</span>
      </span>
    );
  if (score === null)
    return (
      <span className="ui-score" data-size={size}>
        <span aria-hidden="true">–</span>
        <span className="ui-hidden">{t('ui.noData')}</span>
      </span>
    );
  return (
    <span className="ui-score" data-size={size} data-band={band ?? undefined}>
      <span className="ui-hidden">{t('ui.index')} </span>
      {shownScore(score, band)}
    </span>
  );
}

const TONE_ICON = { info: 'info', caution: 'warning', danger: 'danger' } as const;
/** A boxed note. Only `danger` has a 3 px border; use it for "No recomendado" and its cause. */
export function Notice({
  tone = 'info',
  title,
  children,
  icon,
  actions,
  alert,
}: {
  // prettier-ignore
  readonly tone?: 'info' | 'caution' | 'danger';
  readonly title?: string;
  readonly children?: ReactNode;
  readonly icon?: IconName;
  readonly actions?: ReactNode;
  /** Announced at once. Only for a danger that has just appeared. */
  readonly alert?: boolean;
}) {
  return (
    <div className="ui-notice" data-tone={tone} role={alert ? 'alert' : undefined}>
      <Icon name={icon ?? TONE_ICON[tone]} size={tone === 'danger' ? 32 : 24} />
      <div>
        {title && <p className="ui-notice-title">{title}</p>}
        {children && <div className="ui-notice-body">{children}</div>}
        {actions && <div className="ui-actions">{actions}</div>}
      </div>
    </div>
  );
}

interface MoreErrorNoteProps extends ErrorNoteProps {
  /** Seconds, when the server said how long to wait. */
  readonly retryAfter?: number;
}
/** An error stays in the part where it happened: this replaces that part, never the screen. */
export function ErrorNote({ code, onRetry, retryAfter }: MoreErrorNoteProps) {
  const { t } = useI18n();
  const f = useFormat();
  return (
    <div className="ui-state" role="alert">
      <Icon name={code === 'offline' ? 'offline' : 'warning'} />
      <div>
        <p className="ui-notice-title">{t(`error.${code}.title`)}</p>
        <p>
          {code === 'rateLimited' && retryAfter
            ? t('ui.waitThenRetry', {
                time: retryAfter < 60 ? `${Math.ceil(retryAfter)}\u202fs` : f.duration(retryAfter * 1000),
              })
            : t(`error.${code}.body`)}
        </p>
        {onRetry && (
          <div className="ui-actions">
            <Button onClick={onRetry}>{t('ui.retry')}</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Nothing to show, and what to do about it. `title` replaces the general one: "Nada con «Esteiro»". */
export function EmptyNote({
  reason,
  title,
  actions,
}: {
  readonly reason: EmptyReason;
  readonly title?: string;
  readonly actions?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="ui-state">
      <div>
        <p className="ui-notice-title">{title ?? t(`empty.${reason}.title`)}</p>
        <p>{t(`empty.${reason}.body`)}</p>
        {actions && <div className="ui-actions">{actions}</div>}
      </div>
    </div>
  );
}

/** "hace 40 min", "actualizando…" or, with a clock, "Previsión de hace 9 h". */
export function Age({
  freshness,
  refreshing,
  offline,
}: {
  readonly freshness: Freshness;
  readonly refreshing?: boolean;
  readonly offline?: boolean;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const age = f.age(freshness.ageMs);
  if (offline)
    return (
      <span className="ui-age" data-strong>
        <Icon name="offline" size={20} />
        {t('ui.age.offline', { age })}
      </span>
    );
  if (refreshing) return <span className="ui-age">{t('ui.age.refreshing')}</span>;
  if (freshness.level === 'fresh') return <span className="ui-age">{t('ui.age.fresh', { age })}</span>;
  return (
    <span className="ui-age" data-strong>
      <Icon name="clock" size={20} />
      {t(freshness.level === 'stale' ? 'ui.age.stale' : 'ui.age.expired', { age })}
    </span>
  );
}

const SAFETY_ICON: Record<SafetyLevel, IconName> = {
  ok: 'wave',
  caution: 'warning',
  unknown: 'unknown',
  danger: 'danger',
};
/** First line of the plate. It cannot be dismissed, and no level has a tick: "within the limit" is not "safe". */
export function SafetyLine({
  level,
  children,
  age,
}: {
  readonly level: SafetyLevel;
  readonly children: ReactNode;
  readonly age?: ReactNode;
}) {
  return (
    <p className="ui-safety" data-level={level}>
      <Icon name={SAFETY_ICON[level]} size={20} />
      <span>{children}</span>
      {age}
    </p>
  );
}

/** Flat block in the place of something that is coming. It does not shimmer. Sizes in CSS units. */
export function Skeleton({
  width = '100%',
  height = '1em',
}: {
  readonly width?: string;
  readonly height?: string;
}) {
  return <span className="ui-skeleton" aria-hidden="true" style={{ width, height }} />;
}
/** Skeletons with words for who cannot see them, and for everybody after 8 seconds. */
export function Loading({ children, label }: { readonly children?: ReactNode; readonly label?: string }) {
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="ui-loading" aria-busy="true">
      <p role="status" className={slow ? 'ui-loading-slow' : 'ui-hidden'}>
        {slow ? t('ui.loadingSlow') : (label ?? t('ui.loading'))}
      </p>
      {children}
    </div>
  );
}

export function LoadableView<T>({ state, skeleton, onRetry, children }: LoadableViewProps<T>): ReactNode {
  const { t } = useI18n();
  const f = useFormat();
  switch (state.status) {
    case 'idle':
    case 'loading':
      return <Loading>{skeleton}</Loading>;
    case 'empty':
      return <EmptyNote reason={state.reason} />;
    case 'error':
      return (
        <ErrorNote
          code={state.error.code}
          {...(state.error.retryAfter === undefined ? {} : { retryAfter: state.error.retryAfter })}
          {...(state.error.retryable && onRetry ? { onRetry } : {})}
        />
      );
    case 'ready': {
      const { freshness, refreshing, refreshError } = state;
      const age = f.age(freshness.ageMs);
      return (
        <>
          {refreshError && !refreshing ? (
            <p className="ui-old">
              <Icon name="clock" size={20} />
              {t('ui.age.refreshFailed', { age })}
            </p>
          ) : (
            freshness.level !== 'fresh' && (
              <p className="ui-old">
                <Age freshness={freshness} refreshing={refreshing} />
              </p>
            )
          )}
          {children(state.value, freshness)}
        </>
      );
    }
  }
}
