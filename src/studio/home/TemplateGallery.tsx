import { __, sprintf } from "@wordpress/i18n";
import { memo, useEffect, useMemo, useState } from "react";
import { Search, Sparkles, X, Play, Monitor, Tablet, Smartphone, Square, RectangleVertical, RectangleHorizontal, Image as ImageIcon, ShoppingBag } from "lucide-react";
import type { VDocument } from "@vastcr/engine/core";
import type { TemplateRecipe } from "@vastcr/engine/build";
import { StageView } from "../editor/StageView";

/**
 * Template gallery: facets with counts (format, industry, effect), search (words or a whole
 * sentence), cards that play their motion on hover (one card at a time) and a full-screen
 * preview that cycles scenes and artboards. Shared by the New wizard and the Templates screen.
 */

export const FORMAT_LABEL: Record<string, string> = {
  hero: __("Hero", "vastcr"),
  slider: __("Slider", "vastcr"),
  carousel: __("Carousel", "vastcr"),
  onepage: __("One-page site", "vastcr"),
  page: __("Landing page", "vastcr"),
  lookbook: __("Lookbook", "vastcr"),
  social: __("Social post", "vastcr"),
  ad: __("Ad", "vastcr"),
  video: __("Video", "vastcr"),
};
const INDUSTRY_LABEL: Record<string, string> = {
  food: __("Food & drink", "vastcr"),
  hospitality: __("Hotels & stays", "vastcr"),
  fashion: __("Fashion", "vastcr"),
  beauty: __("Beauty", "vastcr"),
  health: __("Health & clinics", "vastcr"),
  fitness: __("Fitness", "vastcr"),
  home: __("Home & interiors", "vastcr"),
  architecture: __("Architecture", "vastcr"),
  creative: __("Creative & portfolio", "vastcr"),
  retail: __("Shops", "vastcr"),
  travel: __("Travel", "vastcr"),
  events: __("Events", "vastcr"),
  outdoor: __("Outdoor", "vastcr"),
  saas: __("Software & services", "vastcr"),
};
const EFFECT_LABEL: Record<string, string> = {
  "split-text": __("Letter & word motion", "vastcr"),
  typewriter: __("Typewriter", "vastcr"),
  marquee: __("Ticker", "vastcr"),
  particles: __("Particles", "vastcr"),
  filmstrip: __("Filmstrip", "vastcr"),
  "before-after": __("Before / after", "vastcr"),
  "mouse-depth": __("Mouse depth", "vastcr"),
  parallax: __("Parallax", "vastcr"),
  "ken-burns": __("Ken Burns", "vastcr"),
  "mask-reveal": __("Mask reveals", "vastcr"),
  "elastic-pop": __("Elastic pops", "vastcr"),
  "close-up": __("Close-up openings", "vastcr"),
  "advanced-transitions": __("Slide transitions", "vastcr"),
  "tilt-hover": __("Hover tilt", "vastcr"),
  bento: __("Bento grid", "vastcr"),
  skew: __("Skew", "vastcr"),
  shake: __("Shake", "vastcr"),
  float: __("Float", "vastcr"),
  "rotate-in": __("Spin in", "vastcr"),
};

/** Words that don't help matching a sentence. */
const STOP = new Set("a an the for and or of to with my our your i we it in on at is are be that this from by as me us site page website want need make".split(" "));

/** Scores how well a recipe matches a search (words or a sentence). 0 = no match. */
export function scoreRecipe(r: TemplateRecipe, q: string): number {
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w));
  if (!words.length) return 1;
  const hay = {
    name: r.name.toLowerCase(),
    keys: (r.keywords ?? []).join(" ").toLowerCase(),
    meta: [...(r.industries ?? []).map((i) => INDUSTRY_LABEL[i] ?? i), ...(r.effects ?? []).map((e) => EFFECT_LABEL[e] ?? e), FORMAT_LABEL[r.format] ?? r.format].join(" ").toLowerCase(),
    desc: r.description.toLowerCase(),
  };
  let score = 0;
  for (const w of words) {
    const stem = w.replace(/(ies|es|s)$/, "");
    const has = (s: string) => s.includes(w) || (stem.length > 3 && s.includes(stem));
    if (has(hay.name)) score += 5;
    if (has(hay.keys)) score += 4;
    if (has(hay.meta)) score += 3;
    if (has(hay.desc)) score += 1;
  }
  return score;
}

