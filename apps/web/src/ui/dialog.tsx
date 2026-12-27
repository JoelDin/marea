import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { useI18n } from '../i18n/index.ts';
import { openWithBack } from './back.ts';
import { Button, IconButton } from './buttons.tsx';
import { ToastHost } from './toast.tsx';

/**
 * Modal panel: from the bottom on phones, centred above. The browser keeps the focus inside and gives it back;
 * Escape and a press outside close it. Mount it to open it, unmount it to close it.
 */
export function Dialog({
  title,
  onClose,
  children,
  footer,
  size = 'fit',
  role,
}: {
  // prettier-ignore
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Stays visible under the content while it scrolls. */
  readonly footer?: ReactNode;
  /** `full` fills a phone screen, for the search and for forms with a keyboard. */
  readonly size?: 'fit' | 'full';
  readonly role?: 'alertdialog';
}) {
  const { t } = useI18n();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  useLayoutEffect(() => openWithBack(() => closeRef.current()), []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement;
    // Missing only in the test browser.
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
    return () => {
      if (typeof el.close === 'function') el.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      data-size={size}
      role={role}
      aria-labelledby={id}
      onCancel={(e) => {
        // A file picker inside the dialog also sends `cancel`, and it bubbles.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedOutside.current) onClose();
      }}
      onKeyDown={(e) => {
        // The sheet under the dialog must not see this Escape.
        if (e.key === 'Escape') e.stopPropagation();
      }}
    >
      <div className="ui-dialog-box">
        <header className="ui-dialog-head">
          <h2 id={id}>{title}</h2>
          <IconButton icon="close" look="bare" label={t('ui.close')} onClick={onClose} />
        </header>
        <div className="ui-dialog-body">{children}</div>
        <ToastHost />
        {footer && <footer className="ui-dialog-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

/** Question before something that cannot be undone. When it can be, use a toast with "Deshacer" instead. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy,
  tone = 'danger',
}: {
  // prettier-ignore
  readonly title: string;
  readonly children?: ReactNode;
  readonly confirmLabel: string;
  /** Default: "Cancelar". */
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly busy?: boolean;
  /** `primary` when nothing is lost: a large download, for example. */
  readonly tone?: 'danger' | 'primary';
}) {
  const { t } = useI18n();
  return (
    <Dialog
      role="alertdialog"
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>{cancelLabel ?? t('ui.cancel')}</Button>
          <Button tone={tone} final onClick={onConfirm} busy={busy ?? false}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
