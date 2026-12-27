import { type CatchEntry, type SpeciesId } from '@marea/shared';
import { useMemo } from 'react';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Section } from '../ui/index.tsx';
import { type Group, insightsFrom } from './insights.ts';

/** What repeats in the user's own log. Always as days counted, always with the doubt written beside it. */
export function InsightsPanel({
  entries,
  species,
}: {
  readonly entries: readonly CatchEntry[];
  readonly species: SpeciesId | null;
}) {
  const { t, plural } = useI18n();
  const f = useFormat();
  const found = useMemo(() => insightsFrom(entries, species), [entries, species]);
  const ofDays = (g: Pick<Group, 'good' | 'days'>) =>
    t('log.insight.ofDays', { good: f.number(g.good), days: f.number(g.days) });
  if (found.kind === 'tooFew') {
    return (
      <Section level={2} title={t('log.insight.title')}>
        <p>{plural('log.insight.missing', found.missing)}</p>
        <p className="log-quiet">{t('log.insight.blankHelp')}</p>
      </Section>
    );
  }
  return (
    <Section level={2} title={t('log.insight.title')}>
      <p className="log-total">
        <strong>{ofDays(found)}</strong> {t('log.insight.withCatch')}
      </p>
      {!found.comparable ? (
        <p>{t(found.good === 0 ? 'log.insight.noGood' : 'log.insight.noBlank')}</p>
      ) : found.comparisons.length === 0 ? (
        <p>{t('log.insight.notEnoughSpread')}</p>
      ) : (
        <>
          <p>{t('log.insight.caution')}</p>
          {found.comparisons.map((c) => (
            <div className="log-comparison" key={c.dimension}>
              <h3>{t(`log.insight.${c.dimension}.title`)}</h3>
              <ul role="list">
                {c.groups.map((g) => (
                  <li key={g.label}>
                    <span>{t(g.label)}</span>
                    <span className="log-bar" aria-hidden="true">
                      <i style={{ inlineSize: `${(100 * g.good) / g.days}%` }} />
                    </span>
                    <span>{ofDays(g)}</span>
                  </li>
                ))}
              </ul>
              {c.standsOut && (
                <p>
                  {t('log.insight.standsOut', {
                    group: t(c.standsOut.label),
                    share: ofDays(c.standsOut),
                  })}
                </p>
              )}
            </div>
          ))}
        </>
      )}
      {found.withoutConditions > 0 && (
        <p className="log-quiet">{plural('log.insight.withoutConditions', found.withoutConditions)}</p>
      )}
      {found.samples > 0 && <p className="log-quiet">{plural('log.insight.samples', found.samples)}</p>}
    </Section>
  );
}