type Facets = { format: string | null; industry: string | null; effect: string | null };

export function TemplateGallery({
  recipes,
  selectedId,
  onSelect,
  onUse,
  compose,
  initialFormat = null,
  facets = ["format", "industry", "effect"],
  renderPagePreview,
  groups,
  leading,
  layout = "sidebar",
}: {
  recipes: TemplateRecipe[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  onUse: (id: string) => void;
  /** Builds the preview document of a recipe (in the user's brand/products). */
  compose: (r: TemplateRecipe) => VDocument | null;
  initialFormat?: string | null;
  /** Facets shown in the sidebar (the Templates screen filters by format itself). */
  facets?: (keyof Facets)[];
  /** Static preview for flow pages (Studio's flow renderer). */
  renderPagePreview?: (doc: VDocument) => React.ReactNode;
  /** Splits the grid under headings, in order; a recipe goes to the first group it passes. */
  groups?: { label: string; test: (r: TemplateRecipe) => boolean }[];
  /** A card placed before every template (the wizard's "Blank canvas"). */
  leading?: React.ReactNode;
  /** "panel": search and facets as one row above the grid, for narrow columns. */
  layout?: "sidebar" | "panel";
}) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<Facets>({ format: initialFormat, industry: null, effect: null });
  const [hover, setHover] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const matches = (r: TemplateRecipe, skip?: keyof Facets) =>
    (skip === "format" || !f.format || r.format === f.format) && (skip === "industry" || !f.industry || r.industries?.includes(f.industry as never)) && (skip === "effect" || !f.effect || r.effects?.includes(f.effect));
  const shown = useMemo(() => {
    const list = recipes.filter((r) => matches(r)).map((r) => ({ r, s: scoreRecipe(r, q) }));
    return list.filter((x) => x.s > 0).sort((a, b) => (q ? b.s - a.s : 0) || Number(!!b.r.popular) - Number(!!a.r.popular)).map((x) => x.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, q, f]);
  const count = (key: keyof Facets, value: string) => recipes.filter((r) => matches(r, key) && (key === "format" ? r.format === value : key === "industry" ? r.industries?.includes(value as never) : r.effects?.includes(value)) && scoreRecipe(r, q) > 0).length;
  const values = (key: keyof Facets) => [...new Set(recipes.flatMap((r) => (key === "format" ? [r.format] : key === "industry" ? (r.industries ?? []) : (r.effects ?? []))))];
  const label = (key: keyof Facets, v: string) => (key === "format" ? FORMAT_LABEL : key === "industry" ? INDUSTRY_LABEL : EFFECT_LABEL)[v] ?? v;
  const sentence = q.trim().split(/\s+/).length >= 4;

  return (
    <div className={`st-gallery${layout === "panel" ? " st-gallery--panel" : ""}`}>
      <aside className="st-gallery__side" aria-label={__("Filters", "vastcr")}>
        <label className="st-gallery__search">
          {sentence ? <Sparkles size={14} /> : <Search size={14} />}
          <input placeholder={__("Search, or describe it: “calm hero for a seaside hotel”", "vastcr")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={__("Search templates", "vastcr")} />
          {q && (
            <button type="button" aria-label={__("Clear search", "vastcr")} onClick={() => setQ("")}>
              <X size={13} />
            </button>
          )}
        </label>
        {facets.map((key) => (
          <div key={key} className="st-gallery__facet">
            <p className="st-label">{{ format: __("Format", "vastcr"), industry: __("Made for", "vastcr"), effect: __("Effects", "vastcr") }[key]}</p>
            <button type="button" aria-pressed={!f[key]} onClick={() => setF({ ...f, [key]: null })}>
              {__("All", "vastcr")} <small>{recipes.filter((r) => matches(r, key) && scoreRecipe(r, q) > 0).length}</small>
            </button>
            {values(key)
              .map((v) => ({ v, n: count(key, v) }))
              .filter((x) => x.n > 0 || f[key] === x.v)
              .sort((a, b) => b.n - a.n)
              .map(({ v, n }) => (
                <button key={v} type="button" aria-pressed={f[key] === v} onClick={() => setF({ ...f, [key]: f[key] === v ? null : v })}>
                  {label(key, v)} <small>{n}</small>
                </button>
              ))}
          </div>
        ))}
      </aside>
      <div className="st-gallery__grid">
        {sentence && shown.length > 0 && <p className="st-hint st-gallery__note">{__("Best matches for your description first.", "vastcr")}</p>}
        {leading}
        {sections(shown, groups).map(({ label, list }) => [
          label && list.length > 0 && (
            <h3 key={`g-${label}`} className="st-gallery__group">
              {label} <small>{list.length}</small>
            </h3>
          ),
          ...list.map((r) => (
          <div key={r.id} className="st-tcard" aria-selected={selectedId === r.id} onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover((h) => (h === r.id ? null : h))}>
            <button type="button" className="st-tcard__thumb" onClick={() => (onSelect ? onSelect(r.id) : setPreview(r.id))} onDoubleClick={() => onUse(r.id)} aria-label={sprintf(onSelect ? __("Select %s", "vastcr") : __("Preview %s", "vastcr"), r.name)}>
              <Thumb recipe={r} compose={compose} live={hover === r.id} renderPagePreview={renderPagePreview} />
              <span className="st-tcard__badges">
                {r.popular && <b>{__("Popular", "vastcr")}</b>}
                {r.wantsProduct && (
                  <i title={__("Uses your products, with live prices", "vastcr")}>
                    <ShoppingBag size={11} />
                  </i>
                )}
                {!!r.wantsImages && (
                  <i title={sprintf(__("Looks best with %d+ of your images", "vastcr"), r.wantsImages)}>
                    <ImageIcon size={11} />
                  </i>
                )}
              </span>
            </button>
            <div className="st-tcard__body">
              <div>
                <b>{r.name}</b>
                <small>{FORMAT_LABEL[r.format] ?? r.format}</small>
              </div>
              <button type="button" className="st-btn st-btn--ghost st-icon-btn" aria-label={sprintf(__("Preview %s", "vastcr"), r.name)} title={__("Preview", "vastcr")} onClick={() => setPreview(r.id)}>
                <Play size={14} />
              </button>
            </div>
          </div>
        )),
        ])}
        {!shown.length && (
          <div className="st-empty" style={{ gridColumn: "1 / -1", padding: 40 }}>
            <h2>{__("Nothing matches yet", "vastcr")}</h2>
            <p>{__("Try fewer words, or clear a filter.", "vastcr")}</p>
          </div>
        )}
      </div>
      {preview && <PreviewModal recipe={recipes.find((r) => r.id === preview)!} compose={compose} onClose={() => setPreview(null)} onUse={() => onUse(preview)} renderPagePreview={renderPagePreview} />}
    </div>
  );
}

/** The shown recipes split into the given groups (one unnamed group when there are none). */
function sections(list: TemplateRecipe[], groups?: { label: string; test: (r: TemplateRecipe) => boolean }[]): { label: string; list: TemplateRecipe[] }[] {
  if (!groups?.length) return [{ label: "", list }];
  const left = new Set(list);
  return groups.map((g) => {
    const mine = list.filter((r) => left.has(r) && g.test(r));
    mine.forEach((r) => left.delete(r));
    return { label: g.label, list: mine };
  });
}

/** Milliseconds since `on` became true, advanced every frame (0 when off). */
function useClock(on: boolean, resetKey: unknown = null): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!on) {
      setT(0);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      setT(performance.now() - t0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, resetKey]);
  return t;
}

