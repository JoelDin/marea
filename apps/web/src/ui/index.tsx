/**
 * Plain, accessible versions of the shared controls, so other parts can be built before the styled ones land.
 * The shell builder replaces the bodies; props are frozen in contracts.ts.
 */
import { type ReactNode, useId } from 'react';
import {
  type ButtonProps,
  type ErrorNoteProps,
  type IconButtonProps,
  type IconName,
  type LoadableViewProps,
  type ScoreBadgeProps,
  type SegmentedProps,
  type SheetProps,
} from '../contracts.ts';
import { useI18n } from '../i18n/index.ts';

export function Icon({ name }: { readonly name: IconName }) {
  return <svg width="24" height="24" aria-hidden="true" data-icon={name} />;
}
export function Button({ children, onClick, tone = 'plain', icon, disabled, busy }: ButtonProps) {
  return (
    <button type="button" data-tone={tone} disabled={disabled} aria-busy={busy} onClick={onClick}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
export function IconButton({ icon, label, onClick, pressed }: IconButtonProps) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
export function Sheet({ title, children, onClose, position, onPosition }: SheetProps) {
  const { t } = useI18n();
  return (
    <section aria-label={title} data-position={position}>
      <h2>{title}</h2>
      <IconButton
        icon={position === 'full' ? 'chevronDown' : 'chevronUp'}
        label={t(position === 'full' ? 'ui.sheet.collapse' : 'ui.sheet.expand')}
        onClick={() => onPosition(position === 'low' ? 'half' : position === 'half' ? 'full' : 'low')}
      />
      {onClose && <IconButton icon="close" label={t('ui.close')} onClick={onClose} />}
      {children}
    </section>
  );
}
export function ScoreBadge({ score, band, blocked }: ScoreBadgeProps) {
  return (
    <span data-band={band} data-blocked={blocked}>
      {score ?? '–'}
    </span>
  );
}
export function ErrorNote({ code, onRetry }: ErrorNoteProps) {
  const { t } = useI18n();
  return (
    <div role="alert">
      <p>{t(`error.${code}.title`)}</p>
      <p>{t(`error.${code}.body`)}</p>
      {onRetry && <Button onClick={onRetry}>{t('ui.retry')}</Button>}
    </div>
  );
}
export function LoadableView<T>({ state, skeleton, onRetry, children }: LoadableViewProps<T>): ReactNode {
  const { t } = useI18n();
  switch (state.status) {
    case 'idle':
    case 'loading':
      return skeleton;
    case 'empty':
      return <p>{t(`empty.${state.reason}.title`)}</p>;
    case 'error':
      return <ErrorNote code={state.error.code} {...(state.error.retryable && onRetry ? { onRetry } : {})} />;
    case 'ready':
      return children(state.value, state.freshness);
  }
}
