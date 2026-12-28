import { closedPortAt, safetyConfig } from '@marea/config';
import { type LatLon, bearing } from '@marea/shared';
import { useEffect, useRef } from 'react';
import { accessNotes, spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { type I18n, type PlaceSheetComponent } from '../contracts.ts';
import { compassKey, useFormat, useI18n } from '../i18n/index.ts';
import { bandKey } from '../score/text.ts';
import {
  ErrorNote,
  ExternalLink,
  Icon,
  Loading,
  Notice,
  ScoreBadge,
  Section,
  SheetHead,
  Skeleton,
  announce,
} from '../ui/index.tsx';
import { Actions, StarButton } from './Actions.tsx';
import { Factors, Readings, Records, RulesPart, Sky, Sources, Tide, Windows, useHour } from './Parts.tsx';
import { IndexBlock, Notices } from './Top.tsx';
import { useOpenPlace } from '../score/openPlace.ts';
import { type Verdict, hourAt, namedNear, onlyVetoed, shownResult, spotAt, verdictOf } from './model.ts';
import { usePlace, useRecords, useSpots, useTideAlone } from './usePlace.ts';
import './sheet.css';

/** Above this the strict limits apply: the same shore where a wave can reach whoever is fishing. */
const ROCK_ADVICE_ABOVE = safetyConfig().exposedAbove;
const PORT_RULES = 'https://www.portosdegalicia.gal/pesca-recreativa-portos';
/** What no figure says. Always there, also when the sea is within the limit. */
function RockAdvice() {
  const { t } = useI18n();
  return (
    <Section title={t('sheet.rock.title')}>
      <ul className="app-points">
        {(['watch', 'company', 'gear', 'exit', 'night', 'help'] as const).map((k) => (
          <li key={k}>{t(`sheet.rock.${k}`)}</li>
        ))}
      </ul>
    </Section>
  );
}

/** Wind against tide and river bars: the model has cells of kilometres and knows neither. */
function BoatAdvice() {
  const { t } = useI18n();
  return (
    <Section title={t('sheet.bar.title')}>
      <ul className="app-points">
        {(['wind', 'ebb', 'cross'] as const).map((k) => (
          <li key={k}>{t(`sheet.bar.${k}`)}</li>
        ))}
      </ul>
    </Section>
  );
}

/** Not a veto: we have a point for the harbour and not its limits, and the rock outside may be allowed. */
function ClosedPort({ name }: { readonly name: string }) {
  const { t } = useI18n();
  return (
    <Notice
      tone="caution"
      title={t('sheet.closedPort.title', { name })}
      actions={
        <ExternalLink href={PORT_RULES} newTab={t('ui.newTab')}>
          {t('sheet.closedPort.link')}
        </ExternalLink>
      }
    >
      {t('sheet.closedPort.body')}
    </Notice>
  );
}

/** One line for the header: it is all that is read when the sheet is low. */
function stateLine(verdict: Verdict | null, { t, ref }: I18n): string {
  switch (verdict?.kind) {
    case undefined:
      return t('ui.loading');
    case 'expired':
      return t('safety.blocked.forecastExpired');
    case 'noSpecies':
      return t('sheet.index.none');
    case 'danger': {
      const cause = verdict.safety.reasons[0];
      return cause ? `${t('sheet.danger.title')}. ${ref(cause.message)}` : t('sheet.danger.title');
    }
    case 'vetoed':
      return t(`sheet.veto.${verdict.veto}`);
    case 'blocked':
      return t(`safety.blocked.${verdict.blocked[0] ?? 'lowConfidence'}`);
    case 'open':
      return t(bandKey(verdict.scored.confidence.band));
  }
}

function Waiting() {
  return (
    <Loading>
      <div className="sheet-waiting">
        <Skeleton width="38%" height="84px" />
        <Skeleton width="55%" height="20px" />
        <Skeleton height="20px" />
        <Skeleton height="176px" />
      </div>
    </Loading>
  );
}

/** The age of the forecast and the official warnings are said by the connection note, above this in the sheet. */
export const PlaceSheet: PlaceSheetComponent = ({ point, name }) => {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const time = useHour();
  const now = useApp((s) => s.now);
  const species = useApp((s) => s.settings.species);
  const { state, current, retry } = usePlace(point);
  const spots = useSpots();
  const records = useRecords();
  const aloneTide = useTideAlone(point, state.status === 'error');

  const forecast = state.status === 'ready' ? state.value : null;
  // An answer that ran out while the next one is on its way is not "expired" yet, and not to be trusted either.
  const renewing = state.status === 'ready' && !current && state.refreshing;
  const hour = forecast && hourAt(forecast.hours, time);
  const verdict = forecast && !renewing ? verdictOf(hour, current) : null;
  const danger = verdict?.kind === 'danger';
  const scored = verdict && shownResult(verdict);

  const place: LatLon = forecast?.point ?? point;
  const spot = spots && spotAt(spots, point);
  const near = spots && !spot ? namedNear(spots, place, 1, 25)[0] : undefined;
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const closed = mode === 'shore' ? (closedPortAt(point) ?? closedPortAt(place)) : null;
  const title =
    name ??
    (spot
      ? spotName(spot.spot, i18n)
      : closed
        ? t('sheet.closedPort.place', { name: closed.name })
        : t('app.place.unnamed'));
  const ruleSpecies = species !== 'any' ? species : (hour?.verdicts[0]?.result.species ?? null);

  // Only what the sheet itself shows as today's.
  const told = current ? forecast : null;
  useEffect(() => {
    useOpenPlace.setState({ point, forecast: told, title });
    return () => useOpenPlace.setState({ point: null, forecast: null, title: null });
  }, [point, told, title]);

  // Said once when the chosen hour turns dangerous: the eye sees it, the ear would not.
  const before = useRef(danger);
  useEffect(() => {
    if (danger && !before.current) announce(t('sheet.danger.title'));
    before.current = danger;
  }, [danger, t]);

  return (
    <div className="sheet">
      <SheetHead
        lead={
          danger || scored ? (
            <ScoreBadge
              blocked={danger}
              score={scored?.score ?? null}
              band={scored?.confidence.band ?? null}
            />
          ) : (
            <Icon name="map" />
          )
        }
        title={title}
        detail={
          state.status === 'error'
            ? t(`error.${state.error.code}.title`)
            : closed && !danger
              ? t('sheet.closedPort.short')
              : stateLine(verdict, i18n)
        }
        actions={<StarButton point={place} name={title} />}
      />
      <div className="sheet-intro">
        {verdict && (
          <p className="ui-hidden">{t('sheet.place.hour', { day: f.day(time), time: f.clock(time) })}</p>
        )}
        {forecast && forecast.movedKm > 0 && (
          <p className="sheet-note">
            <Icon name="info" size={20} />
            {t('sheet.place.moved', { distance: f.distance(forecast.movedKm) })}
          </p>
        )}
      </div>

      {state.status === 'loading' || renewing ? (
        <Waiting />
      ) : state.status === 'error' ? (
        <ErrorNote
          code={state.error.code}
          {...(state.error.retryAfter === undefined ? {} : { retryAfter: state.error.retryAfter })}
          {...(state.error.retryable ? { onRetry: retry } : {})}
        />
      ) : (
        verdict && (
          <div className="sheet-top">
            {closed && <ClosedPort name={closed.name} />}
            <Notices verdict={verdict} point={place} shoreDistanceM={forecast?.ground.shoreDistanceM ?? 0} />
            <IndexBlock verdict={verdict} hour={hour} />
          </div>
        )
      )}
      {state.status !== 'loading' && (
        <>
          <Actions point={place} name={title} forecast={forecast} time={time} danger={danger} spots={spots} />
          <div className="sheet-columns">
            {forecast && (
              <div>
                {/* Before the hours: it is what to know before choosing one. */}
                {mode === 'boat' ? (
                  <BoatAdvice />
                ) : (
                  forecast.ground.exposure > ROCK_ADVICE_ABOVE && <RockAdvice />
                )}
                {/* A place that never has an index has no good times either: the notice above says why. */}
                {verdict?.kind !== 'vetoed' || !onlyVetoed(forecast.windows) ? (
                  <Windows search={forecast.windows} now={now} current={current} danger={danger} />
                ) : null}
                {verdict && <Factors verdict={verdict} />}
              </div>
            )}
            <div className="sheet-side">
              <Tide
                series={forecast ? forecast.tides : aloneTide.series}
                point={place}
                failed={forecast ? forecast.tidesFailed : aloneTide.failed}
              />
              {forecast && hour && verdict?.kind !== 'expired' && (
                <Readings hour={hour} forecast={forecast} />
              )}
              <Sky point={place} />
            </div>
            <div>
              <RulesPart
                point={place}
                species={ruleSpecies}
                inPort={spot?.spot.access.includes('portRules') ?? false}
              />
              <Records point={place} records={records} />
              {forecast && (
                <Sources
                  forecast={forecast}
                  saved={state.status === 'ready' && state.freshness.via === 'device'}
                />
              )}
              <div className="sheet-where">
                {near && (
                  <p>
                    {t('sheet.place.near', {
                      distance: f.distance(near.km),
                      bearing: t(compassKey(bearing(near.spot, place), 'long')),
                      name: near.name,
                    })}
                  </p>
                )}
                {spot && accessNotes(spot.spot, time).map((m) => <p key={m.key}>{i18n.ref(m)}</p>)}
                <p>
                  {t('sheet.place.coordinates', { lat: f.number(place.lat, 4), lon: f.number(place.lon, 4) })}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
