import { __, sprintf } from "@wordpress/i18n";
import { memo, useMemo, useState } from "react";
import type { VDocument } from "@vastcr/engine/core";
import { SECTION_PRESETS, type SectionPreset } from "@vastcr/engine/build";
import { flowCss, renderFlowSection } from "@vastcr/engine/render";
import { useEditor } from "../store";
import { DRAG_MIME, setDrag } from "./blocks";

const CATEGORY_NAMES: Record<SectionPreset["category"], string> = {
  hero: __("Hero", "vastcr"),
  features: __("Features", "vastcr"),
  "social-proof": __("Social proof", "vastcr"),
  pricing: __("Pricing", "vastcr"),
  faq: __("FAQ", "vastcr"),
  cta: __("Call to action", "vastcr"),
  footer: __("Footer", "vastcr"),
  product: __("Product", "vastcr"),
  motion: __("Motion", "vastcr"),
};

/**
 * Section library: every preset previewed live in the page's own tokens (brand colours,
 * fonts, radius), so what you pick is what you get. Click or drag onto the page.
 */
export function SectionLibrary({ onPick, compact }: { onPick: (presetId: string) => void; compact?: boolean }) {
  const tokens = useEditor((s) => s.doc?.tokens);
  const artboards = useEditor((s) => s.doc?.artboards);
  const [cat, setCat] = useState<SectionPreset["category"] | "all">("all");
  const cats = [...new Set(SECTION_PRESETS.map((p) => p.category))];
  const list = SECTION_PRESETS.filter((p) => cat === "all" || p.category === cat);
  return (
    <div className={`st-lib${compact ? " st-lib--compact" : ""}`}>
      {!compact && (
        <div className="st-lib__cats" role="tablist">
          <button role="tab" aria-selected={cat === "all"} onClick={() => setCat("all")}>
            {__("All", "vastcr")}
          </button>
          {cats.map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}>
              {CATEGORY_NAMES[c]}
            </button>
          ))}
        </div>
      )}
      <div className="st-lib__grid">
        {list.map((p) => (
          <button
            key={p.id}
            className="st-lib__item"
            draggable
            onDragStart={(e) => {
              setDrag({ kind: "section", presetId: p.id });
              e.dataTransfer.setData(DRAG_MIME, "section");
              e.dataTransfer.effectAllowed = "copy";
            }}
            onDragEnd={() => setDrag(null)}
            onClick={() => onPick(p.id)}
            title={sprintf(__("%s: click or drag onto the page", "vastcr"), p.name)}
          >
            <PresetThumb preset={p} tokens={tokens} artboards={artboards} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const THUMB_W = 1200;

const PresetThumb = memo(function PresetThumb({ preset, tokens, artboards }: { preset: SectionPreset; tokens: VDocument["tokens"]; artboards?: VDocument["artboards"] }) {
  const { html, css } = useMemo(() => {
    const scene = preset.build();
    const doc = { tokens, artboards: artboards ?? [{ id: "desktop", name: __("Desktop", "vastcr"), preset: "desktop", width: 1440, height: 810 }], assets: {}, scenes: [scene] } as unknown as VDocument;
    const scope = `vx-prev-${preset.id}`;
    return { html: renderFlowSection(scene, { doc, scope }), css: flowCss(doc, scope) };
  }, [preset, tokens, artboards]);
  return (
    <span className="st-lib__thumb" aria-hidden>
      <span className={`vx-root vx-page vx-prev-${preset.id}`} style={{ width: THUMB_W, transform: `scale(${236 / THUMB_W})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
        <style>{css}</style>
        <span dangerouslySetInnerHTML={{ __html: html }} style={{ display: "block" }} />
      </span>
    </span>
  );
});
