import { type InputHTMLAttributes, type ReactNode, type Ref, useId } from 'react';
import { type IconName } from '../contracts.ts';
import { Icon } from './icons.tsx';

/** On/off setting that applies at once. The whole row is the target. */
export function Switch({
  label,
  detail,
  checked,
  onChange,
  disabled,
}: {
  // prettier-ignore
  readonly label: string;
  readonly detail?: ReactNode;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className="ui-row ui-switch" data-disabled={disabled || undefined}>
      <span className="ui-row-text">
        <span className="ui-row-title">{label}</span>
        {detail !== undefined && (
          <span className="ui-row-detail" id={id}>
            {detail}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={detail === undefined ? undefined : id}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export interface RadioOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly detail?: ReactNode;
  readonly icon?: IconName;
  /** Drawn at the left instead of an icon: a layer sample, a species drawing. */
  readonly sample?: ReactNode;
  readonly disabled?: boolean;
}
/** One of many, in rows of 48 px or more. */
export function RadioList<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel,
}: {
  // prettier-ignore
  readonly label: string;
  readonly value: T | null;
  readonly options: readonly RadioOption<T>[];
  readonly onChange: (value: T) => void;
  readonly hideLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="ui-radios">
      <legend className={hideLabel ? 'ui-hidden' : undefined}>{label}</legend>
      {options.map((o) => (
        <label className="ui-row" key={o.value} data-disabled={o.disabled || undefined}>
          {o.sample ?? (o.icon && <Icon name={o.icon} />)}
          <span className="ui-row-text">
            <span className="ui-row-title">{o.label}</span>
            {o.detail !== undefined && <span className="ui-row-detail">{o.detail}</span>}
          </span>
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            disabled={o.disabled}
            onChange={() => onChange(o.value)}
          />
        </label>
      ))}
    </fieldset>
  );
}

type Native = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'id' | 'className' | 'aria-describedby' | 'aria-invalid'
>;
/** Text field with its label above, help below, and the error in the place of the help. */
export function Field({
  label,
  help,
  error,
  unit,
  ref,
  ...input
}: Native & {
  // prettier-ignore
  readonly label: string;
  readonly help?: string;
  readonly error?: string | null;
  /** Written after the value: "cm". */
  readonly unit?: string;
  readonly ref?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const note = error ?? help;
  return (
    <div className="ui-field" data-error={error ? true : undefined}>
      <label htmlFor={id}>{label}</label>
      <span className="ui-field-box">
        <input
          {...input}
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
        />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
      {note && (
        <p id={`${id}-note`}>
          {error && <Icon name="warning" size={20} />}
          {note}
        </p>
      )}
    </div>
  );
}
