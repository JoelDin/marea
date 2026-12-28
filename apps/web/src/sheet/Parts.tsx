import {
  type FactorResult,
  type FishingWindow,
  type LatLon,
  type Locale,
  type PointHour,
  type SafetyOutlook,
  type SpeciesId,
  type SpeciesRecords,
  type TideSeries,
  type UtcMs,
  type WindowSearch,
  SPECIES_IDS,
  addHours,
  civilDayBounds,
  floorHour,
  freshnessOf,
  inYearlyRange,
  shoreRelation,
  toCivilDate,
} from '@marea/shared';
import { sunMoonDay } from '@marea/astro';
import { regulations, tidePorts } from '@marea/config';
import { tideAt, tideCoefficient } from '@marea/tides';
import { useState } from 'react';
import { speciesName } from '../app/names.ts';
import { useApp } from '../app/store.ts';
import { type PointForecast } from '../contracts.ts';
import { dateFormat } from '../i18n/dates.ts';
import { type Format } from '../i18n/format.ts';
import { compassKey, useFormat, useI18n } from '../i18n/index.ts';
import { blockKey, effectKey, factorKey } from '../score/text.ts';
import { Button, Confidence, ExternalLink, Icon, List, ListRow, Section, shownScore } from '../ui/index.tsx';
import { type NightBand, TideChart } from './TideCurve.tsx';
import {
  CURRENT_DIRECTION_MIN,
  type Rule,
  SHORE_RELATION_MAX_M,
  type Verdict,
  changePer100m,
  depthAt,
  orderBlocks,
  orderFactors,
  rulesAt,
} from './model.ts';
import { Help, longBearing } from './Top.tsx';

/** Chosen hour. Whole, so that dragging the scrubber draws the sheet once per hour and not once per frame. */
export const useHour = (): UtcMs => useApp((s) => floorHour(s.time));
const THIN = '\u202f';
type T = ReturnType<typeof useI18n>['t'];
const when = (t: T, f: Format, at: UtcMs) => t('sheet.windows.when', { day: f.day(at), time: f.clock(at) });

// ---- windows ------------------------------------------------------------------------------------------------

