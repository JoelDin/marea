import { type RankedSpot, type Ranking, BLOCK_REASONS } from '@marea/shared';
import { useEffect, useRef, useState } from 'react';
import { methodName, speciesName } from '../app/names.ts';
import { useShell } from '../app/shell.ts';
import { useApp } from '../app/store.ts';
import { type RankingPanelComponent } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { blockKey } from '../score/text.ts';
import {
  Button,
  Chip,
  EmptyNote,
  ErrorNote,
  List,
  Loading,
  Notice,
  Segmented,
  SheetHead,
  Skeleton,
} from '../ui/index.tsx';
import { type Period, useRanking } from './load.ts';
import { DistanceNote, Fold, WarningsUnread, useWiden } from './parts.tsx';
import { SpotRow } from './Row.tsx';

/** Rows of a group before "Ver más": twenty equal spots help nobody to choose. */
const FIRST_ROWS = 4;

function Group({
  spots,
  size,
  period,
}: {
  readonly spots: readonly RankedSpot[];
  readonly size: number;
  readonly period: Period;
}) {
  const { t, plural } = useI18n();
  const [all, setAll] = useState(false);
  const rank = spots[0]!.tieGroup;
  const shown = all ? spots : spots.slice(0, FIRST_ROWS);
  const hidden = spots.length - shown.length;
  // The button goes away with the press: the focus goes on with the first of the new rows.
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (all) list.current?.querySelectorAll<HTMLElement>('li button')[FIRST_ROWS]?.focus();
  }, [all]);
  const mark = (
    <span className="home-rank">
      <span aria-hidden="true">{rank}</span>
      <span className="ui-hidden">{t('home.list.rank', { rank })}</span>
    </span>
  );
  return (
    <section className="home-group" ref={list}>
      {size > 1 && <h3>{t('home.list.group', { count: size })}</h3>}
      <List>
        {shown.map((r) => (
          <SpotRow key={r.spot.id} spot={r} period={period} lead={mark} />
        ))}
      </List>
      {hidden === 0 && size > spots.length && (
        <p className="home-note">{t('home.list.nearest', { count: spots.length })}</p>
      )}
      {hidden > 0 && (
        <div className="ui-actions">
          <Button icon="chevronDown" onClick={() => setAll(true)}>
            {plural('home.list.more', hidden)}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Blocked spots are counted with their reason, never listed. */
function LeftOut({ excluded }: { readonly excluded: Ranking['excluded'] }) {
  const { t, plural } = useI18n();
  const reasons = BLOCK_REASONS.flatMap((r) => (excluded[r] ? [{ r, count: excluded[r] }] : []));
  const total = reasons.reduce((a, x) => a + x.count, 0);
  if (total === 0) return null;
  return (
    <Fold title={plural('home.list.out', total)}>
      <ul className="home-points">
        {reasons.map(({ r, count }) => (
          <li key={r}>{t('home.list.reason', { reason: t(blockKey(r)), count })}</li>
        ))}
      </ul>
    </Fold>
  );
}

function Nothing({ ranking, period }: { readonly ranking: Ranking; readonly period: Period }) {
  const { t } = useI18n();
  const widen = useWiden();
  const { openPanel } = useApp.getState();
  const unsafe = (ranking.excluded.danger ?? 0) + (ranking.excluded.safetyUnknown ?? 0);
  const total = Object.values(ranking.excluded).reduce((a, n) => a + n, 0);
  if (total === 0)
    return (
      <EmptyNote
        reason="noSpotsMatchFilters"
        actions={widen.map((w) => (
          <Button key={w.label} onClick={w.run}>
            {w.label}
          </Button>
        ))}
      />
    );
  return (
    <>
      <Notice
        tone={ranking.excluded.danger ? 'danger' : 'info'}
        title={t(period === 'now' ? 'home.list.nothingNow' : 'home.list.nothing')}
        actions={
          period === 'now' && unsafe < total ? (
            <Button onClick={() => openPanel({ kind: 'ranking', period: 'week' })}>
              {t('home.act.week')}
            </Button>
          ) : (
            <Button onClick={() => openPanel({ kind: 'home' })}>{t('home.act.sea')}</Button>
          )
        }
      >
        {t(blockKey(BLOCK_REASONS.find((r) => ranking.excluded[r]) ?? 'lowConfidence'))}.
      </Notice>
      <LeftOut excluded={ranking.excluded} />
    </>
  );
}

const RankingPanel: RankingPanelComponent = ({ period }) => {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const [state, retry] = useRanking(period);
  const settings = useApp((s) => s.settings);
  const { species, methods, maxDistanceKm } = settings;
  const pill = t(`app.pill.${settings.mode ?? 'shore'}`, {
    species: species === 'any' ? t('app.pill.any') : speciesName(i18n, species),
  });
  const distance = maxDistanceKm === null ? t('home.list.noLimit') : f.distance(maxDistanceKm);

  const body = () => {
    switch (state.status) {
      case 'loading':
        return (
          <Loading>
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} height="56px" />
            ))}
          </Loading>
        );
      case 'error':
        return (
          <ErrorNote
            code={state.error.code}
            {...(state.error.retryAfter === undefined ? {} : { retryAfter: state.error.retryAfter })}
            {...(state.error.retryable ? { onRetry: retry } : {})}
          />
        );
      case 'ready': {
        const { value: ranking, freshness } = state;
        if (freshness.level === 'expired') return <p className="home-lead">{t('home.noZone')}.</p>;
        // Whatever the engine sends, nothing blocked is ever listed.
        const spots = ranking.ranked.filter((r) => r.recommendation.allowed);
        if (spots.length === 0) return <Nothing ranking={ranking} period={period} />;
        const groups = [...new Set(spots.map((r) => r.tieGroup))];
        return (
          <>
            {spots.some((r) => !r.recommendation.safety.warningsChecked) && <WarningsUnread />}
            <p className="home-note">{t(settings.mode === 'boat' ? 'home.list.look' : 'home.list.access')}</p>
            {groups.map((g) => (
              <Group
                key={`${period} ${g}`}
                spots={spots.filter((r) => r.tieGroup === g)}
                size={ranking.groupSizes[g - 1] ?? 1}
                period={period}
              />
            ))}
            <LeftOut excluded={ranking.excluded} />
            <p className="home-note">
              <DistanceNote /> {t('home.limit')}
            </p>
          </>
        );
      }
    }
  };
  return (
    <div className="home">
      <SheetHead title={t(period === 'now' ? 'home.list.now' : 'home.list.week')} />
      <div className="home-filters">
        <Segmented
          label={t('home.list.period')}
          hideLabel
          value={period}
          onChange={(p) => useApp.getState().openPanel({ kind: 'ranking', period: p })}
          options={[
            { value: 'now', label: t('home.list.nowShort') },
            { value: 'week', label: t('home.list.weekShort') },
          ]}
        />
        <Chip opens="dialog" onClick={() => useShell.getState().openDialog('species')}>
          {methods.length
            ? t('home.list.filtersMethods', {
                pill,
                distance,
                methods: i18n.list(methods.map((m) => methodName(i18n, m))),
              })
            : t('home.list.filters', { pill, distance })}
        </Chip>
      </div>
      {body()}
    </div>
  );
};
export default RankingPanel;
