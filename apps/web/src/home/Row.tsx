import { type RankedSpot, type UtcMs } from '@marea/shared';
import { type ReactNode } from 'react';
import { accessNotes, spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Icon, List, ListRow, ScoreBadge } from '../ui/index.tsx';
import { shortCause, windowText } from './answer.ts';
import { hourOf, openSpot } from './open.ts';
import { type Period } from './load.ts';

/** What makes this spot different on the way there. That no access was checked is said once for the whole list. */
export const ownAccess = (r: Pick<RankedSpot, 'spot'>, t: UtcMs) =>
  accessNotes({ access: r.spot.access.filter((a) => a !== 'unverified' && a !== 'boatOnly') }, t);

/** One spot of a list: name, how far, hours in the week view, care needed and index. */
export function SpotRow({
  spot: r,
  period,
  lead,
}: {
  readonly spot: RankedSpot;
  readonly period: Period;
  readonly lead?: ReactNode;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const now = useApp((s) => s.now);
  const any = useApp((s) => s.settings.species === 'any');
  const { score, confidence, species } = r.result;
  const w = r.search.kind === 'windows' ? r.search.windows[0] : undefined;
  // Of the whole window in the week: its best hour may be in daylight and its first one in the dark.
  const { safety } = period === 'week' && w ? w : r.recommendation;
  const reason = safety.level === 'caution' ? safety.reasons[0] : undefined;
  const about = [
    any && t(`species.${species}.name`),
    f.distance(r.distanceKm),
    r.spot.near,
    ...ownAccess(r, now).map(i18n.ref),
  ];
  return (
    <ListRow
      {...(lead === undefined ? {} : { lead })}
      title={spotName(r.spot, i18n)}
      detail={
        <>
          {period === 'week' && (
            <span className="home-hours">
              {w ? (
                <>
                  {f.day(w.start)}, <b>{windowText(w, f)}</b>
                </>
              ) : (
                t(r.search.kind === 'flat' ? 'home.list.flat' : 'home.list.single')
              )}
            </span>
          )}
          <span className="home-about">{about.filter(Boolean).join(' · ')}</span>
          {safety.level === 'caution' && (
            <span className="home-care">
              <Icon name="warning" size={20} />
              {t('home.list.caution', { cause: reason ? shortCause(reason, i18n) : '' })}
            </span>
          )}
        </>
      }
      figure={
        <span className="home-figure">
          <ScoreBadge score={score} band={confidence.band} blocked={!r.recommendation.allowed} />
          <span className="home-swatch" aria-hidden="true">
            <i style={{ width: `${score}%` }} />
          </span>
        </span>
      }
      onClick={() => openSpot(r.spot, hourOf(r, now), i18n)}
    />
  );
}

/** Both lists, from the first screen. */
export function ListLinks() {
  const { t } = useI18n();
  const { openPanel } = useApp.getState();
  return (
    <List>
      <ListRow
        icon="list"
        title={t('home.list.now')}
        onClick={() => openPanel({ kind: 'ranking', period: 'now' })}
      />
      <ListRow
        icon="calendar"
        title={t('home.list.week')}
        onClick={() => openPanel({ kind: 'ranking', period: 'week' })}
      />
    </List>
  );
}
