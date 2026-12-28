import { type RefObject, Suspense, lazy, useEffect, useRef } from 'react';
import { HomeSheet } from '../app/HomeSheet.tsx';
import { useShell } from '../app/shell.ts';
import { useApp } from '../app/store.ts';
import { loadMessages, useFormat, useI18n } from '../i18n/index.ts';
import { register } from '../i18n/translator.ts';
import {
  Age,
  Boundary,
  Button,
  Confidence,
  Icon,
  Plate,
  PlateAnswer,
  PlateDanger,
  SafetyLine,
  Skeleton,
  announce,
} from '../ui/index.tsx';
import { LoadingPlate } from './HomePanel.tsx';
import { plateMessages } from './messages-plate.ts';
import { hourOf, openSpot } from './open.ts';
import { plateOf } from './answer.ts';
import { useHome } from './load.ts';
import { useProposal } from '../score/proposal.ts';

register(plateMessages);
const Details = lazy(async () => (await Promise.all([import('./Details.tsx'), loadMessages()]))[0]);

/** Tells a screen reader that the advice is another one. The first is read with the page, unless it is a danger. */
function Told({
  text,
  danger,
  lastRef,
}: {
  readonly text: string;
  readonly danger: boolean;
  readonly lastRef: RefObject<string | null>;
}) {
  useEffect(() => {
    if (lastRef.current === text) return;
    if (danger || lastRef.current !== null) announce(text, danger);
    lastRef.current = text;
  }, [text, danger, lastRef]);
  return null;
}

/** The answer, always on screen, and the sheet that explains it. */
export default function Answer() {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const [state, retry] = useHome();
  const now = useApp((s) => s.now);
  const online = useApp((s) => s.online);
  const settings = useApp((s) => s.settings);
  const isHome = useApp((s) => s.panel.kind === 'home');
  const lastRef = useRef<string | null>(null);
  const sheet = (
    <HomeSheet>
      <Boundary fallback={() => null}>
        <Suspense fallback={<Skeleton height="120px" />}>
          <Details state={state} onRetry={retry} />
        </Suspense>
      </Boundary>
    </HomeSheet>
  );

  const answer = state.status === 'ready' ? state.value.ranking.answer : null;
  // The week without a window explains itself without a tap. So does the question of the first use.
  const explain = isHome && (answer?.kind === 'noSafeWindow' || (answer !== null && !settings.speciesChosen));
  useEffect(() => {
    if (explain && useShell.getState().sheet === 'low') useShell.getState().setSheet('half');
  }, [explain]);

  const answered = state.status !== 'loading';
  useEffect(() => {
    if (answered) useShell.setState({ answered });
  }, [answered]);

  // The map marks and names the spot that the plate proposes.
  useEffect(() => {
    useProposal.setState({
      proposal:
        answer?.kind === 'go'
          ? { spot: answer.spot, window: { ...answer.window, low: answer.window.confidence.band === 'low' } }
          : answer?.kind === 'flat'
            ? { spot: answer.spot, window: null }
            : null,
    });
  }, [answer]);

  if (state.status === 'loading')
    return (
      <>
        <LoadingPlate />
        {sheet}
      </>
    );
  if (state.status === 'error') {
    const title = t(`error.${state.error.code}.title`);
    const body = t(`error.${state.error.code}.body`);
    const safety = t('home.safety.unknown');
    return (
      <>
        <Plate
          spoken={`${safety}. ${t('home.noZone')}. ${title}. ${body}`}
          safety={<SafetyLine level="unknown">{safety}</SafetyLine>}
          {...(state.error.retryable ? { action: <Button onClick={retry}>{t('ui.retry')}</Button> } : {})}
        >
          <PlateAnswer when={title} line={body} />
        </Plate>
        {sheet}
      </>
    );
  }

  const { value: home, freshness, refreshing } = state;
  const view = plateOf(
    home,
    freshness,
    {
      now,
      mode: settings.mode ?? 'shore',
      any: settings.species === 'any',
      maxDistanceKm: settings.maxDistanceKm,
    },
    i18n,
    f,
  );
  if (!answer || !view) return sheet;
  const age = <Age freshness={freshness} refreshing={refreshing} offline={!online} />;
  const see = () => {
    if (view.tone === 'plain' && (answer.kind === 'go' || answer.kind === 'flat')) {
      const r = home.ranking.ranked.find((x) => x.spot.id === answer.spot.id);
      return openSpot(answer.spot, r ? hourOf(r, now) : now, i18n);
    }
    useApp.getState().openPanel({ kind: 'home' });
    useShell.getState().setSheet('half');
  };
  const told = <Told text={view.spoken} danger={view.tone === 'danger'} lastRef={lastRef} />;
  if (view.tone === 'danger')
    return (
      <>
        {told}
        <Plate
          tone="danger"
          spoken={view.spoken}
          safety={
            <SafetyLine level="danger" age={age}>
              {view.safety}
            </SafetyLine>
          }
          open={{ label: `${view.headline}. ${t('home.see.sea')}`, onClick: see }}
        >
          <PlateDanger
            headline={view.headline}
            cause={view.cause}
            official={view.official}
            after={view.after}
          />
        </Plate>
        {sheet}
      </>
    );
  const { when, label, place, band, careful, line } = view;
  const opens = place && answer.kind !== 'noSpots' ? 'home.see.spot' : 'home.see.more';
  return (
    <>
      {told}
      <Plate
        spoken={view.spoken}
        safety={
          <SafetyLine level={view.level} age={age}>
            {view.safety}
          </SafetyLine>
        }
        open={{ label: `${[label, when, place].filter(Boolean).join(', ')}. ${t(opens)}`, onClick: see }}
      >
        <PlateAnswer
          when={when}
          {...(label ? { label } : {})}
          {...(place ? { place } : {})}
          line={
            <>
              {band && <Confidence band={band} />}
              {careful && (
                <span className="ui-plate-careful">
                  <Icon name="warning" size={20} />
                  {t('home.careful')}
                </span>
              )}
              {line && <span>{line}</span>}
            </>
          }
        />
      </Plate>
      {sheet}
    </>
  );
}
