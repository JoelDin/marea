import { type ReactNode } from 'react';
import { Icon } from './icons.tsx';

/**
 * The answer at the top of the screen. It grows with its text and never hides the safety line, which comes first.
 * What it shows is drawn for the eye and said once, in `spoken`, as the main heading of the page.
 */
export function Plate({
  tone = 'plain',
  spoken,
  safety,
  children,
  open,
  action,
}: {
  // prettier-ignore
  readonly tone?: 'plain' | 'danger';
  /** "Mejor hoy, de 16 a 18 horas, en Cabo de San Cibrao. Confianza media." */
  readonly spoken: string;
  /** A `SafetyLine`. In danger, when the headline says it, only the age is needed. */
  readonly safety: ReactNode;
  readonly children?: ReactNode;
  /** Makes the whole plate a button. The label starts with the text that is seen. */
  readonly open?: { readonly label: string; readonly onClick: () => void };
  /** A button of its own, for an answer that could not be given. */
  readonly action?: ReactNode;
}) {
  return (
    <div className="ui-plate" data-tone={tone}>
      <h1 className="ui-hidden">{spoken}</h1>
      {safety}
      <div className="ui-plate-answer" aria-hidden="true">
        {children}
      </div>
      {action && <div className="ui-plate-action">{action}</div>}
      {open && (
        <button type="button" className="ui-plate-open" aria-label={open.label} onClick={open.onClick} />
      )}
    </div>
  );
}

/** "16–18 h" beside "Mejor hoy" and the place; under them, one line (confidence and tide). */
export function PlateAnswer({
  when,
  label,
  place,
  line,
}: {
  readonly when: string;
  readonly label?: string;
  readonly place?: string;
  readonly line?: ReactNode;
}) {
  // A sentence such as "Nada que recomendar" needs a smaller figure than "16–18 h".
  return (
    <>
      <div className="ui-plate-main" data-long={when.length > 9 || undefined}>
        <strong>{when}</strong>
        <span>
          {label && <span>{label}</span>}
          {place && <b>{place}</b>}
        </span>
      </div>
      {line && <div className="ui-plate-line">{line}</div>}
    </>
  );
}

/** Danger: octagon, headline and cause. `after` is "Después: 17–19 h en …" when a window comes later today. */
export function PlateDanger({
  headline,
  cause,
  official,
  after,
}: {
  readonly headline: string;
  readonly cause?: ReactNode;
  /** Hidden while the line under the plate names the warning and its end. */
  readonly official?: ReactNode;
  readonly after?: ReactNode;
}) {
  return (
    <>
      <div className="ui-plate-danger">
        <Icon name="danger" size={44} />
        <strong>{headline}</strong>
      </div>
      {(cause || official || after) && (
        <div className="ui-plate-cause">
          {cause && <span>{cause}</span>}
          {official && <span className="ui-plate-official">{official}</span>}
          {after && <b>{after}</b>}
        </div>
      )}
    </>
  );
}
