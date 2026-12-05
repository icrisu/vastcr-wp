import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { VBrand } from "@vastcr/engine/core";
import { boot } from "../bootstrap";
import { FONTS } from "../../shared/fonts";

const COLOR_DEFAULT = { primary: "#8c6a4f", background: "#ffffff", text: "#141414" } as const;

/** Compact brand controls for the wizard's preview panel: three colours, two fonts, "save as site brand". */
export function BrandInline({ brand, onChange, save, onSave }: { brand: VBrand; onChange: (b: VBrand) => void; save: boolean; onSave: (on: boolean) => void }) {
  const [more, setMore] = useState(false);
  return (
    <div className="st-wbrandline">
      <div className="st-wbrandline__row">
        {(["primary", "background", "text"] as const).map((k) => {
          const value = brand.colors[k] ?? COLOR_DEFAULT[k];
          return (
            <label key={k} className="st-wbrandline__swatch" title={k[0].toUpperCase() + k.slice(1)}>
              <span style={{ background: value }}>
                <input type="color" value={value.slice(0, 7)} onChange={(e) => onChange({ ...brand, colors: { ...brand.colors, [k]: e.target.value } })} aria-label={`${k} colour`} />
              </span>
              <small>{k === "primary" ? "Accent" : k === "background" ? "Base" : "Text"}</small>
            </label>
          );
        })}
        {(["heading", "body"] as const).map((k) => (
          <label key={k} className="st-wbrandline__font">
            <small>{k === "heading" ? "Headings" : "Text"}</small>
            <select className="st-select" value={brand.fonts[k]} onChange={(e) => onChange({ ...brand, fonts: { ...brand.fonts, [k]: e.target.value } })} style={{ fontFamily: brand.fonts[k] }}>
              {FONTS.map((f) => (
                <option key={f.family}>{f.family}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {boot().user.canManage && (
        <>
          <button type="button" className="st-wbrandline__more" aria-expanded={more} onClick={() => setMore(!more)}>
            More <ChevronDown size={12} />
          </button>
          {more && (
            <label className="st-check">
              <input type="checkbox" checked={save} onChange={(e) => onSave(e.target.checked)} /> Save as the site brand (used by every new project and AI)
            </label>
          )}
        </>
      )}
    </div>
  );
}
