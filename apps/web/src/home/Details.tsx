import { type BlockReason, type RankedSpot, type SafetyResult, type Spot } from '@marea/shared';
import { type ReactNode, useRef } from 'react';
import { distanceOrigin } from '../app/selectors.ts';
import { speciesName } from '../app/names.ts';
import { useShell } from '../app/shell.ts';
import { accessNotes, spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { blockKey, explanationText } from '../score/text.ts';
import {
  Button,
  Confidence,
  ErrorNote,
  List,
  Loading,
  Notice,
  SheetHead,
  Skeleton,
  shownScore,
} from '../ui/index.tsx';
import { lower, shortCause } from './answer.ts';
import { hourOf, openSpot } from './open.ts';
import { type Asked, type Home, safetyNow } from './load.ts';
import { DistanceNote, WarningsUnread, useWiden } from './parts.tsx';
import { Question } from './Question.tsx';
import { ListLinks, SpotRow } from './Row.tsx';
import { SeaChart, SeaWords } from './Sea.tsx';
import { StillUseful } from './Useful.tsx';

/** Warnings in force are above, in every panel. This is for when nobody could read the list. */
function Official({ safety }: { readonly safety: SafetyResult | null }) {
  return safety && !safety.warningsChecked ? <WarningsUnread /> : null;
}

function Filters() {
  const { t } = useI18n();
  const widen = useWiden();
  return (
    <div className="ui-actions">
      {widen.map((w) => (
        <Button key={w.label} onClick={w.run}>
          {w.label}
        </Button>
      ))}
      <Button onClick={() => useShell.getState().openDialog('species')}>{t('home.act.filters')}</Button>
    </div>
  );
}

/** The proposed spot: why there, how sure we are and what to know before going. */
function Proposal({
  spot,
  row,
  equivalent,
  nearest,
  level,
}: {
  readonly spot: Spot;
  readonly row: RankedSpot | undefined;
  readonly equivalent: number;
  readonly nearest: boolean;
  /** Of a week without a better hour. */
  readonly level: number | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const now = useApp((s) => s.now);
  const ties =
    equivalent > 1 && t(nearest ? 'home.spot.ties.nearest' : 'home.spot.ties.other', { count: equivalent });
  const band = row?.result.confidence.band ?? null;
  const cause = row?.result.confidence.causes[0];
  const w = row?.search.kind === 'windows' ? row.search.windows[0] : undefined;
  const care = w?.safety.level === 'caution' ? w.safety.reasons[0] : undefined;
  const score = level ?? row?.result.score ?? null;
  const hour = row ? hourOf(row, now) : now;
  return (
    <>
      <SheetHead
        lead={
          score !== null && (
            <>
              <span className="ui-hidden">{t('ui.index')} </span>
              {shownScore(score, band)}
            </>
          )
        }
        title={spotName(spot, i18n)}
        // The figure is that of the proposed hour, while the mark on the map has the one of the clock.
        detail={[
          level === null && row && hour !== now && `${f.dayShort(hour)}, ${f.clock(hour)}`,
          ties || (row && [f.distance(row.distanceKm), spot.near].filter(Boolean).join(' · ')),
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      {row && <p className="home-lead">{explanationText(i18n, row.result.explanation)}</p>}
      {score !== null && (
        <p className="home-note">
          {level !== null
            ? t('home.spot.level', { score: shownScore(level, band) })
            : t('home.spot.index', { score: shownScore(score, band), time: f.clock(hour) })}
        </p>
      )}
      {band && (
        <p className="home-sure">
          <Confidence band={band} {...(cause ? { cause: lower(i18n.ref(cause.message)) } : {})} />
        </p>
      )}
      {care && <Notice tone="caution">{t('home.window.caution', { cause: shortCause(care, i18n) })}</Notice>}
      <div className="ui-actions">
        <Button tone="primary" onClick={() => openSpot(spot, hour, i18n)}>
          {t('home.see.spot')}
        </Button>
      </div>
      <section className="home-part">
        <h3>{t('home.spot.access')}</h3>
        <ul className="home-points">
          {accessNotes(spot, hour).map((m) => (
            <li key={m.key}>{i18n.ref(m)}</li>
          ))}
          <li>{t('home.limit')}</li>
        </ul>
        {row && (
          <p className="home-note">
            {[f.distance(row.distanceKm), spot.near].filter(Boolean).join(' · ')}. <DistanceNote />
          </p>
        )}
      </section>
    </>
  );
}

/** The sea instead of a place: the title of the sheet says so. */
function SeaPart({
  home,
  outlook,
}: {
  readonly home: Home;
  readonly outlook: Parameters<typeof SeaWords>[0]['outlook'];
}) {
  return (
    <>
      <SeaWords forecast={home.forecast} outlook={outlook} />
      {home.forecast && <SeaChart forecast={home.forecast} outlook={outlook} of={home.seaOf} />}
    </>
  );
}

function Why({ reason, home }: { readonly reason: BlockReason; readonly home: Home }) {
  const i18n = useI18n();
  const { t } = i18n;
  const species = useApp((s) => s.settings.species);
  const methods = useApp((s) => s.settings.methods.length);
  const noSpecies = methods > 0 && home.forecast?.hours.every((h) => h.verdicts.length === 0);
  const text = noSpecies
    ? t('home.why.methods')
    : reason === 'closedSeason' ||
        reason === 'maybeClosedSeason' ||
        reason === 'nightFromBoat' ||
        reason === 'lowConfidence'
      ? t(`home.why.${reason}`, { species: speciesName(i18n, species) })
      : `${t(blockKey(reason))}.`;
  return <p className="home-lead">{text}</p>;
}

function Answer({ home, expired }: { readonly home: Home; readonly expired: boolean }) {
  const { t } = useI18n();
  const f = useFormat();
  const lat = useApp((s) => distanceOrigin(s).point.lat);
  const lon = useApp((s) => distanceOrigin(s).point.lon);
  const maxKm = useApp((s) => s.settings.maxDistanceKm);
  const { answer, ranked } = home.ranking;
  const safety = safetyNow(home);
  const official = <Official safety={safety} />;
  const blocked = safety?.level === 'danger' && !home.someNow;
  const useful = (lessExposed: Parameters<typeof StillUseful>[0]['lessExposed'], alert: boolean) => (
    <StillUseful forecast={home.forecast} point={{ lat, lon }} lessExposed={lessExposed} alert={alert} />
  );
  if (!answer) return null;
  // How old it is and that it no longer helps is said above, in every panel.
  if (expired)
    return (
      <>
        <p className="home-lead">{t('home.noZone')}.</p>
        {official}
        {useful([], false)}
      </>
    );
  switch (answer.kind) {
    case 'go':
    case 'flat': {
      const row = ranked.find((r) => r.spot.id === answer.spot.id);
      if (blocked && row && home.forecast)
        return (
          <>
            <SheetHead title={t('home.sea.title')} />
            {official}
            <SeaPart home={home} outlook={home.forecast.outlook} />
            <section className="home-part">
              <h3>{t('home.list.week')}</h3>
              <List>
                <SpotRow spot={row} period="week" />
              </List>
              <ListLinks />
            </section>
            {useful([], false)}
          </>
        );
      return (
        <>
          <Proposal
            spot={answer.spot}
            row={row}
            equivalent={answer.equivalentSpots}
            nearest={ranked.find((r) => r.tieGroup === row?.tieGroup)?.spot.id === answer.spot.id}
            level={answer.kind === 'flat' ? answer.level : null}
          />
          {official}
          <ListLinks />
        </>
      );
    }
    case 'noSafeWindow':
      return (
        <>
          <SheetHead title={t('home.sea.title')} />
          {official}
          <SeaPart home={home} outlook={answer.outlook} />
          {useful(answer.outlook.hours.danger > 0 ? answer.lessExposed : [], answer.outlook.hours.danger > 0)}
        </>
      );
    case 'nothingSuitable': {
      const reason = (
        <>
          <Why reason={answer.blocked[0] ?? 'lowConfidence'} home={home} />
          <Filters />
        </>
      );
      // The danger of now goes before what the filters leave out.
      if (blocked)
        return (
          <>
            <SheetHead title={t('home.sea.title')} />
            {official}
            <SeaPart home={home} outlook={answer.outlook} />
            <section className="home-part">
              <h3>{t('home.none')}</h3>
              {reason}
            </section>
            {useful([], true)}
          </>
        );
      return (
        <>
          <SheetHead title={t('home.none')} />
          {reason}
          {official}
          {useful([], false)}
        </>
      );
    }
    case 'noSpots':
      return (
        <>
          <SheetHead
            title={
              maxKm === null ? t('home.noSpots.title') : t('home.noSpots.within', { km: f.distance(maxKm) })
            }
          />
          <p className="home-lead">{t('home.noSpots.body')}</p>
          <Filters />
          {useful([], false)}
        </>
      );
  }
}

/** Inside the sheet of the first screen. In danger the sea goes first and the question about species after it. */
export default function Details({
  state,
  onRetry,
}: {
  readonly state: Asked<Home>;
  readonly onRetry: () => void;
}) {
  const chosen = useApp((s) => s.settings.speciesChosen);
  const lat = useApp((s) => distanceOrigin(s).point.lat);
  const lon = useApp((s) => distanceOrigin(s).point.lon);
  const box = useRef<HTMLDivElement>(null);
  // The question goes away with its button: the focus stays in the sheet, on what took its place.
  const question = !chosen && <Question onDone={() => box.current?.focus({ preventScroll: true })} />;
  const danger =
    state.status === 'ready' && safetyNow(state.value)?.level === 'danger' && !state.value.someNow;
  const content = (): ReactNode => {
    switch (state.status) {
      case 'loading':
        return (
          <Loading>
            <Skeleton height="20px" />
            <Skeleton height="20px" width="70%" />
            <Skeleton height="96px" />
          </Loading>
        );
      case 'error':
        return (
          <>
            <ErrorNote
              code={state.error.code}
              {...(state.error.retryAfter === undefined ? {} : { retryAfter: state.error.retryAfter })}
              {...(state.error.retryable ? { onRetry } : {})}
            />
            <StillUseful forecast={null} point={{ lat, lon }} lessExposed={[]} alert={false} />
          </>
        );
      case 'ready':
        return <Answer home={state.value} expired={state.freshness.level === 'expired'} />;
    }
  };
  return (
    <div className="home" ref={box} tabIndex={-1}>
      {!danger && question}
      {content()}
      {danger && question}
    </div>
  );
}
