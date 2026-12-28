/** Shared controls. Rules in DESIGN.md, sections 6 to 9; every state is drawn in the gallery, `/galeria` in development. */
export { Icon, type IconProps, ICON_NAMES } from './icons.tsx';
export { Button, Chip, ExternalLink, IconButton, Segmented } from './buttons.tsx';
export { Field, RadioList, type RadioOption, Switch } from './form.tsx';
export { List, ListRow, Section } from './lists.tsx';
export { Sheet, SheetHead, type SheetSlots, SheetSlotsContext } from './sheet.tsx';
export { ConfirmDialog, Dialog } from './dialog.tsx';
export { Announcer, type Toast, ToastHost, announce, hideToast, showToast } from './toast.tsx';
export { Boundary } from './boundary.tsx';
export {
  Age,
  Confidence,
  EmptyNote,
  ErrorNote,
  LoadableView,
  Loading,
  Notice,
  SafetyLine,
  ScoreBadge,
  Skeleton,
  shownScore,
} from './status.tsx';
export { Plate, PlateAnswer, PlateDanger } from './plate.tsx';
export { type Layout, hasSidePanel, useLayout } from './layout.ts';
export { usingKeyboard } from './modality.ts';
export { useScreenFocus } from './giveBack.ts';