export const Thumb = memo(function Thumb({ recipe, compose, live, renderPagePreview }: { recipe: TemplateRecipe; compose: (r: TemplateRecipe) => VDocument | null; live: boolean; renderPagePreview?: (doc: VDocument) => React.ReactNode }) {
  const doc = useMemo(() => compose(recipe), [compose, recipe]);
  const t = useClock(live);
  if (!doc) return <span className="st-tcard__empty">{__("Blank", "vastcr")}</span>;
  if (doc.type === "page") return <>{renderPagePreview?.(doc)}</>;
  const ab = doc.artboards[0];
  const scene = doc.scenes[0];
  // Hover plays the first scene; at rest it shows its settled state (the end of the entrances).
  const time = live ? t % (scene.duration + 600) : Math.min(scene.duration, 2600);
  return <Fitted ab={ab}>{<StageView doc={doc} scene={scene} artboard={ab} time={time} />}</Fitted>;
});

/** Centres an artboard of any shape inside a fixed-ratio box (tall stories don't crop). */
function Fitted({ ab, children, ratio = 16 / 10 }: { ab: { width: number; height: number }; children: React.ReactNode; ratio?: number }) {
  const w = Math.min(100, (ab.width / ab.height / ratio) * 100);
  return (
    <span className="st-fitted" style={{ aspectRatio: String(ratio) }}>
      <span style={{ width: `${w}%` }}>{children}</span>
    </span>
  );
}

