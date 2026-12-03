import { useEffect, useMemo, useState } from "react";
import { Store, UtensilsCrossed, Stethoscope, Palette, PanelTop, GalleryHorizontalEnd, Smartphone, Clapperboard, PanelsTopLeft, ArrowLeft, Loader2 } from "lucide-react";
import type { VBrand, VDocument } from "@vastcr/engine/core";
import { RECIPES, composeFromRecipe, type TemplateRecipe } from "@vastcr/engine/build";
import { api } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { FONTS } from "../../shared/fonts";
import { Thumb } from "../home/TemplateGallery";

/**
 * First-run intro: four short screens, one question each. Picking a tile moves on by
 * itself. The answers rank the templates offered at the end; the chosen one opens in
 * Studio with the brand applied. Everything can be skipped.
 */

type Tile<K extends string> = { key: K; label: string; icon: typeof Store };

const FOCUS: Tile<string>[] = [
  { key: "shop", label: "I sell products", icon: Store },
  { key: "venue", label: "Food, drinks or stays", icon: UtensilsCrossed },
  { key: "service", label: "Services or a clinic", icon: Stethoscope },
  { key: "creative", label: "Creative work", icon: Palette },
];
const FIRST: Tile<string>[] = [
  { key: "hero", label: "A homepage hero", icon: PanelTop },
  { key: "slider", label: "A slider or carousel", icon: GalleryHorizontalEnd },
  { key: "social", label: "Social posts and ads", icon: Smartphone },
  { key: "video", label: "A short video", icon: Clapperboard },
  { key: "page", label: "A landing page", icon: PanelsTopLeft },
];
const INDUSTRIES: Record<string, string[]> = {
  shop: ["retail", "fashion", "beauty", "outdoor"],
  venue: ["food", "hospitality", "travel", "events"],
  service: ["health", "fitness", "home", "beauty", "saas"],
  creative: ["creative", "architecture", "events"],
};
// "A landing page" starts from a hero (the page builder's sections are offered in New project).
const FORMATS: Record<string, string[]> = { hero: ["hero"], slider: ["slider", "carousel"], social: ["social", "ad"], video: ["video"], page: ["hero"] };

