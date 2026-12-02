import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Dialog({ title, onClose, children, footer, width }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,button,select,textarea")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="st-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="st-dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={width ? { width: `min(${width}px, calc(100vw - 40px))` } : undefined}>
        <div className="st-dialog__head">
          <h2 className="st-dialog__title">{title}</h2>
          <button className="st-btn st-btn--ghost st-icon-btn" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="st-dialog__body">{children}</div>
        {footer && <div className="st-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
