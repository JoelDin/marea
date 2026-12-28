import {
  type Confidence as ConfidenceData,
  type LatLon,
  type PointHour,
  type SafetyReason,
  type SafetyResult,
  bearing,
  distanceKm,
  msg,
} from '@marea/shared';
import { zones } from '@marea/config';
import { useId, useState } from 'react';
import { speciesName } from '../app/names.ts';
import { useShell } from '../app/shell.ts';
import { useApp } from '../app/store.ts';
import { compassKey, useFormat, useI18n } from '../i18n/index.ts';
import { LIMIT_NOTE, WARNINGS_UNCHECKED, blockKey, explanationText } from '../score/text.ts';
import { Button, Confidence, ExternalLink, Icon, Notice, shownScore } from '../ui/index.tsx';
import { type Verdict, wordFor, zoneAt } from './model.ts';

export const AEMET = 'https://www.aemet.es/es/eltiempo/prediccion/avisos?k=gal';

/** A question mark that opens one paragraph in place. */
export function Help({ label, children }: { readonly label: string; readonly children: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="sheet-help" data-open={open || undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">?</span>
      </button>
      <span id={id} hidden={!open} className="sheet-help-text">
        {children}
      </span>
    </span>
  );
}

/** Which hour and which point of the model decided: the values below in the sheet are of the nearest one. */
function useDecidedBy(point: LatLon) {
  const { t } = useI18n();
  const f = useFormat();
  return ({ decidedBy }: SafetyReason): string | null => {
    if (!decidedBy) return null;
    const time = f.clock(decidedBy.t);
    if (!decidedBy.cell) return t('sheet.danger.decidedHere', { time });
    return t('sheet.danger.decided', {
      distance: f.distance(distanceKm(point, decidedBy.cell)),
      bearing: t(compassKey(bearing(point, decidedBy.cell), 'long')),
      time,
    });
  };
}
function Reasons({
  safety,
  point,
  level,
}: {
  readonly safety: SafetyResult;
  readonly point: LatLon;
  readonly level: SafetyReason['level'];
}) {
  const { t, ref } = useI18n();
  const decidedBy = useDecidedBy(point);
  const reasons = safety.reasons.filter((r) => r.level === level);
  const sources = new Set(reasons.flatMap((r) => decidedBy(r) ?? []));
  // Usually the same point and hour decide everything: then it is said once, for all.
  const shared = sources.size === 1 ? [...sources][0] : undefined;
  return (
    <>
      {reasons.length > 0 && (
        <ul className="sheet-reasons" role="list">
          {reasons.map((r) => (
            <li key={r.cause}>
              <b>{ref(r.message)}</b>
              {!shared && r.decidedBy && <span>{decidedBy(r)}</span>}
            </li>
          ))}
        </ul>
      )}
      {sources.size > 0 && (
        <p className="sheet-small">
          {shared} {t(LIMIT_NOTE)}.
        </p>
      )}
      {!safety.warningsChecked && <p className="sheet-small">{t(WARNINGS_UNCHECKED)}.</p>}
    </>
  );
}

/** Everything that must be read before the index. Danger is always the first thing on the sheet. */
export function Notices({
  verdict,
  point,
  shoreDistanceM,
}: {
  readonly verdict: Verdict;
  readonly point: LatLon;
  readonly shoreDistanceM: number;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const aemet = (
    <ExternalLink href={AEMET} newTab={t('ui.newTab')}>
      {t('sheet.danger.aemet')}
    </ExternalLink>
  );
  switch (verdict.kind) {
    case 'expired':
      // The notice with its age is in the first lines of the panel. Here, only what it means for this place.
      return (
        <p className="sheet-note">
          <Icon name="clock" size={20} />
          {t('sheet.blocked.expired')}
        </p>
      );
    case 'noSpecies':
      return (
        <Notice
          title={t('sheet.index.noMethod')}
          actions={
            <Button onClick={() => useShell.getState().openDialog('species')}>
              {t('sheet.index.changeSpecies')}
            </Button>
          }
        />
      );
    case 'danger':
      return (
        <>
          <Notice tone="danger" title={t('sheet.danger.title')} actions={aemet}>
            <p className="sheet-order">{t(`sheet.danger.${mode}`)}</p>
            <Reasons safety={verdict.safety} point={point} level="danger" />
          </Notice>
          {verdict.veto && <Veto veto={verdict.veto} point={point} />}
        </>
      );
    case 'vetoed':
      return <Veto veto={verdict.veto} point={point} />;
    case 'blocked': {
      const unknown = verdict.safety.level === 'unknown';
      if (verdict.blocked.length === 1 && verdict.blocked[0] === 'outOfReach')
        return (
          <Notice tone="caution" title={t('sheet.blocked.reach')}>
            {t('sheet.blocked.reachBody', { distance: f.distance(shoreDistanceM / 1000) })}
            <Reasons safety={verdict.safety} point={point} level="caution" />
          </Notice>
        );
      const others = verdict.blocked.filter((b) => b !== 'safetyUnknown');
      return (
        <Notice
          tone="caution"
          title={t(unknown ? 'sheet.safety.unknown' : 'sheet.blocked.title')}
          {...(unknown ? { actions: aemet } : {})}
        >
          {others.length > 0 && (
            <ul className="sheet-reasons" role="list">
              {others.map((b) => (
                <li key={b}>{t(blockKey(b))}</li>
              ))}
            </ul>
          )}
          {unknown && <Reasons safety={verdict.safety} point={point} level="unknown" />}
          <Reasons safety={verdict.safety} point={point} level="caution" />
        </Notice>
      );
    }
    case 'open':
      return verdict.safety.level === 'caution' ? (
        <Notice tone="caution" title={t('sheet.safety.caution')}>
          <Reasons safety={verdict.safety} point={point} level="caution" />
        </Notice>
      ) : null;
  }
}

function Veto({
  veto,
  point,
}: {
  readonly veto: Extract<Verdict, { kind: 'vetoed' }>['veto'];
  readonly point: LatLon;
}) {
  const { t } = useI18n();
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const species = useApp((s) => s.settings.species);
  if (veto !== 'closedZone' && veto !== 'closedZoneMargin')
    return <Notice title={t(`sheet.veto.${veto}`)}>{t('sheet.veto.body')}</Notice>;
  const zone = zoneAt(zones(), point, mode, species);
  return (
    <Notice
      tone="caution"
      icon="zone"
      title={t(`sheet.veto.${veto}`)}
      {...(zone
        ? {
            actions: (
              <ExternalLink href={zone.planUrl ?? zone.legalUrl} newTab={t('ui.newTab')}>
                {t('sheet.veto.official')}
              </ExternalLink>
            ),
          }
        : {})}
    >
      {zone && <p>{zone.name}</p>}
      <p>{t('sheet.veto.zones')}</p>
    </Notice>
  );
}

const STOPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90] as const;
/** Grows in height and in colour, with the hand of the instrument on the figure. */
function Wedge({ score }: { readonly score: number }) {
  const W = 200;
  const H = 34;
  const top = (v: number) => H - 5 - (v / 100) * (H - 5);
  return (
    <svg className="sheet-wedge" viewBox={`-4 -9 ${W + 8} ${H + 12}`} aria-hidden="true" focusable="false">
      {STOPS.map((v) => (
        <path
          key={v}
          d={`M${v * 2} ${H}V${top(v)}L${v * 2 + 19} ${top(v + 9.5)}V${H}Z`}
          fill={`var(--score-${v + 10})`}
        />
      ))}
      <path className="sheet-wedge-edge" d={`M0 ${H}V${top(0)}L${W} ${top(100)}V${H}Z`} />
      <path className="sheet-wedge-hand" d={`M${score * 2} ${H + 3}V-9`} />
    </svg>
  );
}

/** Index at the left, trust in the data at the right: two different things, in two columns. */
export function IndexBlock({
  verdict,
  hour,
}: {
  readonly verdict: Verdict;
  readonly hour: PointHour | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const any = useApp((s) => s.settings.species === 'any');
  const scored =
    verdict.kind === 'danger' || verdict.kind === 'blocked' || verdict.kind === 'open'
      ? verdict.scored
      : null;
  const show = verdict.kind === 'open' || (verdict.kind === 'blocked' && !verdict.hideIndex);
  const waves = verdict.kind === 'danger' && isSea(verdict.safety);
  if (verdict.kind === 'noSpecies') return null;
  return (
    <section className="sheet-index" aria-label={t('sheet.index.title')}>
      <div className="sheet-index-figure">
        <div className="sheet-titled">
          <h3>{t('sheet.index.title')}</h3>
          {show && <Help label={t('sheet.index.helpOpen')}>{t('sheet.index.help')}</Help>}
        </div>
        {show && scored ? (
          <>
            <p className="ui-hidden">
              {t('sheet.index.spoken', {
                score: shownScore(scored.score, scored.confidence.band),
                word: t(`sheet.index.word.${wordFor(scored.score)}`),
              })}
            </p>
            <div aria-hidden="true">
              <p className="sheet-figure" data-band={scored.confidence.band}>
                <strong>{shownScore(scored.score, scored.confidence.band)}</strong>
                <span>{t('sheet.index.outOf')}</span>
              </p>
              <Wedge score={scored.score} />
              <p className="sheet-word">
                {capital(
                  t('sheet.index.conditions', { word: t(`sheet.index.word.${wordFor(scored.score)}`) }),
                  i18n.locale,
                )}
              </p>
            </div>
          </>
        ) : (
          <p className="sheet-withdrawn">
            {t(
              verdict.kind === 'danger'
                ? waves
                  ? 'sheet.index.withdrawn'
                  : 'sheet.index.withdrawnWeather'
                : verdict.kind === 'blocked' && verdict.safety.level === 'unknown'
                  ? 'sheet.index.withdrawnUnknown'
                  : 'sheet.index.none',
            )}
          </p>
        )}
      </div>
      {scored && verdict.kind !== 'danger' && <Trust confidence={scored.confidence} />}
      {show && scored && (
        <div className="sheet-sentence">
          <p>{explanationText(i18n, scored.explanation)}</p>
          {any && (
            <p className="sheet-small">
              {t('sheet.index.best', { species: speciesName(i18n, scored.species).toLocaleLowerCase() })}{' '}
              {others(hour).length > 0 &&
                t('sheet.index.others', {
                  list: i18n.list(
                    others(hour).map((o) => `${speciesName(i18n, o.species)} ${shownScore(o.score, o.band)}`),
                  ),
                })}
            </p>
          )}
        </div>
      )}
      {verdict.kind === 'open' && verdict.safety.level === 'ok' && (
        <p className="sheet-limit">
          {t('sheet.safety.withinLimit')}
          {!verdict.safety.warningsChecked && ` ${t(WARNINGS_UNCHECKED)}.`}
        </p>
      )}
    </section>
  );
}
const capital = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
const SEA_CAUSES = ['waveHeight', 'wavePower'];
const isSea = (safety: SafetyResult) => SEA_CAUSES.includes(safety.reasons[0]?.cause ?? '');
/** The next species when the question was "any", only those that may be suggested. */
const others = (hour: PointHour | null) =>
  (hour?.verdicts ?? []).slice(1).flatMap((v) =>
    v.result.kind === 'scored' && v.recommendation.allowed
      ? [{ species: v.result.species, score: v.result.score, band: v.result.confidence.band }]
      : [],
  ).slice(0, 2); // prettier-ignore

export function Trust({ confidence }: { readonly confidence: ConfidenceData }) {
  const { t, ref } = useI18n();
  return (
    <div className="sheet-trust">
      <h3>{t('sheet.confidence.title')}</h3>
      <Confidence band={confidence.band} size="large" />
      {confidence.band !== 'high' && confidence.causes.length > 0 && (
        <ul role="list" aria-label={t('sheet.confidence.why')}>
          {confidence.causes.slice(0, confidence.band === 'low' ? 3 : 2).map((c) => (
            <li key={c.cause}>{ref(c.message)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Keys of the direction words are shared by several parts. */
export const longBearing = (degrees: number) => msg(compassKey(degrees, 'long'));