/** Templates for the answers: right format first, then industry overlap, popular as a tie-break. */
export function rankRecipes(focus: string, first: string): TemplateRecipe[] {
  const ind = INDUSTRIES[focus] ?? [];
  const fmt = FORMATS[first] ?? [];
  return RECIPES.filter((r) => r.kind === "template")
    .map((r) => ({ r, s: (fmt.includes(r.format) ? 10 : 0) + (r.industries ?? []).filter((i) => ind.includes(i)).length * 3 + (r.popular ? 1 : 0) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map((x) => x.r);
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState("");
  const [first, setFirst] = useState("");
  const [leaving, setLeaving] = useState<string | null>(null);
  const [brand, setBrand] = useState<VBrand>({ colors: { primary: "#5b4bff" }, fonts: { heading: "Fraunces", body: "Inter" } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .brand()
      .then((r) => {
        const s = r.suggested as Partial<VBrand> | null;
        const b = r.brand ?? (s?.colors?.primary ? ({ colors: { ...s.colors, primary: s.colors.primary }, fonts: { heading: s.fonts?.heading ?? "Fraunces", body: s.fonts?.body ?? "Inter" } } as VBrand) : null);
        if (b) setBrand(b);
      })
      .catch(() => undefined);
  }, []);

  const save = (picked = "") => api.request("PUT", "onboarding", { focus, first, picked }).catch(() => undefined);
  const skip = async () => {
    await save();
    onDone();
  };
  /** Highlight the picked tile, let the others fade, then move on (no extra click). */
  const pick = (key: string, set: (k: string) => void) => {
    set(key);
    setLeaving(key);
    window.setTimeout(() => {
      setLeaving(null);
      setStep((s) => s + 1);
    }, 420);
  };

  const ranked = useMemo(() => (step >= 3 ? rankRecipes(focus, first) : []), [step, focus, first]);
  const base = `${boot().assetsUrl}templates/`;
  const compose = useMemo(() => {
    const cache = new Map<string, VDocument | null>();
    return (r: TemplateRecipe) => {
      if (!cache.has(r.id)) cache.set(r.id, r.kind === "page" ? null : composeFromRecipe(r, { title: r.name, brand, placeholderBase: base }).doc);
      return cache.get(r.id)!;
    };
  }, [brand, base]);

  const start = async (r: TemplateRecipe) => {
    setBusy(true);
    try {
      if (boot().user.canManage) await api.saveBrand(brand).catch(() => undefined);
      await save(r.id);
      const doc = composeFromRecipe(r, { title: r.name, brand, placeholderBase: base }).doc;
      const project = await api.createProject(doc);
      onDone();
      navigate(`/project/${project.id}`);
    } catch (e) {
      setBusy(false);
      setError((e as Error).message || "The project could not be created.");
    }
  };

  const tiles = (list: Tile<string>[], value: string, set: (k: string) => void) => (
    <div className="st-ob__tiles" data-count={list.length}>
      {list.map((t) => {
        const Icon = t.icon;
        return (
          <button key={t.key} type="button" className="st-ob__tile" aria-pressed={value === t.key} data-state={leaving ? (leaving === t.key ? "picked" : "fading") : undefined} onClick={() => pick(t.key, set)}>
            <Icon />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="st-ob" role="dialog" aria-modal="true" aria-label="Welcome to VASTCR">
      <div className="st-ob__glow" aria-hidden />
      <header className="st-ob__top">
        {step > 0 ? (
          <button type="button" className="st-btn st-btn--ghost" onClick={() => setStep(step - 1)}>
            <ArrowLeft size={15} /> Back
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="st-btn st-btn--ghost" onClick={() => void skip()}>
          Skip for now
        </button>
      </header>
      <main className="st-ob__main" key={step}>
        <span className="st-logo st-ob__logo">
          VAST<b>CR</b>
        </span>
        {step === 0 && (
          <>
            <h1>What do you do?</h1>
            {tiles(FOCUS, focus, setFocus)}
          </>
        )}
        {step === 1 && (
          <>
            <h1>What would you like to make first?</h1>
            {tiles(FIRST, first, setFirst)}
          </>
        )}
        {step === 2 && (
          <>
            <h1>Your colour and type</h1>
            <p className="st-ob__lead">Every template picks these up. You can change them any time.</p>
            <div className="st-ob__brand">
              <label className="st-ob__swatch">
                <span style={{ background: brand.colors.primary }}>
                  <input type="color" aria-label="Brand colour" value={brand.colors.primary.slice(0, 7)} onChange={(e) => setBrand({ ...brand, colors: { ...brand.colors, primary: e.target.value } })} />
                </span>
                Brand colour
              </label>
              {(["heading", "body"] as const).map((k) => (
                <label key={k} className="st-ob__font">
                  {k === "heading" ? "Headings" : "Text"}
                  <select className="st-select" value={brand.fonts[k]} onChange={(e) => setBrand({ ...brand, fonts: { ...brand.fonts, [k]: e.target.value } })}>
                    {FONTS.map((f) => (
                      <option key={f.family}>{f.family}</option>
                    ))}
                  </select>
                  <span className="st-ob__sample" style={{ fontFamily: `'${brand.fonts[k]}'` }}>
                    {k === "heading" ? "Big ideas" : "Small, clear details."}
                  </span>
                </label>
              ))}
            </div>
            <button type="button" className="st-btn st-btn--primary st-btn--lg" onClick={() => setStep(3)}>
              Show me designs
            </button>
          </>
        )}
        {step === 3 && (
          <>
            <h1>Pick one to start with</h1>
            <p className="st-ob__lead">Chosen for what you told us, already in your colour. Hover to see them move.</p>
            <div className="st-ob__picks">
              {ranked.map((r) => (
                <PickCard key={r.id} recipe={r} compose={compose} disabled={busy} onPick={() => void start(r)} />
              ))}
            </div>
            {busy && <Loader2 className="st-spin" />}
            {error && (
              <p className="st-ob__error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </main>
      <ol className="st-ob__dots" aria-label={`Step ${step + 1} of 4`}>
        {[0, 1, 2, 3].map((i) => (
          <li key={i} aria-current={i === step ? "step" : undefined} />
        ))}
      </ol>
    </div>
  );
}

function PickCard({ recipe, compose, onPick, disabled }: { recipe: TemplateRecipe; compose: (r: TemplateRecipe) => VDocument | null; onPick: () => void; disabled: boolean }) {
  const [live, setLive] = useState(false);
  return (
    <button type="button" className="st-ob__pick" disabled={disabled} onClick={onPick} onPointerEnter={() => setLive(true)} onPointerLeave={() => setLive(false)} onFocus={() => setLive(true)} onBlur={() => setLive(false)}>
      <Thumb recipe={recipe} compose={compose} live={live} />
      <b>{recipe.name}</b>
    </button>
  );
}
