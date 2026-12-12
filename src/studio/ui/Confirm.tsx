import { __ } from "@wordpress/i18n";
import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { Dialog } from "./Dialog";

export type ConfirmOptions = { title: string; text: string; confirmLabel: string; cancelLabel?: string; danger?: boolean };

type Pending = ConfirmOptions & { id: number; resolve: (ok: boolean) => void };
const useConfirm = create<{ pending: Pending | null }>(() => ({ pending: null }));
let nextId = 0;

function answer(ok: boolean) {
  const { pending } = useConfirm.getState();
  useConfirm.setState({ pending: null });
  pending?.resolve(ok);
}

/** Studio's replacement for `window.confirm`: resolves to true only when the action is confirmed. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  answer(false); // one question at a time
  return new Promise((resolve) => useConfirm.setState({ pending: { ...options, id: ++nextId, resolve } }));
}

/** Renders the open question. Mounted once in App, after the screens, so it sits above their dialogs. */
export function ConfirmHost() {
  const pending = useConfirm((s) => s.pending);
  const cancel = useCallback(() => answer(false), []);
  useEffect(() => {
    // Leaving the screen the question was about.
    window.addEventListener("hashchange", cancel);
    return () => window.removeEventListener("hashchange", cancel);
  }, [cancel]);
  if (!pending) return null;
  const { id, title, text, confirmLabel, cancelLabel = __("Cancel", "vastcr"), danger } = pending;
  return (
    <Dialog
      key={id}
      title={title}
      onClose={cancel}
      width={440}
      footer={
        <>
          <button className="st-btn" data-autofocus={danger || undefined} onClick={cancel}>
            {cancelLabel}
          </button>
          <button className={`st-btn ${danger ? "st-btn--danger-solid" : "st-btn--primary"}`} data-autofocus={!danger || undefined} onClick={() => answer(true)}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, lineHeight: 1.6 }}>{text}</p>
    </Dialog>
  );
}
