import { type CSSProperties, type ReactNode } from 'react';
import { type IconName } from '../contracts.ts';

const p = (d: string) => <path d={d} />;
/** Solid part inside a line drawing. */
const solid = (d: string) => <path d={d} fill="currentColor" stroke="none" />;
const OCTAGON = 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z';
const FISH = 'M3 12c3-4.7 6.5-6 9.5-6 3 0 5 2.5 6 6-1 3.5-3 6-6 6-3 0-6.5-1.3-9.5-6z';
const WAVES = 'M3 9.5c3 0 3-2.5 6-2.5s3 2.5 6 2.5 3-2.5 6-2.5';

/**
 * Own drawings on a 24 px grid: 2 px stroke, square caps, mitred joins, 2 px clear margin. `arrow` points to
 * the north and is turned with `turn`.
 */
const DRAWINGS: Readonly<Record<IconName, ReactNode>> = {
  arrow: solid('M12 2.5l6.5 18.5L12 17l-6.5 4z'),
  back: p('M20 12H5M11 5.5L4.5 12l6.5 6.5'),
  bell: p('M4 17.5h16M6.5 17v-6.5a5.5 5.5 0 0 1 11 0V17M12 3.5V5M10 21h4'),
  boat: p('M3 14.5h18L18.5 20h-13zM12 14V3.5L18.5 11H12M8.5 11V7'),
  calendar: p('M4 5.5h16V20H4zM4 10h16M8.5 3v4M15.5 3v4'),
  camera: (
    <>
      {p('M3 7.5h4.5l1.8-3h5.4l1.8 3H21V19.5H3z')}
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  check: p('M4.5 12.5l5 5L19.5 7'),
  chevronDown: p('M5 9l7 7 7-7'),
  chevronLeft: p('M15 5l-7 7 7 7'),
  chevronRight: p('M9 5l7 7-7 7'),
  chevronUp: p('M5 15l7-7 7 7'),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      {p('M12 7v5.5l3.5 2')}
    </>
  ),
  close: p('M5.5 5.5l13 13M18.5 5.5l-13 13'),
  compare: p('M12 3v18M3 7.5h5.5V17H3zM15.5 7.5H21V17h-5.5z'),
  current: p('M3 7.5h12M11.5 4L15 7.5 11.5 11M9 16.5h12M17.5 13l3.5 3.5-3.5 3.5'),
  danger: (
    <>
      <path d={OCTAGON} fill="currentColor" />
      <path d="M12 7v6M12 16.5v.500" className="ui-icon-cut" />
    </>
  ),
  depth: p('M3 5c3 0 3-2 6-2s3 2 6 2 3-2 6-2M12 8v12M8 16l4 4.5 4-4.5'),
  download: p('M12 3.5V15M7 10.5l5 5 5-5M4 20.5h16'),
  edit: p('M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5'),
  export: p('M12 15V4M7.5 8L12 3.5 16.5 8M8 11H4.5v9.5h15V11H16'),
  external: p('M13.5 4H20v6.5M19.5 4.5L11 13M9.5 5H4v15h15v-5.5'),
  favourite: p('M12 3.5l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17.2l-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z'),
  favouriteOn: (
    <path
      d="M12 3.5l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17.2l-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z"
      fill="currentColor"
    />
  ),
  fish: (
    <>
      {p(FISH)}
      {p('M18.5 12L21.5 8v8z')}
      {solid('M7.5 10h2v2h-2z')}
    </>
  ),
  import: p('M12 3.5V14M7.5 10l4.5 4.5L16.5 10M8 8H4.5v12.5h15V8H16'),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      {p('M12 11.5V17M12 7.5V8')}
    </>
  ),
  layers: p('M12 3.5l9 4.5-9 4.5L3 8zM3.5 12.5L12 17l8.5-4.5M3.5 16.8L12 21l8.5-4.2'),
  light: p('M3 17h18M6.5 13a5.5 5.5 0 0 1 11 0M12 3.5V5M4 7.5l1.2 1.2M20 7.5l-1.2 1.2M7 21h10'),
  list: p('M9 6h12M9 12h12M9 18h12M4 6h.500M4 12h.500M4 18h.500'),
  locate: (
    <>
      <circle cx="12" cy="12" r="6" />
      {p('M12 2.5V8M12 16v5.5M2.5 12H8M16 12h5.5')}
    </>
  ),
  log: p('M5 3.5h14v17H5zM9 3.5v17M12.5 8.5H16M12.5 12.5H16'),
  map: p('M3.5 6l5.5-2.5 6 2.5 5.5-2.5V18L15 20.5 9 18l-5.5 2.5zM9 4v13.5M15 6.5V20'),
  minus: p('M5 12h14'),
  moon: p('M19.5 14.5A8.2 8.2 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10z'),
  more: solid('M4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4z'),
  offline: (
    <>
      {p(
        'M3.5 3.5l17 17M6 13.7a9 9 0 0 1 3.3-2.2M2.8 9.8a14 14 0 0 1 3.9-2.5M11 6a14 14 0 0 1 10.2 3.8M15.2 11.7A9 9 0 0 1 18 13.7',
      )}
      {solid('M10.5 16.5h3v3h-3z')}
    </>
  ),
  pause: p('M8 5v14M16 5v14'),
  play: <path d="M7 4.5L19.5 12 7 19.5z" fill="currentColor" />,
  plus: p('M12 5v14M5 12h14'),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      {p('M15.5 15.5L20.5 20.5')}
    </>
  ),
  seabed: p('M3 7c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 20l4.5-6 3.5 3.5 4-6.5 6 9z'),
  settings: (
    <>
      {p('M4 7h8M19 7h1M4 17h1M12 17h8')}
      <circle cx="15.5" cy="7" r="2.8" />
      <circle cx="8.5" cy="17" r="2.8" />
    </>
  ),
  share: p('M9.5 10.7l5.3-3M9.5 13.3l5.3 3M4 9.5h5v5H4zM15 4h5v5h-5zM15 15h5v5h-5z'),
  shelter: p('M3.5 19.5C3.5 9.5 7 4.5 12 4.5s8.5 5 8.5 15M8 19.5c0-1.5 2-1.5 2-3s2-1.5 4 0 2 1.5 2 3'),
  shore: p('M3 7.5c2.5 0 2.5-2 5-2s2.5 2 5 2M3 12.5c2.5 0 2.5-2 5-2M9.5 20.5L13 12l8-3.5v12z'),
  cloud: p('M7 18.5a4.2 4.2 0 0 1-.4-8.4 5.6 5.6 0 0 1 10.7 1.3 3.6 3.6 0 0 1-.3 7.1z'),
  // A barometer: its dial and its hand.
  pressure: (
    <>
      <circle cx="12" cy="12" r="9" />
      {p('M6.5 14a6 6 0 0 1 11 0M12 15l3-5')}
      {solid('M10.5 13.5h3v3h-3z')}
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      {p(
        'M12 2.5v2.7M12 18.8v2.7M2.5 12h2.7M18.8 12h2.7M5.3 5.3l1.9 1.9M16.8 16.8l1.9 1.9M5.3 18.7l1.9-1.9M16.8 7.2l1.9-1.9',
      )}
    </>
  ),
  temperature: (
    <>
      {p('M9 13.5V5.5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0zM12 8v8')}
      {solid('M10 15.5h4v4h-4z')}
    </>
  ),
  themeNight: (
    <>
      {p('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z')}
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </>
  ),
  tide: p(
    'M3 15.5c3 0 3-2.5 6-2.5s3 2.5 6 2.5 3-2.5 6-2.5M3 20.5c3 0 3-2.5 6-2.5s3 2.5 6 2.5 3-2.5 6-2.5M8 6l4-3 4 3M12 3.5V9',
  ),
  tideFalling: solid('M4 7h16l-8 12z'),
  tideRising: solid('M4 17h16L12 5z'),
  trash: p('M4 6.5h16M9 6V3.5h6V6M6 7l1 13.5h10L18 7M10 11v5.5M14 11v5.5'),
  unknown: (
    <>
      <path d="M3.5 3.5h17v17h-17z" strokeDasharray="3.4 3.4" strokeDashoffset="1.7" />
      {p('M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5v.300')}
    </>
  ),
  warning: p('M12 2.5l9.5 9.5-9.5 9.5L2.5 12zM12 7.5v5.5M12 16v.500'),
  wave: (
    <>
      {p(WAVES)}
      <path d={WAVES} transform="translate(0 7)" />
    </>
  ),
  wind: p('M3 9h11.5a3 3 0 1 0-3-3M3 13.5h15a3 3 0 1 1-3 3M3 18h7'),
  zone: p('M4 4h16v16H4zM4 12l8-8M4 20L20 4M12 20l8-8'),
};

export interface IconProps {
  readonly name: IconName;
  /** 24 alone, 20 inside a line of text, 44 in the danger plate. */
  readonly size?: 14 | 20 | 24 | 32 | 44;
  /** Degrees clockwise, for `arrow`: where things GO, never where they come from. */
  readonly turn?: number;
}
/** Always decorative: the words beside it, or the label of its button, say the same. */
export function Icon({ name, size = 24, turn }: IconProps) {
  const style: CSSProperties | undefined = turn === undefined ? undefined : { rotate: `${turn}deg` };
  return (
    <svg
      className="ui-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      style={style}
    >
      {DRAWINGS[name]}
    </svg>
  );
}
export const ICON_NAMES = Object.keys(DRAWINGS) as readonly IconName[];
