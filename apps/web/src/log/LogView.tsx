import { dateFormat } from '../i18n/dates.ts';
import { type CatchEntry, type SpeciesId, SPECIES_IDS, toCivilDate } from '@marea/shared';
import { useMemo, useState } from 'react';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { ConnectionLine } from '../offline/ConnectionLine.tsx';
import {
  Button,
  Chip,
  EmptyNote,
  ErrorNote,
  Icon,
  IconButton,
  List,
  ListRow,
  Loading,
  Section,
  Skeleton,
} from '../ui/index.tsx';
import { DataControls } from './DataControls.tsx';
import { InsightsPanel } from './InsightsPanel.tsx';
import { openEntry, openNewEntry } from './host.ts';
import { catchName, speciesName } from './names.ts';
import { useLog, usePhoto } from './useLog.ts';
import './log.css';

/** Rows drawn at once. A log of years stays quick to open. */
const PAGE = 60;

export function LogView() {
  const { t } = useI18n();
  const { state, retry } = useLog();
  const [chosen, setSpecies] = useState<SpeciesId | null>(null);
  const [shown, setShown] = useState(PAGE);
  const navigate = useApp((s) => s.navigate);
  const panel = useApp((s) => s.panel);
  const all = useMemo(() => (state.status === 'ready' ? state.entries : []), [state]);
  const present = useMemo(() => SPECIES_IDS.filter((id) => all.some((e) => e.species === id)), [all]);
  // The last catch of the chosen species may have been deleted.
  const species = chosen && present.includes(chosen) ? chosen : null;
  const entries = species ? all.filter((e) => e.species === species) : all;
  const add = (outcome: CatchEntry['outcome']) =>
    openNewEntry({
      point: panel.kind === 'place' ? panel.point : null,
      placeName: panel.kind === 'place' ? panel.name : null,
      conditions: null,
      outcome,
    });
  const actions = (
    <>
      <Button tone="primary" icon="plus" onClick={() => add('catch')}>
        {t('log.add')}
      </Button>
      <Button onClick={() => add('blank')}>{t('log.outcome.blank')}</Button>
    </>
  );
  return (
    <section className="log" aria-labelledby="log-title">
      <header className="log-head">
        <IconButton icon="back" look="bare" label={t('log.back')} onClick={() => navigate('map')} />
        <h1 id="log-title">{t('log.title')}</h1>
      </header>
      <div className="log-body">
        <ConnectionLine />
        {state.status === 'loading' && (
          <Loading>
            <Skeleton height="56px" />
            <Skeleton height="56px" />
            <Skeleton height="56px" />
          </Loading>
        )}
        {state.status === 'error' && <ErrorNote code={state.error.code} onRetry={retry} />}
        {state.status === 'ready' && all.length === 0 && (
          <>
            <EmptyNote reason="noCatches" />
            <Section level={2} title={t('log.data.title')}>
              <DataControls />
            </Section>
          </>
        )}
        {state.status === 'ready' && all.length > 0 && (
          <div className="log-columns">
            <div>
              {present.length > 1 && (
                <div className="log-chips" role="group" aria-label={t('log.filter')}>
                  <Chip pressed={species === null} onClick={() => setSpecies(null)}>
                    {t('log.filterAll')}
                  </Chip>
                  {present.map((id) => (
                    <Chip key={id} pressed={species === id} onClick={() => setSpecies(id)}>
                      {speciesName(t, id)}
                    </Chip>
                  ))}
                </div>
              )}
              <Months entries={entries.slice(0, shown)} />
              {entries.length > shown && (
                <Button wide onClick={() => setShown(shown + PAGE)}>
                  {t('log.showMore')}
                </Button>
              )}
            </div>
            <div>
              <InsightsPanel entries={all} species={species} />
              <Section level={2} title={t('log.data.title')}>
                <DataControls />
              </Section>
            </div>
          </div>
        )}
      </div>
      {state.status !== 'error' && <footer className="log-foot">{actions}</footer>}
    </section>
  );
}

function Months({ entries }: { readonly entries: readonly CatchEntry[] }) {
  const { locale } = useI18n();
  const months = useMemo(() => {
    const name = dateFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Madrid',
    });
    const out = new Map<string, { title: string; entries: CatchEntry[] }>();
    for (const e of entries) {
      const key = toCivilDate(e.caughtAt).slice(0, 7);
      const month = out.get(key) ?? { title: name.format(e.caughtAt), entries: [] };
      month.entries.push(e);
      out.set(key, month);
    }
    return [...out];
  }, [entries, locale]);
  return months.map(([key, month]) => (
    <Section key={key} level={2} title={month.title.charAt(0).toUpperCase() + month.title.slice(1)}>
      <List>
        {month.entries.map((e) => (
          <Row key={e.id} entry={e} />
        ))}
      </List>
    </Section>
  ));
}

function Row({ entry }: { readonly entry: CatchEntry }) {
  const { t } = useI18n();
  const f = useFormat();
  const photo = usePhoto(entry.photoIds[0] ?? null);
  const blank = entry.outcome === 'blank';
  const c = entry.conditions;
  const title = blank
    ? entry.species || entry.otherSpecies
      ? t('log.row.blankFor', { species: catchName(t, entry) })
      : t('log.outcome.blank')
    : catchName(t, entry);
  const size =
    entry.lengthCm !== null
      ? `${f.number(entry.lengthCm, Number.isInteger(entry.lengthCm) ? 0 : 1)}\u202fcm`
      : entry.weightKg !== null
        ? `${f.number(entry.weightKg, 2)}\u202fkg`
        : undefined;
  const sea = [
    c?.tidePhase && t(`log.insight.tide.${c.tidePhase}`),
    typeof c?.score === 'number' && t('log.row.index', { n: f.number(c.score) }),
  ].filter((x): x is string => Boolean(x));
  return (
    <ListRow
      onClick={() => openEntry(entry)}
      lead={
        <span className="log-thumb" data-blank={blank || undefined}>
          {photo ? <img src={photo} alt="" /> : <Icon name={blank ? 'wave' : 'fish'} />}
        </span>
      }
      title={<bdi>{title}</bdi>}
      detail={
        <>
          <span className="log-line">{`${f.day(entry.caughtAt)}, ${f.clock(entry.caughtAt)}`}</span>
          {entry.placeName && <bdi className="log-line log-row-place">{entry.placeName}</bdi>}
          {sea.length > 0 && (
            <span className="log-line">{sea.map((x) => x.replaceAll(' ', '\u00a0')).join(' · ')}</span>
          )}
          {c?.origin === 'sample' && <span className="log-line">{t('log.sample')}</span>}
        </>
      }
      {...(size === undefined ? {} : { figure: size })}
    />
  );
}
