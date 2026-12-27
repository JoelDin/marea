import { type ConditionsSnapshot } from '@marea/shared';
import { useFormat, useI18n } from '../i18n/index.ts';
import { type ConditionsState } from './useConditions.ts';

/** The snapshot, read only. What was not known then says so. */
export function ConditionsList({ value }: { readonly value: ConditionsSnapshot }) {
  const { t } = useI18n();
  const f = useFormat();
  const or = (v: number | null, show: (v: number) => string): string =>
    v === null ? t('log.noData') : show(v);
  const rows: readonly (readonly [string, string])[] = [
    [t('log.conditions.waves'), waves()],
    [t('log.conditions.tide'), tide()],
    [t('log.conditions.water'), or(value.seaTemperatureC, f.temperature)],
    [t('log.conditions.wind'), or(value.windMs, f.speed)],
    [
      t('log.conditions.light'),
      value.lightPhase ? t(`log.insight.light.${value.lightPhase}`) : t('log.noData'),
    ],
    [t('log.conditions.depth'), or(value.depthLatM, f.depth)],
    [t('log.conditions.index'), or(value.score, (v) => t('log.conditions.of100', { n: f.number(v) }))],
  ];
  function waves(): string {
    if (value.waveHeightM === null) return t('log.noData');
    const height = f.height(value.waveHeightM);
    return value.wavePeriodS === null
      ? height
      : t('log.conditions.wavesPeriod', { height, period: f.number(value.wavePeriodS) });
  }
  function tide(): string {
    if (!value.tidePhase) return t('log.noData');
    const phase = t(`log.insight.tide.${value.tidePhase}`);
    return value.tideHeightM === null ? phase : `${phase}, ${f.height(value.tideHeightM)}`;
  }
  return (
    <dl className="log-facts">
      {rows.map(([name, text]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ConditionsBox({ state }: { readonly state: ConditionsState }) {
  const { t } = useI18n();
  const f = useFormat();
  return (
    <section
      className="log-conditions"
      aria-label={t('log.conditions.title')}
      aria-busy={state.status === 'loading'}
    >
      <h3>{t('log.conditions.title')}</h3>
      {state.value ? (
        <>
          <p className="log-quiet">
            {t('log.conditions.at', { when: f.dateTime(state.value.t) })}
            {state.value.origin === 'sample' && ` · ${t('log.sample')}`}
          </p>
          <ConditionsList value={state.value} />
        </>
      ) : (
        <p>
          {t(
            state.status === 'loading'
              ? 'log.conditions.loading'
              : state.status === 'noPlace'
                ? 'log.conditions.noPlace'
                : 'log.conditions.none',
          )}
        </p>
      )}
      <p className="log-quiet">{t('log.private')}</p>
    </section>
  );
}