export function Windows({
  search,
  now,
  current,
  danger,
}: {
  readonly search: WindowSearch;
  readonly now: UtcMs;
  /** The hour on screen is dangerous: what comes later in the week is named as that, not as "best". */
  readonly danger: boolean;
  readonly current: boolean;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const time = useHour();
  const any = useApp((s) => s.settings.species === 'any');
  // Old windows are not offered while a new answer arrives.
  if (!current) return null;
  const windows: readonly FishingWindow[] =
    search.kind === 'windows' ? search.windows.filter((w) => w.end > now) : [];
  if (search.kind === 'flat')
    return (
      <Section title={t('sheet.windows.titleNone')}>
        <p>{t('sheet.windows.flat', { level: f.number(search.level) })}</p>
      </Section>
    );
  if (search.kind === 'none') return <NoWindow blocked={search.blocked} outlook={search.outlook} />;
  if (windows.length === 0) return null;
  return (
    <Section title={t(danger ? 'sheet.windows.titleLater' : 'sheet.windows.title')}>
      <List>
        {windows.map((w) => (
          <ListRow
            key={w.start}
            lead={<span className="sheet-window">{f.window(w.start, w.end)}</span>}
            title={any ? `${f.day(w.start)} · ${speciesName(i18n, w.species)}` : f.day(w.start)}
            detail={
              <>
                <Confidence band={w.confidence.band} />
                {w.safety.level === 'caution' && (
                  <span className="sheet-care">{t('sheet.safety.caution')}</span>
                )}
              </>
            }
            figure={
              <>
                <span className="ui-hidden">{t('sheet.index.title')} </span>
                {shownScore(w.score, w.confidence.band)}
              </>
            }
            current={time >= w.start && time < w.end}
            onClick={() => useApp.getState().setTime(w.peak, false)}
          />
        ))}
      </List>
    </Section>
  );
}

function NoWindow({
  blocked,
  outlook,
}: {
  readonly blocked: Extract<WindowSearch, { kind: 'none' }>['blocked'];
  readonly outlook: SafetyOutlook;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const reasons = orderBlocks(blocked).map((b) => t(blockKey(b)).toLocaleLowerCase(i18n.locale));
  const danger = blocked.includes('danger');
  const { calmest, worst, firstUsable, trend } = outlook;
  return (
    <Section title={t('sheet.windows.titleNone')}>
      <p className="sheet-lead">{t('sheet.windows.none')}</p>
      <p>{t('sheet.windows.why', { reasons: i18n.list(reasons) })}</p>
      {danger && (
        <ul className="sheet-facts" role="list">
          {trend !== 'steady' && trend !== 'unknown' && <li>{t(`sheet.windows.trend.${trend}`)}</li>}
          {worst && (
            <li>
              {t('sheet.windows.worst', { when: when(t, f, worst.t), height: f.height(worst.waveHeightM) })}
            </li>
          )}
          {calmest && (
            <li>
              {t(calmest.level === 'danger' ? 'sheet.windows.calmestDanger' : 'sheet.windows.calmest', {
                when: when(t, f, calmest.t),
                height: f.height(calmest.waveHeightM),
              })}
            </li>
          )}
          <li>
            {firstUsable === null
              ? t('sheet.windows.neverUsable')
              : t('sheet.windows.firstUsable', { when: when(t, f, firstUsable) })}
          </li>
        </ul>
      )}
    </Section>
  );
}

// ---- factors ------------------------------------------------------------------------------------------------

const MAIN_FACTORS = 5;
export function Factors({ verdict }: { readonly verdict: Verdict }) {
  const { t, plural } = useI18n();
  const f = useFormat();
  const [all, setAll] = useState(false);
  const scored =
    verdict.kind === 'danger' || verdict.kind === 'blocked' || verdict.kind === 'open'
      ? verdict.scored
      : null;
  if (!scored) return null;
  const ordered = orderFactors(scored.factors);
  const missing = ordered.filter((x) => x.effect === 'missing').length;
  const withdrawn = verdict.kind === 'danger' || (verdict.kind === 'blocked' && verdict.hideIndex);
  return (
    <Section title={t('sheet.factors.title')}>
      <ul className="sheet-factors" role="list">
        {(all ? ordered : ordered.slice(0, MAIN_FACTORS)).map((x) => (
          <Factor key={x.id} factor={x} />
        ))}
      </ul>
      {ordered.length > MAIN_FACTORS && (
        <Button onClick={() => setAll(!all)}>
          {all ? t('sheet.factors.hide') : t('sheet.factors.show', { count: ordered.length })}
        </Button>
      )}
      <p className="sheet-total">
        {withdrawn
          ? t('sheet.factors.totalBlocked', { score: f.number(scored.score) })
          : t('sheet.factors.total', { score: shownScore(scored.score, scored.confidence.band) })}
      </p>
      {missing > 0 && <p className="sheet-small">{plural('sheet.factors.missing', missing)}</p>}
    </Section>
  );
}
function Factor({ factor }: { readonly factor: FactorResult }) {
  const { t, ref, plural } = useI18n();
  const f = useFormat();
  const { suitability, effect, limiting, pointsLost } = factor;
  const lost = pointsLost === 0 ? '0' : `−${f.number(pointsLost)}`;
  return (
    <li data-effect={limiting ? 'limiting' : effect}>
      <span className="sheet-factor-name">{t(factorKey(factor.id))}</span>
      <span className="sheet-factor-value">
        {effect === 'missing' ? t('sheet.readings.noData') : ref(factor.value)}
      </span>
      <span className="sheet-factor-lost">
        <span aria-hidden="true">{lost}</span>
        <span className="ui-hidden">
          {pointsLost === 0 ? t('sheet.factors.none') : plural('sheet.factors.lost', pointsLost)}
        </span>
      </span>
      <span className="sheet-bar" aria-hidden="true">
        <span style={{ width: `${Math.round((suitability ?? 0) * 100)}%` }} />
      </span>
      <span className={limiting ? 'sheet-factor-effect' : 'ui-hidden'}>{t(effectKey(factor))}</span>
    </li>
  );
}

// ---- tide ---------------------------------------------------------------------------------------------------

const portName = (series: TideSeries, locale: Locale): string | null => {
  const { source } = series;
  if (source.kind !== 'port') return null;
  return tidePorts().find((p) => p.id === source.portId)?.name[locale] ?? null;
};
/** Dark hours of the civil day. A day without sunrise or sunset has no bands: we do not guess which it is. */
export function nightsOf(point: LatLon, start: UtcMs, end: UtcMs): readonly NightBand[] {
  const sky = sunMoonDay(point, toCivilDate(start));
  return [
    ...(sky.sunrise === null ? [] : [{ from: start, to: sky.sunrise }]),
    ...(sky.sunset === null ? [] : [{ from: sky.sunset, to: end }]),
  ];
}

export function Tide({
  series,
  point,
  failed = false,
}: {
  readonly series: TideSeries | null;
  readonly point: LatLon;
  readonly failed?: boolean;
}) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const now = useApp((s) => s.now);
  const hour = useHour();
  // In the current hour the tide is told as it is now, not as it was at the full hour.
  const time = hour === floorHour(now) ? now : hour;
  const moment = series && tideAt(series, time);
  if (!series || !moment)
    return (
      <Section title={t('sheet.tide.title')}>
        <p>{t(failed ? 'sheet.tide.failed' : 'sheet.tide.none')}</p>
      </Section>
    );
  const { start, end } = civilDayBounds(toCivilDate(time));
  const port = portName(series, locale);
  const coefficient = tideCoefficient(series, time);
  const { phase } = moment;
  const words =
    phase === 'rising' || phase === 'falling'
      ? t(`sheet.tide.${phase}`, { time: f.duration(moment.next.t - time) })
      : t(`sheet.tide.${phase}`);
  return (
    <Section title={words}>
      <p className="sheet-port">
        {port ? t('sheet.tide.port', { port }) : t('sheet.tide.model')} · {f.day(time)}
      </p>
      <TideChart
        series={series}
        from={start}
        to={end}
        now={now}
        time={time}
        nights={nightsOf(point, start, end)}
        onPick={(at) => {
          const s = useApp.getState();
          if (addHours(at, 1) > s.now) s.setTime(at, false);
        }}
      />
      {port && coefficient && (
        <>
          <p className="sheet-coefficient">
            {t('sheet.tide.coefficient', {
              value: f.number(coefficient.value),
              band: t(`sheet.tide.band.${coefficient.band}`),
              range: f.height(coefficient.rangeM),
            })}
          </p>
          <div className="sheet-small">
            {t('sheet.tide.source', { port })}
            <Help label={t('sheet.tide.helpOpen')}>{t('sheet.tide.help')}</Help>
          </div>
        </>
      )}
      <p className="sheet-small">
        {!port && `${t('sheet.tide.modelNote')} `}
        {t(`sheet.tide.datum.${series.datum}`)}
      </p>
    </Section>
  );
}

// ---- readings -----------------------------------------------------------------------------------------------

const SHORE_KEY = {
  onshore: 'sheet.readings.windOnshore',
  offshore: 'sheet.readings.windOffshore',
  cross: 'sheet.readings.windCross',
} as const;
export function Readings({ hour, forecast }: { readonly hour: PointHour; readonly forecast: PointForecast }) {
  const { t, ref } = useI18n();
  const f = useFormat();
  const { shown: s, input } = hour;
  const { ground } = forecast;
  const none = t('sheet.readings.noData');
  const from = (deg: number | null) => (deg === null ? null : t(compassKey(deg, 'long')));
  const seconds = (v: number) => `${f.number(v)}${THIN}s`;
  const sea = (height: number | null, period: number | null, dir: number | null) => {
    if (height === null) return undefined;
    const name = from(dir);
    if (period !== null && name)
      return t('sheet.readings.wavesDetail', { from: name, period: seconds(period) });
    if (period !== null) return t('sheet.readings.periodOnly', { period: seconds(period) });
    return name ? t('sheet.readings.from', { from: name }) : undefined;
  };
  const depth = depthAt(hour, forecast);
  const change = changePer100m(ground.slopeDeg);
  const depthNotes = [
    t('sheet.readings.depthNote'),
    ...(change ? [t('sheet.readings.depthSlope', { change: f.depth(change) })] : []),
    ...(ground.depthSource === 'gebco'
      ? [t('sheet.readings.depthCoarse')]
      : ground.smoothedSeafloor
        ? [t('sheet.readings.depthSmoothed')]
        : []),
  ].join('. ');
  const trend = (
    v: number | null,
    small: number,
    of: 'temperature' | 'pressure',
    format: (n: number) => string,
  ): string | undefined => {
    if (v === null) return undefined;
    if (Math.abs(v) < small) return t(`sheet.readings.${of}Same`);
    const params = { change: format(Math.abs(v)) };
    return v > 0 ? t(`sheet.readings.${of}Up`, params) : t(`sheet.readings.${of}Down`, params);
  };
  const windDetail = [
    s.windFrom === null
      ? null
      : ground.toShore !== null && ground.shoreDistanceM <= SHORE_RELATION_MAX_M
        ? t('sheet.readings.windShore', {
            from: longBearing(s.windFrom),
            relation: t(SHORE_KEY[shoreRelation(s.windFrom, ground.toShore)]),
          })
        : t('sheet.readings.from', { from: longBearing(s.windFrom) }),
    s.gustMs === null ? null : t('sheet.readings.gust', { gust: f.speed(s.gustMs) }),
  ]
    .filter((x) => x !== null)
    .join('. ');
  const rain = s.precipitationMm ?? 0;
  const cloud = s.cloudCover === null ? null : f.percent(s.cloudCover);
  return (
    <Section title={t('sheet.readings.title')}>
      <List>
        <ListRow
          icon="depth"
          title={t(input.tide?.level.datum === 'lat' ? 'sheet.readings.depth' : 'sheet.readings.depthZero')}
          detail={depthNotes}
          figure={depth === null ? none : t('sheet.readings.approx', { value: f.depth(depth) })}
        />
        <ListRow
          icon="wave"
          title={t('sheet.readings.waves')}
          detail={sea(s.waveHeightM, s.wavePeriodS, s.waveFrom)}
          figure={s.waveHeightM === null ? none : f.height(s.waveHeightM)}
        />
        <ListRow
          lead={<span className="sheet-no-icon" />}
          title={
            <>
              {t('sheet.readings.swell')}
              <Help label={t('sheet.readings.swellHelpOpen')}>{t('sheet.readings.swellHelp')}</Help>
            </>
          }
          detail={sea(s.swellHeightM, s.swellPeriodS, s.swellFrom)}
          figure={s.swellHeightM === null ? none : f.height(s.swellHeightM)}
        />
        <ListRow
          icon="wind"
          title={t('sheet.readings.wind')}
          detail={windDetail || undefined}
          figure={s.windMs === null ? none : f.speed(s.windMs)}
        />
        <ListRow
          icon="current"
          title={t('sheet.readings.current')}
          detail={
            s.currentMs === null
              ? undefined
              : s.currentMs < CURRENT_DIRECTION_MIN || s.currentTowards === null
                ? t('sheet.readings.currentWeak')
                : t('sheet.readings.towards', { to: longBearing(s.currentTowards) })
          }
          figure={s.currentMs === null ? none : f.current(s.currentMs)}
        />
        <ListRow
          icon="temperature"
          title={t('sheet.readings.temperature')}
          detail={trend(input.seaTemperatureTrendC, 0.3, 'temperature', f.temperature)}
          figure={s.seaTemperatureC === null ? none : f.temperature(s.seaTemperatureC)}
        />
        <ListRow
          icon="pressure"
          title={t('sheet.readings.pressure')}
          detail={trend(input.pressureTrendHpa, 1, 'pressure', (n) => f.number(n))}
          figure={s.pressureHpa === null ? none : `${f.number(s.pressureHpa)}${THIN}hPa`}
        />
        <ListRow
          icon={s.cloudCover !== null && s.cloudCover > 50 ? 'cloud' : 'sun'}
          title={t('sheet.readings.air')}
          detail={
            cloud === null
              ? undefined
              : rain >= 0.1
                ? t('sheet.readings.airRain', { cloud, rain: f.number(rain, 1) })
                : t('sheet.readings.airDetail', { cloud })
          }
          figure={s.airTemperatureC === null ? none : f.temperature(s.airTemperatureC)}
        />
        <ListRow
          icon="seabed"
          title={t('sheet.readings.seabed')}
          figure={
            <span className="sheet-figure-words">{ref({ key: `factor.seabed.value.${ground.seabed}` })}</span>
          }
        />
      </List>
      <p className="sheet-small">{t('sheet.readings.nearest')}</p>
    </Section>
  );
}

// ---- sun and moon -------------------------------------------------------------------------------------------

type MoonName = 'new' | 'waxing' | 'full' | 'waning';
/** Within a day and a half of new or full, that is its name. */
export const moonName = (phase: number): MoonName =>
  phase < 0.05 || phase > 0.95 ? 'new' : phase < 0.45 ? 'waxing' : phase <= 0.55 ? 'full' : 'waning';
function MoonDisc({ phase }: { readonly phase: number }) {
  const R = 11;
  // Terminator: half an ellipse whose width follows the phase; lit side at the right while it grows.
  const k = Math.cos(2 * Math.PI * phase);
  const waxing = phase < 0.5;
  const rx = Math.abs(k) * R;
  const sweep = waxing === k > 0 ? 0 : 1;
  return (
    <svg
      className="sheet-moon"
      width={24}
      height={24}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx={12} cy={12} r={R} />
      <path
        d={`M12 ${12 - R}A${R} ${R} 0 0 ${waxing ? 1 : 0} 12 ${12 + R}A${rx} ${R} 0 0 ${sweep} 12 ${12 - R}Z`}
      />
    </svg>
  );
}
export function Sky({ point }: { readonly point: LatLon }) {
  const { t } = useI18n();
  const f = useFormat();
  const date = toCivilDate(useHour());
  const sky = sunMoonDay(point, date);
  const { sunrise, sunset, dawn, dusk, moonrise, moonset } = sky;
  return (
    <Section title={t('sheet.sky.title')}>
      <List>
        <ListRow
          icon="sun"
          title={
            sunrise !== null && sunset !== null
              ? t('sheet.sky.sunTimes', { rise: f.clock(sunrise), set: f.clock(sunset) })
              : t('sheet.sky.sun')
          }
          detail={
            dawn !== null && dusk !== null
              ? t('sheet.sky.twilight', { dawn: f.clock(dawn), dusk: f.clock(dusk) })
              : undefined
          }
        />
        <ListRow
          lead={<MoonDisc phase={sky.moonPhase} />}
          title={t('sheet.sky.moon', {
            phase: t(`sheet.sky.phase.${moonName(sky.moonPhase)}`),
            lit: f.percent(sky.moonIllumination * 100),
          })}
          detail={
            <>
              {moonrise !== null && moonset !== null
                ? t(moonrise < moonset ? 'sheet.sky.moonTimes' : 'sheet.sky.moonTimesSetFirst', {
                    rise: f.clock(moonrise),
                    set: f.clock(moonset),
                  })
                : moonrise !== null
                  ? t('sheet.sky.moonRise', { rise: f.clock(moonrise) })
                  : moonset !== null && t('sheet.sky.moonSet', { set: f.clock(moonset) })}
              {'. '}
              {t('sheet.sky.weak')}
            </>
          }
        />
      </List>
    </Section>
  );
}

// ---- rules --------------------------------------------------------------------------------------------------

export function RulesPart({
  point,
  species,
  inPort,
}: {
  readonly point: LatLon;
  readonly species: SpeciesId | null;
  readonly inPort: boolean;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const time = useHour();
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const rules = rulesAt(point, species, mode, time, regulations(), inPort);
  if (rules.kind === 'unknownArea')
    return (
      <Section title={t('sheet.rules.unknownTitle')}>
        <p>{t('sheet.rules.unknownArea')}</p>
      </Section>
    );
  return (
    <Section
      title={
        species
          ? t('sheet.rules.title', { species: speciesName(i18n, species).toLocaleLowerCase() })
          : t('sheet.rules.general')
      }
    >
      {rules.species.length > 0 && (
        <ul className="sheet-rules" role="list">
          {rules.species.map((r) => (
            <RuleRow key={r.rule.id} {...r} />
          ))}
        </ul>
      )}
      {species ? (
        <details className="sheet-more">
          <summary>
            <Icon name="chevronDown" size={20} />
            {t('sheet.rules.showGeneral')}
          </summary>
          <General rules={rules.general} />
        </details>
      ) : (
        <General rules={rules.general} />
      )}
      <p className="sheet-small">{t('sheet.rules.disclaimer')}</p>
    </Section>
  );
}
const General = ({ rules }: { readonly rules: readonly Rule[] }) => (
  <ul className="sheet-rules" role="list">
    {rules.map((r) => (
      <RuleRow key={r.rule.id} {...r} />
    ))}
  </ul>
);
/** "05-01" of the rule as "1 de mayo" of any year. */
const monthDayText = (monthDay: string, locale: Locale) =>
  dateFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    Date.parse(`2024-${monthDay}T00:00:00Z`),
  );
function RuleRow({ rule, status, endsSoon }: Rule) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const time = useHour();
  const d = rule.rule;
  const params: Record<string, string> =
    d.kind === 'minimumSize'
      ? { value: t(`legal.unit.${d.unit}`, { value: f.number(d.value) }) }
      : d.kind === 'dailyLimit'
        ? { value: f.number(d.value) }
        : d.kind === 'declareCatch'
          ? { value: f.number(d.withinHours) }
          : d.kind === 'closedSeason'
            ? { from: monthDayText(d.from, locale), to: monthDayText(d.to, locale) }
            : {};
  const unconfirmed = status === 'unconfirmed';
  const closedNow = d.kind === 'closedSeason' && status === 'inForce' && inYearlyRange(time, d.from, d.to);
  const until = rule.validTo === null ? '' : f.date(rule.validTo);
  return (
    <li data-status={status}>
      <p className="sheet-rule-text">{t(rule.messageKey, params)}</p>
      {closedNow && (
        <p>
          <b>{t('sheet.rules.closedNow')}</b>
        </p>
      )}
      {unconfirmed && (
        <p>
          <b>{t('sheet.rules.unconfirmed')}.</b> {t('sheet.rules.unconfirmedBody', { date: until })}
        </p>
      )}
      {endsSoon && <p>{t('sheet.rules.ends', { date: until })}</p>}
      {status === 'upcoming' && <p>{t('sheet.rules.starts', { date: f.date(rule.validFrom) })}</p>}
      {rule.caution && <p>{t(rule.caution)}</p>}
      <p className="sheet-rule-source">
        <ExternalLink href={rule.sourceUrl} newTab={t('ui.newTab')}>
          {rule.sourceName}
        </ExternalLink>
        <span>
          {t('sheet.rules.checked', { date: f.date(civilDayBounds(asDate(rule.dateChecked)).start) })}
        </span>
      </p>
    </li>
  );
}
const asDate = (d: string) => d as ReturnType<typeof toCivilDate>;

