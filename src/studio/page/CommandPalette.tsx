import { __, sprintf } from "@wordpress/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { walkDocNodes } from "@vastcr/engine/core";
import { SECTION_PRESETS } from "@vastcr/engine/build";
import { useEditor } from "../store";
import { BLOCKS, GROUP_LABELS, nodeLabel } from "./blocks";
import { addSection, dropPayload } from "./actions";

export type Command = { id: string; group: string; label: string; hint?: string; run: () => void };

/** ⌘K: insert blocks and sections, jump to anything on the page, run page actions. */
export function CommandPalette({ onClose, actions }: { onClose: () => void; actions: Command[] }) {
  const doc = useEditor((s) => s.doc)!;
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const all = useMemo<Command[]>(() => {
    const s = useEditor.getState();
    return [
      ...actions,
      ...BLOCKS.map((b) => ({ id: `b:${b.key}`, group: __("Insert block", "vastcr"), label: b.name, hint: GROUP_LABELS[b.group], run: () => void dropPayload({ kind: "block", key: b.key }, null) })),
      ...SECTION_PRESETS.map((p) => ({ id: `s:${p.id}`, group: __("Insert section", "vastcr"), label: p.name, run: () => void addSection(p.id) })),
      ...doc.scenes.map((sc) => ({ id: `go:${sc.id}`, group: __("Go to", "vastcr"), label: sprintf(__("Section · %s", "vastcr"), sc.name), run: () => s.select([sc.id]) })),
      ...[...walkDocNodes(doc)].map((h) => ({ id: `go:${h.node.id}`, group: __("Go to", "vastcr"), label: nodeLabel(h.node), hint: h.scene.name, run: () => s.select([h.node.id]) })),
      ...doc.artboards.map((a) => ({ id: `ab:${a.id}`, group: __("Preview size", "vastcr"), label: a.name, hint: `${a.width}px`, run: () => s.setArtboard(a.id) })),
    ];
  }, [doc, actions]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return all.filter((c) => !c.id.startsWith("go:") || c.id.startsWith("go:s")).slice(0, 60);
    const words = t.split(/\s+/);
    return all.filter((c) => words.every((w) => `${c.group} ${c.label} ${c.hint ?? ""}`.toLowerCase().includes(w))).slice(0, 60);
  }, [q, all]);
  useEffect(() => setI(0), [q]);
  const exec = (c?: Command) => {
    if (!c) return;
    onClose();
    c.run();
  };
  let lastGroup = "";
  return (
    <div className="st-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="st-cmdk" role="dialog" aria-label={__("Command palette", "vastcr")}>
        <label className="st-cmdk__input">
          <Search size={16} />
          <input
            ref={input}
            value={q}
            placeholder={__("Insert, jump to, or do anything…", "vastcr")}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") (e.preventDefault(), setI((x) => Math.min(list.length - 1, x + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setI((x) => Math.max(0, x - 1)));
              if (e.key === "Enter") exec(list[i]);
            }}
          />
          <span className="st-kbd">{__("esc", "vastcr")}</span>
        </label>
        <div className="st-cmdk__list" role="listbox">
          {list.map((c, k) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <div key={c.id}>
                {head && <div className="st-cmdk__group">{head}</div>}
                <button role="option" aria-selected={k === i} className="st-cmdk__item" onMouseEnter={() => setI(k)} onClick={() => exec(c)}>
                  <span>{c.label}</span>
                  {c.hint && <small>{c.hint}</small>}
                </button>
              </div>
            );
          })}
          {!list.length && <p className="st-hint" style={{ padding: 16 }}>{sprintf(__("Nothing matches “%s”.", "vastcr"), q)}</p>}
        </div>
      </div>
    </div>
  );
}
