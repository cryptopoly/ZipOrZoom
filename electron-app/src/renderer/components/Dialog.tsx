import React, { useEffect, useId, useRef } from 'react';

interface DialogProps {
  title: React.ReactNode;
  /** Called on Esc, the close button and (unless disabled) an overlay click. */
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
  role?: 'dialog' | 'alertdialog';
  /** id of the element that describes the dialog. */
  describedBy?: string;
  /** Overlay click closes the dialog (default true). Turn off while work is running. */
  closeOnOverlay?: boolean;
  closeLabel?: string;
  children: React.ReactNode;
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const FIELDS = 'input:not([disabled]):not([type="hidden"]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])';

/** Open dialogs, innermost last: only the top one handles Esc and Tab. */
const openDialogs: HTMLElement[] = [];

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.offsetParent !== null || element === document.activeElement
  );
}

/**
 * Accessible modal: role=dialog, aria-modal, labelled by its title. Esc closes,
 * Tab stays inside, the first field gets focus and focus returns to the trigger on close.
 */
export const Dialog: React.FC<DialogProps> = ({
  title,
  onClose,
  className,
  style,
  role = 'dialog',
  describedBy,
  closeOnOverlay = true,
  closeLabel = 'Close',
  children,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openDialogs.push(dialog);

    // Respect autoFocus inside the dialog; otherwise focus the first field, then any control.
    if (!dialog.contains(document.activeElement)) {
      const body = dialog.querySelector<HTMLElement>('.dialog-body') ?? dialog;
      const target =
        body.querySelector<HTMLElement>(FIELDS) ??
        focusables(dialog).find((element) => !element.classList.contains('close-btn')) ??
        dialog;
      target.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables(dialog);
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const index = openDialogs.indexOf(dialog);
      if (index >= 0) openDialogs.splice(index, 1);
      if (trigger && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (closeOnOverlay && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`dialog${className ? ` ${className}` : ''}`}
        style={style}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        <div className="dialog-header">
          <h2 className="dialog-title" id={titleId}>{title}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label={closeLabel}>
            <span aria-hidden="true">{'✕'}</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
