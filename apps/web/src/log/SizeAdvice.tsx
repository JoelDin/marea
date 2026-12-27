import { type Regulation, type UtcMs } from '@marea/shared';
import { useFormat, useI18n } from '../i18n/index.ts';
import { ExternalLink, Notice } from '../ui/index.tsx';
import { type DeclareRule, type SizeAdvice, type SizeCheck } from './legal.ts';

function Source({ rule }: { readonly rule: Regulation }) {
  const { t } = useI18n();
  const f = useFormat();
  // A day without an hour: noon keeps it the same day in every zone.
  const checked = f.date(Date.parse(`${rule.dateChecked}T12:00Z`) as UtcMs);
  return (
    <span className="log-source">
      <ExternalLink href={rule.sourceUrl} newTab={t('log.newTab')}>
        {rule.sourceName}
      </ExternalLink>
      <span>{t('log.size.checked', { date: checked })}</span>
    </span>
  );
}

/** Sea bass and pollack must be reported within a day: the moment to say so is when the catch is written down. */
export function DeclareNote({ rule }: { readonly rule: DeclareRule }) {
  const { t } = useI18n();
  return (
    <Notice title={t('log.declare.title', { hours: rule.rule.withinHours })}>
      <Source rule={rule} />
    </Notice>
  );
}

/** Minimum size of the species, with its official text, and a warning when the fish is under it. */
export function SizeAdviceBox({
  advice,
  released,
}: {
  readonly advice: SizeAdvice;
  readonly released: boolean;
}) {
  const { t } = useI18n();
  const f = useFormat();
  if (advice.kind === 'none') return null;
  if (advice.kind === 'unknown') return <p className="log-quiet">{t('log.size.unknown')}</p>;
  const size = ({ rule }: SizeCheck): string =>
    t(`log.size.${rule.rule.unit}`, {
      n: f.number(rule.rule.value, Number.isInteger(rule.rule.value) ? 0 : 1),
    });
  const under = advice.checks.filter((c) => c.under === true);
  const shown = under.length > 0 ? under : advice.checks;
  const lines = shown.map((c) => (
    <li key={c.rule.id}>
      <span>
        {t(`log.size.from.${c.rule.jurisdiction}`, { size: size(c) })}
        {c.unconfirmed && ` ${t('log.size.unconfirmed')}`}
      </span>
      <Source rule={c.rule} />
    </li>
  ));
  return (
    <div role="status">
      {under.length > 0 ? (
        <Notice tone="caution" title={t('log.size.under')}>
          <p>{t(released ? 'log.size.released' : 'log.size.release')}</p>
          <ul className="log-rules">{lines}</ul>
        </Notice>
      ) : (
        <ul className="log-rules">{lines}</ul>
      )}
    </div>
  );
}
