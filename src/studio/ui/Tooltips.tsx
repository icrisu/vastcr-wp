import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Where Studio tooltips apply: the app root and the floating text toolbar (portalled to body). */
const SCOPE = "#vastcr-app, .st-rtb";
const DELAY = 450;
const GAP = 8;

type Tip = { text: string; x: number; y: number; above: boolean };

/**
 * Styled tooltips for every `title` in the Studio. Native title tooltips can't be styled,
 * so on hover the title moves to data-st-tip (no native bubble), our bubble shows, and on
 * leave the title is put back so React and assistive tech still see it.
 */
export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active: HTMLElement | null = null;
    let timer = 0;

    const restore = () => {
      window.clearTimeout(timer);
      if (active) {
        const text = active.getAttribute("data-st-tip");
        if (text !== null && !active.hasAttribute("title")) active.setAttribute("title", text);
        active.removeAttribute("data-st-tip");
      }
      active = null;
      setTip(null);
    };

    const onOver = (e: PointerEvent) => {
      const target = e.target as Element | null;
      const el = target?.closest?.<HTMLElement>("[title], [data-st-tip]") ?? null;
      if (el === active) return;
      restore();
      if (!el || !el.closest(SCOPE)) return;
      const text = el.getAttribute("title") ?? el.getAttribute("data-st-tip") ?? "";
      if (!text.trim()) return;
      el.setAttribute("data-st-tip", text);
      el.removeAttribute("title");
      active = el;
      timer = window.setTimeout(() => {
        if (active !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const above = r.bottom + GAP + 40 > window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: above ? r.top - GAP : r.bottom + GAP, above });
      }, DELAY);
    };

    const onOut = (e: PointerEvent) => {
      if (active && !active.contains(e.relatedTarget as Node | null)) restore();
    };

    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("pointerout", onOut, true);
    document.addEventListener("pointerdown", restore, true);
    document.addEventListener("keydown", restore, true);
    window.addEventListener("scroll", restore, true);
    window.addEventListener("blur", restore);
    return () => {
      restore();
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("pointerout", onOut, true);
      document.removeEventListener("pointerdown", restore, true);
      document.removeEventListener("keydown", restore, true);
      window.removeEventListener("scroll", restore, true);
      window.removeEventListener("blur", restore);
    };
  }, []);

  // Keep the bubble inside the viewport horizontally.
  useEffect(() => {
    const b = bubble.current;
    if (!tip || !b) return;
    const w = b.offsetWidth;
    const left = Math.min(Math.max(8, tip.x - w / 2), window.innerWidth - w - 8);
    b.style.left = `${left}px`;
    b.style.visibility = "visible";
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div
      ref={bubble}
      className="st-tooltip"
      role="tooltip"
      data-above={tip.above || undefined}
      style={{ top: tip.y, left: tip.x, visibility: "hidden" }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}