// ---- records ------------------------------------------------------------------------------------------------

const CELL = 0.25;
export function Records({
  point,
  records,
}: {
  readonly point: LatLon;
  readonly records: SpeciesRecords | null;
}) {
  const i18n = useI18n();
  const { t, plural } = i18n;
  const f = useFormat();
  const cell = records?.cells.find(
    (c) =>
      point.lat >= c.south && point.lat < c.south + CELL && point.lon >= c.west && point.lon < c.west + CELL,
  );
  // Without a square there was no search here, so there is nothing to say.
  if (!records || !cell) return null;
  const found = SPECIES_IDS.flatMap((id) => (cell.counts[id] ? [{ id, n: cell.counts[id] }] : [])).sort(
    (a, b) => b.n - a.n,
  );
  return (
    <Section title={t('sheet.records.title')}>
      {found.length === 0 ? (
        <p>{t('sheet.records.none')}</p>
      ) : (
        <ul className="sheet-records" role="list">
          {found.map(({ id, n }) => (
            <li key={id}>
              <b>{speciesName(i18n, id)}</b> <span>{plural('sheet.records.count', n)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="sheet-small">
        {t('sheet.records.note')}{' '}
        {t('sheet.records.source', { date: f.date(civilDayBounds(asDate(records.retrieved)).start) })}
      </p>
    </Section>
  );
}

// ---- sources ------------------------------------------------------------------------------------------------

export function Sources({ forecast, saved }: { readonly forecast: PointForecast; readonly saved: boolean }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const now = useApp((s) => s.now);
  const { provenance, satellite, tides, ground } = forecast;
  const age = (kind: 'weather' | 'waves' | 'ocean' | 'tides', fetchedAt: UtcMs) => {
    const { ageMs, level } = freshnessOf(kind, fetchedAt, now, 'network');
    return (
      <span className="sheet-age" data-level={level}>
        {t('sheet.sources.age', { age: f.age(ageMs) })}
      </span>
    );
  };
  const port = tides && portName(tides, locale);
  return (
    <Section title={t('sheet.sources.title')}>
      {saved && <p className="sheet-small">{t('sheet.sources.saved')}</p>}
      <List>
        {(['waves', 'ocean', 'weather'] as const).map((group) => {
          const p = provenance[group];
          return (
            <ListRow
              key={group}
              title={t(`sheet.sources.${group}`)}
              detail={
                p
                  ? t(p.acrossLand ? 'sheet.sources.across' : 'sheet.sources.cell', {
                      source: 'Open-Meteo',
                      distance: f.distance(p.distanceKm),
                    })
                  : t('sheet.sources.none')
              }
              {...(p ? { figure: age(group, p.fetchedAt) } : {})}
            />
          );
        })}
        <ListRow
          title={t('sheet.sources.tide')}
          detail={
            tides
              ? port
                ? t('sheet.sources.meteogalicia', { port })
                : t('sheet.sources.modelTide')
              : t('sheet.sources.none')
          }
          {...(tides ? { figure: age('tides', tides.fetchedAt) } : {})}
        />
        {(['chlorophyll', 'front'] as const).map((kind) => {
          const date = satellite[`${kind}Date`];
          return (
            date !== null && (
              <ListRow
                key={kind}
                title={t(`sheet.sources.${kind}`)}
                detail={t(`sheet.sources.${kind}From`)}
                figure={f.date(date)}
              />
            )
          );
        })}
        <ListRow
          title={t('sheet.sources.seafloor')}
          detail={t(ground.depthSource === 'gebco' ? 'sheet.sources.gebco' : 'sheet.sources.emodnet')}
        />
        <ListRow
          title={t('sheet.sources.coast')}
          detail={t(ground.maskFromDepth ? 'sheet.sources.coastFromDepth' : 'sheet.sources.osm')}
        />
      </List>
      <p className="sheet-small">
        {t('sheet.sources.ageNote')}{' '}
        <ExternalLink href="https://open-meteo.com/" newTab={t('ui.newTab')}>
          {t('sheet.sources.openMeteo')}
        </ExternalLink>
      </p>
    </Section>
  );
}
