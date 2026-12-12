import { __ } from "@wordpress/i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Open dialogs, oldest first: Escape only closes the last one. */
const stack: object[] = [];

export function Dialog({ title, onClose, children, footer, width }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // Once per dialog: a new `onClose` must not move the focus or the dialog's place in the stack.
  useEffect(() => {
    const self = {};
    stack.push(self);
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>("input,button,select,textarea"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || stack.at(-1) !== self) return;
      e.stopImmediatePropagation(); // the dialog below must not see the same key press
      close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(self), 1);
      prev?.focus?.();
    };
  }, []);
  return (
    <div className="st-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="st-dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={width ? { width: `min(${width}px, calc(100vw - 40px))` } : undefined}>
        <div className="st-dialog__head">
          <h2 className="st-dialog__title">{title}</h2>
          <button className="st-btn st-btn--ghost st-icon-btn" onClick={onClose} aria-label={__("Close", "vastcr")}>
            <X />
          </button>
        </div>
        <div className="st-dialog__body">{children}</div>
        {footer && <div className="st-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
