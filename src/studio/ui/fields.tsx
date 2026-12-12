import { __, sprintf } from "@wordpress/i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Numeric input with drag-to-scrub on its label and keyboard arrows (Shift = ×10). */
export function NumField({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
  suffix,
  precision = 0,
  title,
}: {
  label: string;
  value: number;
  onChange: (v: number, committing: boolean) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  precision?: number;
  title?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(precision))) : "");
  const commit = (raw: string) => {
    const v = Number(raw);
    if (Number.isFinite(v)) onChange(clamp(v), true);
    setDraft(null);
  };
  const scrub = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const start = value;
    const move = (ev: PointerEvent) => onChange(clamp(Number((start + Math.round((ev.clientX - startX) / 2) * step * (ev.shiftKey ? 10 : 1)).toFixed(precision))), false);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <label className="st-num" title={title ?? label}>
      <span onPointerDown={scrub} style={{ pointerEvents: "auto" }} aria-hidden>
        {label}
      </span>
      <input
        className="st-input"
        inputMode="decimal"
        aria-label={title ?? label}
        value={draft ?? fmt(value) + (suffix && draft === null ? "" : "")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            onChange(clamp(Number((value + d).toFixed(precision))), true);
          }
        }}
      />
    </label>
  );
}

export function ColorField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value);
    }
  }, [value]);
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : /^#[0-9a-f]{3}$/i.test(value) ? "#" + value.slice(1).split("").map((c) => c + c).join("") : "#000000";
  return (
    <div className="st-inline">
      <span className="st-swatch" style={{ background: value }}>
        <input type="color" aria-label={label} value={hex} onChange={(e) => onChange(e.target.value)} />
      </span>
      <input
        className="st-input"
        aria-label={sprintf(__("%s (hex code)", "vastcr"), label)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text) ? onChange(text) : setText(value))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="st-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} title={o.title} aria-label={typeof o.label === "string" ? undefined : o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="st-field">
      <span className="st-label">{label}</span>
      {children}
    </div>
  );
}
