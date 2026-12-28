import {
  type PointerEvent,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { type SheetPosition, type SheetProps } from '../contracts.ts';
import { useI18n } from '../i18n/index.ts';
import { IconButton } from './buttons.tsx';
import { hasSidePanel, useLayout } from './layout.ts';
import { giveBack } from './giveBack.ts';
import { usingKeyboard } from './modality.ts';

const ORDER: readonly SheetPosition[] = ['low', 'half', 'full'];
const step = (from: SheetPosition, by: 1 | -1): SheetPosition => ORDER[ORDER.indexOf(from) + by] ?? from;

/** Faster than this, in px per ms, a release goes to the next position instead of the nearest. */
const FLICK = 0.5;
const MAP_LEFT_PX = 160;
/** Set while a sheet closes by its button or Escape: the focus then goes back to what opened it. */
let closing = false;
/** Where a drag ends: the nearest height, or the next one in the direction of a fast release. */
export function settle(
  height: number,
  velocityUp: number,
  heights: Readonly<Record<SheetPosition, number>>,
): SheetPosition {
  if (velocityUp > FLICK) return ORDER.find((p) => heights[p] > height) ?? 'full';
  if (velocityUp < -FLICK) return ORDER.findLast((p) => heights[p] < height) ?? 'low';
  return ORDER.reduce((best, p) =>
    Math.abs(heights[p] - height) < Math.abs(heights[best] - height) ? p : best,
  );
}

/** Places of the header that the content may fill, through `SheetHead`. */
export interface SheetSlots {
  readonly lead: Element | null;
  readonly title: Element | null;
  readonly detail: Element | null;
  readonly actions: Element | null;
}
export const SheetSlotsContext = createContext<SheetSlots | null>(null);

/**
 * Fills the header of the sheet from inside it: the figure at the left, another title, one line of state and
 * buttons. The header is all that shows in the low position, so the figure and the line belong here.
 */
export function SheetHead({
  lead,
  title,
  detail,
  actions,
}: {
  readonly lead?: ReactNode;
  readonly title?: ReactNode;
  readonly detail?: ReactNode;
  readonly actions?: ReactNode;
}) {
  // prettier-ignore
  const slots = useContext(SheetSlotsContext);
  if (!slots) return null;
  return (
    <>
      {lead !== undefined && slots.lead && createPortal(lead, slots.lead)}
      {title !== undefined && slots.title && createPortal(title, slots.title)}
      {detail !== undefined && slots.detail && createPortal(detail, slots.detail)}
      {actions !== undefined && slots.actions && createPortal(actions, slots.actions)}
    </>
  );
}

interface Drag {
  readonly pointer: number;
  readonly startY: number;
  readonly startHeight: number;
  height: number;
  moved: boolean;
  /** Last moves, to know the speed at the end. */
  lastY: number;
  lastT: number;
  velocityUp: number;
}

/**
 * Detail over the map. It fills its parent, which must be positioned and hide what overflows. Not a modal: the map
 * and the dock stay in use. On wide screens and on a phone lying on its side it is a fixed panel.
 */
export function Sheet({ title, children, onClose, position, onPosition, onHeight }: SheetProps) {
  const { t } = useI18n();
  const panel = hasSidePanel(useLayout());
  const id = useId();
  const sheet = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const drag = useRef<Drag | null>(null);
  const buttons = useRef<HTMLSpanElement>(null);
  /** The change of position came from one of its buttons, or from Escape while one had the focus. */
  const byButton = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [box, setBox] = useState({ stage: 0, head: 0 });
  const [lead, setLead] = useState<Element | null>(null);
  const [titleSlot, setTitle] = useState<Element | null>(null);
  const [detail, setDetail] = useState<Element | null>(null);
  const [actions, setActions] = useState<Element | null>(null);
  const slots = useMemo(
    () => ({ lead, title: titleSlot, detail, actions }),
    [lead, titleSlot, detail, actions],
  );

  // From the keyboard, the focus goes to the title of what opened, and back when it closes.
  useLayoutEffect(() => {
    if (!usingKeyboard()) return;
    const returned = closing && document.activeElement !== document.body;
    closing = false;
    const before = document.activeElement;
    // The sheet that takes the place of a closed one leaves the focus where that one put it.
    if (!returned) heading.current?.focus();
    return () => {
      if (!closing) return;
      if (before instanceof HTMLElement && before.isConnected) before.focus();
      giveBack(before, '.ui-sheet-title h2');
    };
  }, []);

  useLayoutEffect(() => {
    const el = sheet.current;
    const top = head.current;
    if (!el || !top || typeof ResizeObserver === 'undefined') return;
    const measure = () => setBox({ stage: el.offsetHeight, head: top.offsetHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(top);
    return () => observer.disconnect();
  }, [panel]);

  const heights = (): Record<SheetPosition, number> => {
    // Half way it leaves a strip of map with its controls, except where not even two lines of text would fit.
    const wanted = Math.min(Math.round(window.innerHeight * 0.41), box.stage - MAP_LEFT_PX);
    const half = Math.min(box.stage, Math.max(box.head + 96, wanted));
    return { low: box.head, half, full: box.stage };
  };
  const covered = panel || box.stage === 0 ? 0 : heights()[position];
  useEffect(() => onHeight?.(covered), [covered, onHeight]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (panel || e.button !== 0 || (e.target as Element).closest('button, a, input')) return;
    const height = heights()[position];
    drag.current = {
      pointer: e.pointerId, startY: e.clientY, startHeight: height, height, moved: false, lastY: e.clientY,
      lastT: e.timeStamp, velocityUp: 0,
    }; // prettier-ignore
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    if (!d.moved) {
      if (Math.abs(e.clientY - d.startY) < 5) return;
      d.moved = true;
      setDragging(true);
    }
    const { low, full } = heights();
    d.height = Math.min(full, Math.max(low, d.startHeight + d.startY - e.clientY));
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) d.velocityUp = (d.lastY - e.clientY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    // Straight to the element: a React render for every move would arrive a frame late.
    sheet.current?.style.setProperty('--sheet-drag', `${d.height}px`);
    onHeight?.(d.height);
  };
  const onPointerEnd = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (e.type === 'pointercancel') {
      onHeight?.(covered);
      return;
    }
    if (!d.moved) {
      if (position !== 'full') onPosition(step(position, 1));
      return;
    }
    // A finger that stopped before lifting is not a flick.
    const speed = e.timeStamp - d.lastT > 80 ? 0 : d.velocityUp;
    const next = settle(d.height, speed, heights());
    if (next === position) onHeight?.(covered);
    else onPosition(next);
  };
  const leave = () => {
    closing = usingKeyboard();
    onClose?.();
  };
  const close = onClose && <IconButton icon="close" look="bare" label={t('ui.close')} onClick={leave} />;
  const move = (by: 1 | -1) => {
    byButton.current = buttons.current?.contains(document.activeElement) ?? false;
    onPosition(step(position, by));
  };
  // The button that was pressed may not exist in the new position. Its neighbour keeps the focus, or the
  // keyboard would be left outside the sheet.
  useLayoutEffect(() => {
    if (!byButton.current) return;
    byButton.current = false;
    if (!buttons.current?.contains(document.activeElement)) buttons.current?.querySelector('button')?.focus();
  }, [position]);

  return (
    <section
      ref={sheet}
      className="ui-sheet"
      data-panel={panel || undefined}
      data-position={panel ? undefined : position}
      data-dragging={dragging || undefined}
      aria-labelledby={id}
      style={
        box.head
          ? { '--sheet-head': `${box.head}px`, ...(panel ? {} : { '--sheet-half': `${heights().half}px` }) }
          : undefined
      }
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        if (!panel && position !== 'low') move(-1);
        else if (onClose) leave();
        else return;
        e.preventDefault();
      }}
    >
      <header
        ref={head}
        className="ui-sheet-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {!panel && <span className="ui-sheet-grip" aria-hidden="true" />}
        <span className="ui-sheet-lead" ref={setLead} />
        <div className="ui-sheet-title">
          <h2 id={id} ref={heading} tabIndex={-1}>
            <span ref={setTitle} />
            <span>{title}</span>
          </h2>
          <div className="ui-sheet-detail" ref={setDetail} />
        </div>
        <div className="ui-sheet-buttons">
          <span className="ui-sheet-actions" ref={setActions} />
          <span className="ui-sheet-actions" ref={buttons}>
            {!panel && position !== 'full' && (
              <IconButton icon="chevronUp" look="bare" label={t('ui.sheet.expand')} onClick={() => move(1)} />
            )}
            {!panel && (position === 'full' || (position === 'half' && !onClose)) && (
              <IconButton
                icon="chevronDown"
                look="bare"
                label={t('ui.sheet.collapse')}
                onClick={() => move(-1)}
              />
            )}
          </span>
          {close}
        </div>
      </header>
      <div
        className="ui-sheet-body"
        // The arrow keys scroll it, also when nothing inside takes the focus.
        tabIndex={panel || position !== 'low' ? 0 : -1}
        inert={!panel && position === 'low' && !dragging}
      >
        <SheetSlotsContext value={slots}>{children}</SheetSlotsContext>
      </div>
    </section>
  );
}
