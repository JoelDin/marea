import { type ReactNode } from 'react';
import { type IconName } from '../contracts.ts';
import { Icon } from './icons.tsx';

/** Rows divided by 1 px rules. Children are `ListRow`, or any `li`. */
export function List({ children, label }: { readonly children: ReactNode; readonly label?: string }) {
  return (
    // The role survives `list-style: none`, which makes some screen readers forget it.
    <ul className="ui-list" role="list" aria-label={label}>
      {children}
    </ul>
  );
}

/**
 * One row of 48 px or more: leading mark, title and detail, figure at the right. With `onClick` or `href` the row
 * is the target; put other buttons in `actions`, beside it, never inside.
 */
export function ListRow({
  title,
  detail,
  icon,
  lead,
  figure,
  actions,
  onClick,
  href,
  current,
}: {
  // prettier-ignore
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  readonly icon?: IconName;
  /** Instead of `icon`: a rank, a photo, a swatch. */
  readonly lead?: ReactNode;
  readonly figure?: ReactNode;
  readonly actions?: ReactNode;
  readonly onClick?: () => void;
  readonly href?: string;
  readonly current?: boolean;
}) {
  const body = (
    <>
      {lead ?? (icon && <Icon name={icon} />)}
      <span className="ui-row-text">
        <span className="ui-row-title">{title}</span>
        {detail !== undefined && <span className="ui-row-detail">{detail}</span>}
      </span>
      {figure !== undefined && <span className="ui-row-figure">{figure}</span>}
      {onClick && figure === undefined && <Icon name="chevronRight" size={20} />}
      {href !== undefined && <Icon name="external" size={20} />}
    </>
  );
  return (
    <li className="ui-list-item">
      {onClick ? (
        <button type="button" className="ui-row" aria-current={current || undefined} onClick={onClick}>
          {body}
        </button>
      ) : href !== undefined ? (
        <a className="ui-row" href={href} target="_blank" rel="noreferrer">
          {body}
        </a>
      ) : (
        <div className="ui-row">{body}</div>
      )}
      {actions}
    </li>
  );
}

/** A part of a panel: heading of 18 px over a 2 px rule. */
export function Section({
  title,
  children,
  level = 3,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly level?: 2 | 3;
}) {
  const H = `h${level}` as const;
  return (
    <section className="ui-section">
      <H>{title}</H>
      {children}
    </section>
  );
}