const DEVICE_ICON: Record<string, typeof Monitor> = { desktop: Monitor, tablet: Tablet, mobile: Smartphone, square: Square, portrait: RectangleVertical, story: Smartphone, landscape: RectangleHorizontal };

/** The scene playing at time t when the document's scenes run one after another, and the time inside it. */
function sceneAt(doc: VDocument, t: number): { scene: VDocument["scenes"][number]; local: number } {
  const total = doc.scenes.reduce((s, x) => s + x.duration, 0);
  let local = t % Math.max(1, total);
  for (const s of doc.scenes) {
    if (local < s.duration) return { scene: s, local };
    local -= s.duration;
  }
  return { scene: doc.scenes[0], local: 0 };
}

/**
 * A composed design playing through all its scenes, like the slider or video would (flow
 * pages use the static page preview). Restarts when the document changes.
 */
export function LivePreview({ doc, renderPagePreview }: { doc: VDocument | null; renderPagePreview?: (doc: VDocument) => React.ReactNode }) {
  const t = useClock(!!doc && doc.type !== "page", doc);
  if (!doc) return <span className="st-tcard__empty">{__("Blank canvas", "vastcr")}</span>;
  if (doc.type === "page") return <>{renderPagePreview?.(doc)}</>;
  const ab = doc.artboards[0];
  const { scene, local } = sceneAt(doc, t);
  return (
    <>
      <Fitted ab={ab}>
        <StageView doc={doc} scene={scene} artboard={ab} time={local} />
      </Fitted>
      {doc.scenes.length > 1 && (
        <span className="st-livepreview__dots" aria-hidden>
          {doc.scenes.map((s) => (
            <i key={s.id} data-on={s === scene} />
          ))}
        </span>
      )}
    </>
  );
}

function PreviewModal({ recipe, compose, onClose, onUse, renderPagePreview }: { recipe: TemplateRecipe; compose: (r: TemplateRecipe) => VDocument | null; onClose: () => void; onUse: () => void; renderPagePreview?: (doc: VDocument) => React.ReactNode }) {
  const doc = useMemo(() => compose(recipe), [compose, recipe]);
  const [abId, setAbId] = useState(doc?.artboards[0].id ?? "");
  // Switching device replays from the start.
  const t = useClock(true, abId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!doc) return null;
  const ab = doc.artboards.find((a) => a.id === abId) ?? doc.artboards[0];
  const { scene, local } = sceneAt(doc, t);
  const maxW = ab.height > ab.width ? `min(92vw, ${Math.round((ab.width / ab.height) * 72)}vh)` : `min(92vw, ${Math.round((ab.width / ab.height) * 72)}vh, 1200px)`;
  return (
    <div className="st-tpreview" role="dialog" aria-modal="true" aria-label={sprintf(__("Preview: %s", "vastcr"), recipe.name)} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="st-tpreview__bar">
        <div>
          <b>{recipe.name}</b>
          <small>{recipe.description}</small>
        </div>
        {doc.type !== "page" && doc.artboards.length > 1 && (
          <div className="st-seg" role="group" aria-label={__("Device", "vastcr")}>
            {doc.artboards.map((a) => {
              const Icon = DEVICE_ICON[a.preset] ?? Monitor;
              return (
                <button key={a.id} type="button" aria-pressed={a.id === ab.id} title={a.name} onClick={() => setAbId(a.id)}>
                  <Icon size={15} />
                </button>
              );
            })}
          </div>
        )}
        <button className="st-btn st-btn--primary" onClick={onUse}>
          {__("Use this template", "vastcr")}
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Close preview", "vastcr")} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="st-tpreview__stage" style={{ width: maxW }}>
        {doc.type === "page" ? renderPagePreview?.(doc) : <StageView doc={doc} scene={scene} artboard={ab} time={local} />}
      </div>
      {doc.scenes.length > 1 && doc.type !== "page" && <p className="st-hint">{sprintf(__("Scene %1$d of %2$d", "vastcr"), doc.scenes.indexOf(scene) + 1, doc.scenes.length)}</p>}
    </div>
  );
}
