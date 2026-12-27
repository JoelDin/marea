import { useFormat, useI18n } from '../i18n/index.ts';
import { ExternalLink, Icon, Notice } from '../ui/index.tsx';
import { useConnection, useWarningTitle } from './useConnection.ts';
import './offline.css';

/** One line, always there: how old the forecast is and whether there is a signal. */
export function ConnectionLine() {
  const { status } = useConnection();
  return <Line status={status} />;
}
function Line({ status }: { readonly status: ReturnType<typeof useConnection>['status'] }) {
  const { t } = useI18n();
  const f = useFormat();
  const plain = !status.offline && status.age?.level === 'fresh';
  return (
    <p className="offline-line" role="status" data-strong={!plain || undefined}>
      {!plain && <Icon name={status.offline ? 'offline' : 'clock'} size={20} />}
      {t(status.key, { age: status.age ? f.age(status.age.ageMs) : '' })}
    </p>
  );
}

/**
 * The line, plus what the user must know when the forecast no longer helps: it recommends nothing, the tide is
 * still right, and an official warning that was read stays until its own end.
 */
export function ConnectionNote() {
  const { t } = useI18n();
  const f = useFormat();
  const { status, nextTurn, warnings } = useConnection();
  const titleOf = useWarningTitle();
  return (
    <div className="offline-note">
      <Line status={status} />
      {warnings.map((w) => (
        <Notice key={w.id} tone="danger" title={titleOf(w)}>
          <p>
            <q>{w.headline}</q>
          </p>
          <ExternalLink href={w.url} newTab={t('offline.newTab')}>
            {t('offline.warning.source')}
          </ExternalLink>
        </Notice>
      ))}
      {status.age?.level === 'expired' && (
        <Notice tone="caution" title={t('offline.expired.title')}>
          <p>{t('offline.expired.body', { age: f.age(status.age.ageMs) })}</p>
        </Notice>
      )}
      {!status.mayRecommend && nextTurn && (
        <p className="offline-line" data-strong>
          <Icon name={nextTurn.kind === 'high' ? 'tideRising' : 'tideFalling'} size={20} />
          {t(`offline.tide.${nextTurn.kind}`, {
            time: f.clock(nextTurn.t),
            height: f.height(nextTurn.height),
          })}
        </p>
      )}
    </div>
  );
}
