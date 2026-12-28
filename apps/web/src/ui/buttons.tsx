import { type ReactNode, type Ref, useId } from 'react';
import { type ButtonProps, type IconButtonProps, type IconName, type SegmentedProps } from '../contracts.ts';
import { Icon } from './icons.tsx';

interface MoreButtonProps extends ButtonProps {
  /** Sends the form around it. `onClick` still runs first. */
  readonly submit?: boolean;
  /** Fills the width of its column. */
  readonly wide?: boolean;
  /** Danger only: filled, for the last step of a confirmation. */
  readonly final?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}
/**
 * One `primary` per screen. While `busy`, change the text to a verb ("Guardando…"): the button keeps the focus
 * and ignores presses.
 */
export function Button({
  children,
  onClick,
  tone = 'plain',
  icon,
  disabled,
  busy,
  submit,
  wide,
  final,
  ref,
}: MoreButtonProps) {
  // prettier-ignore
  return (
    <button
      ref={ref}
      type={submit ? 'submit' : 'button'}
      className="ui-button"
      data-tone={tone}
      data-wide={wide || undefined}
      data-final={final || undefined}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={(e) => {
        if (busy) e.preventDefault();
        else onClick();
      }}
    >
      {icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
    </button>
  );
}

interface MoreIconButtonProps extends IconButtonProps {
  /** `round` over the map, `bare` inside panels and headers. */
  readonly look?: 'round' | 'bare';
  /** The button opens a dialog or a menu. */
  readonly opens?: 'dialog' | 'menu';
  readonly disabled?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}
export function IconButton({
  icon,
  label,
  onClick,
  pressed,
  look = 'round',
  opens,
  disabled,
  ref,
}: MoreIconButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className="ui-icon-button"
      data-look={look}
      aria-label={label}
      title={label}
      data-icon={icon}
      aria-pressed={pressed}
      aria-haspopup={opens}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Pill of 48 px. With `pressed` it is an on/off filter; without it, a plain action such as the species pill. */
export function Chip({
  children,
  onClick,
  icon,
  pressed,
  opens,
  ref,
}: {
  // prettier-ignore
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly icon?: IconName;
  readonly pressed?: boolean;
  /** Draws a chevron: the pill opens a dialog. */
  readonly opens?: 'dialog';
  readonly ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="ui-chip"
      aria-pressed={pressed}
      aria-haspopup={opens}
      onClick={onClick}
    >
      {icon && <Icon name={icon} size={20} />}
      <span>{children}</span>
      {opens && <Icon name="chevronDown" size={20} />}
    </button>
  );
}

/** Two to four short options, side by side. For more, or for long names, use `RadioList`. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel,
}: SegmentedProps<T> & { readonly hideLabel?: boolean }) {
  const name = useId();
  return (
    <fieldset className="ui-segmented">
      <legend className={hideLabel ? 'ui-hidden' : undefined}>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span lang={o.lang}>
              {o.icon && <Icon name={o.icon} size={20} />}
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Opens another site in a new tab, and says so to screen readers through `newTab`. */
export function ExternalLink({
  href,
  children,
  newTab,
}: {
  readonly href: string;
  readonly children: ReactNode;
  readonly newTab: string;
}) {
  return (
    <a className="ui-link" href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" size={20} />
      <span className="ui-hidden"> ({newTab})</span>
    </a>
  );
}
