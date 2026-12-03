import { memo, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, LayoutTemplate, PanelsTopLeft, BookOpen, GalleryHorizontalEnd, Clapperboard, ShoppingBag, Sparkles, FilePlus2, Search, X, Images } from "lucide-react";
import type { VAsset, VBrand, VDocument, VProjectType } from "@vastcr/engine/core";
import { TemplateGallery } from "./TemplateGallery";
import { pickMedia } from "../media";
import { RECIPES, composeFromRecipe, createBlankDocument, type CatalogProduct, type TemplateRecipe } from "@vastcr/engine/build";
import { flowCss, renderFlowSection } from "@vastcr/engine/render";
import { api, type Product } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { PROJECT_TYPES } from "../projectTypes";
import { StageView } from "../editor/StageView";
import { productView } from "../page/data";
import { FONTS } from "../../shared/fonts";

type What = "page" | "lookbook" | "slider" | "other";
type Source = "scratch" | "product" | "template";
type Step = "what" | "source" | "pick" | "brand";

const WHATS: { key: What; name: string; desc: string; icon: typeof PanelsTopLeft }[] = [
  { key: "page", name: "Landing page", desc: "A real page with its own URL: sections, products, forms, A/B tests.", icon: PanelsTopLeft },
  { key: "lookbook", name: "Lookbook", desc: "An editorial, shoppable scroll story.", icon: BookOpen },
  { key: "slider", name: "Slider or hero", desc: "Animated heroes, sliders and carousels to embed anywhere.", icon: GalleryHorizontalEnd },
  { key: "other", name: "Video & social", desc: "Posts, stories, ads and short videos.", icon: Clapperboard },
];

/** Which gallery formats belong to each "What" choice. */
const FORMATS_FOR: Record<What, string[]> = { page: ["page", "onepage"], lookbook: ["lookbook"], slider: ["hero", "slider", "carousel"], other: ["social", "ad", "video"] };

/** Template id from "#/new?template=<id>" (the Templates screen links here). */
function templateFromHash(): string | null {
  const m = /[?&]template=([a-z0-9-]+)/i.exec(window.location.hash);
  return m ? m[1] : null;
}

function toCatalog(p: Product): CatalogProduct {
  return { id: p.id, sku: p.sku, title: p.title, url: p.url, price: p.price, regularPrice: p.regularPrice, shortDescription: p.shortDescription, image: p.image };
}

/**
 * New project wizard: What → Start from → Pick (template with live previews in your
 * brand and product) → Brand check → editor.
 */
export function NewWizard({ onClose }: { onClose: () => void }) {
  const notify = useEditor((s) => s.notify);
  const woo = boot().woocommerce;
  const preset = useMemo(() => RECIPES.find((r) => r.id === templateFromHash()), []);
  const presetWhat: What | null = preset ? ((Object.keys(FORMATS_FOR) as What[]).find((w) => FORMATS_FOR[w].includes(preset.format)) ?? null) : null;
  const [step, setStep] = useState<Step>(preset ? "pick" : "what");
  const [what, setWhat] = useState<What>(presetWhat ?? "page");
  const [images, setImages] = useState<VAsset[]>([]);
  const [source, setSource] = useState<Source>("template");
  const [otherType, setOtherType] = useState<VProjectType>("social");
  const [title, setTitle] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [picked, setPicked] = useState<Product[]>([]);
  const [q, setQ] = useState("");
  const [recipeId, setRecipeId] = useState<string>(preset?.id ?? "page-product-launch");
  const [brand, setBrand] = useState<VBrand | null>(null);
  const [brandLoaded, setBrandLoaded] = useState(false);
  const [saveBrand, setSaveBrand] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .brand()
      .then((r) => {
        const suggested = r.suggested as Partial<VBrand> | null;
        setBrand(r.brand ?? (suggested?.colors?.primary ? ({ colors: { ...suggested.colors, primary: suggested.colors.primary }, fonts: { heading: suggested.fonts?.heading ?? "Fraunces", body: suggested.fonts?.body ?? "Inter" } } as VBrand) : { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } }));
        setSaveBrand(!r.brand);
        setBrandLoaded(true);
      })
      .catch(() => {
        setBrand({ colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } });
        setBrandLoaded(true);
      });
  }, []);
  useEffect(() => {
    if (!woo) return;
    const t = setTimeout(() => api.products({ search: q, limit: 24 }).then((r) => setProducts(r.items)).catch(() => setProducts([])), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, woo]);

  const recipes = useMemo(() => RECIPES.filter((r) => FORMATS_FOR[what].includes(r.format)), [what]);
  useEffect(() => {
    if (!recipes.some((r) => r.id === recipeId)) setRecipeId(recipes[0]?.id ?? "");
  }, [recipes, recipeId]);
  const multi = what !== "page";
  const needsProducts = source === "product";
  const name = title.trim() || (picked[0] && what === "page" ? picked[0].title : `Untitled ${WHATS.find((w) => w.key === what)!.name.toLowerCase()}`);

  const placeholderBase = `${boot().assetsUrl}templates/`;
  const compose = (r: TemplateRecipe | undefined, forPreview = false) => {
    if (!r) return null;
    return composeFromRecipe(r, { title: name, brand, images, placeholderBase, products: (source === "product" ? picked : forPreview && r.wantsProduct ? products.slice(0, multi ? 6 : 1) : []).map(toCatalog) });
  };
  // Stable per render inputs so gallery thumbnails don't rebuild on every keystroke elsewhere.
  const previewDoc = useMemo(() => {
    const cache = new Map<string, VDocument | null>();
    return (r: TemplateRecipe) => {
      if (!cache.has(r.id)) cache.set(r.id, compose(r, true)?.doc ?? null);
      return cache.get(r.id)!;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, images, products, picked, source, what, brandLoaded]);
  const current = RECIPES.find((x) => x.id === recipeId);

  const create = async () => {
    setBusy(true);
    try {
      if (saveBrand && brand && boot().user.canManage) await api.saveBrand(brand).catch(() => undefined);
      let doc: VDocument;
      let productId: number | undefined;
      if (what === "other" && source === "scratch") doc = createBlankDocument(otherType, name);
      else if (source === "scratch" && what !== "page") doc = createBlankDocument(what === "other" ? otherType : what, name);
      else {
        const r = source === "scratch" ? RECIPES.find((x) => x.id === "page-blank") : RECIPES.find((x) => x.id === recipeId);
        const c = compose(r);
        if (!c) throw new Error("Choose a template");
        doc = c.doc;
        productId = c.pageProductId;
      }
      const project = await api.createProject(doc);
      if (doc.type === "page" && productId) await api.savePageSettings(project.id, { productId }).catch(() => undefined);
      navigate(`/project/${project.id}`);
    } catch (e) {
      notify("error", (e as Error).message);
      setBusy(false);
    }
  };

  const next = () => {
    if (step === "what") setStep("source");
    else if (step === "source") setStep(source === "scratch" && what !== "page" ? "brand" : "pick");
    else if (step === "pick") setStep("brand");
    else void create();
  };
  const back = () => setStep(step === "brand" ? (source === "scratch" && what !== "page" ? "source" : "pick") : step === "pick" ? "source" : "what");
  const canNext = step !== "pick" || ((!needsProducts || picked.length > 0) && (source !== "template" && source !== "product" ? true : !!recipeId));
  const steps: Step[] = ["what", "source", "pick", "brand"];

  return (
    <div className="st-wizard" role="dialog" aria-modal="true" aria-label="Create">
      <header className="st-wizard__top">
        <a className="st-logo">
          VAST<b>CR</b>
        </a>
        <ol className="st-wizard__steps">
          {steps.map((s, i) => (
            <li key={s} data-state={s === step ? "current" : steps.indexOf(step) > i ? "done" : "todo"}>
              <span>{steps.indexOf(step) > i ? <Check size={11} /> : i + 1}</span>
              {{ what: "What", source: "Start from", pick: "Template", brand: "Brand" }[s]}
            </li>
          ))}
        </ol>
        <button className="st-btn st-btn--ghost st-icon-btn" onClick={onClose} aria-label="Close">
          <X />
        </button>
      </header>

      <main className="st-wizard__body">
        {step === "what" && (
          <>
            <h1>What are you making?</h1>
            <div className="st-wcards">
              {WHATS.map((w) => {
                const Icon = w.icon;
                return (
                  <button key={w.key} className="st-wcard" aria-pressed={what === w.key} onClick={() => setWhat(w.key)} onDoubleClick={() => (setWhat(w.key), setStep("source"))}>
                    <Icon />
                    <b>{w.name}</b>
                    <small>{w.desc}</small>
                  </button>
                );
              })}
            </div>
            {what === "other" && (
              <div className="st-types" style={{ marginTop: 18 }}>
                {PROJECT_TYPES.filter((t) => !["page", "lookbook", "slider"].includes(t.type)).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button key={t.type} type="button" className="st-type" aria-pressed={otherType === t.type} onClick={() => setOtherType(t.type)}>
                      <span className="st-type__icon">
                        <Icon />
                      </span>
                      <span className="st-type__name">{t.name}</span>
                      <span className="st-type__desc">{t.desc}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {step === "source" && (
          <>
            <h1>How do you want to start?</h1>
            <div className="st-wcards">
              <button className="st-wcard" aria-pressed={source === "template"} onClick={() => setSource("template")}>
                <LayoutTemplate />
                <b>From a template</b>
                <small>Designed sections, filled with your brand.</small>
              </button>
              {woo && (
                <button className="st-wcard" aria-pressed={source === "product"} onClick={() => setSource("product")}>
                  <ShoppingBag />
                  <b>From {multi ? "products" : "a product"}</b>
                  <small>{multi ? "Pick products. Images, names and live prices flow in." : "Pick a product. The page is built around it and prices stay live."}</small>
                </button>
              )}
              <button className="st-wcard" aria-pressed={source === "scratch"} onClick={() => setSource("scratch")}>
                <FilePlus2 />
                <b>From scratch</b>
                <small>A blank canvas in your brand.</small>
              </button>
              {boot().cloud.connected && (
                <a className="st-wcard" href={`${boot().cloud.cloudUrl ?? boot().cloudUrl}/dashboard`} target="_blank" rel="noreferrer">
                  <Sparkles />
                  <b>Describe it</b>
                  <small>Ask your AI assistant in VASTCR Cloud and it builds it here for you.</small>
                </a>
              )}
            </div>
          </>
        )}

        {step === "pick" && (
          <>
            {source === "product" && (
              <section className="st-wpick">
                <h2>{multi ? "Choose products" : "Choose the product"}</h2>
                <label className="st-inline" style={{ position: "relative", maxWidth: 360, marginBottom: 12 }}>
                  <Search size={14} style={{ position: "absolute", left: 10, color: "var(--st-faint)" }} />
                  <input className="st-input" style={{ paddingLeft: 30, height: 34 }} placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
                </label>
                <div className="st-wproducts">
                  {products.map((p) => {
                    const on = picked.some((x) => x.id === p.id);
                    return (
                      <button key={p.id} className="st-wproduct" aria-pressed={on} onClick={() => setPicked(multi ? (on ? picked.filter((x) => x.id !== p.id) : [...picked, p].slice(0, 9)) : [p])}>
                        {p.image ? <img src={p.image.src} alt="" /> : <span />}
                        <b>{p.title}</b>
                        <small>{p.price}</small>
                        {on && <i>{multi ? picked.findIndex((x) => x.id === p.id) + 1 : <Check size={12} />}</i>}
                      </button>
                    );
                  })}
                  {!products.length && <p className="st-hint">No products found.</p>}
                </div>
              </section>
            )}
            {(source === "template" || source === "product") && (
              <section className="st-wpick">
                <div className="st-wpick__head">
                  <h2>Pick a {what === "page" ? "layout" : "design"}</h2>
                  {boot().user.canUpload && (
                    <button
                      type="button"
                      className="st-btn"
                      title="Templates use your images first, then product photos"
                      onClick={async () => {
                        const list = await pickMedia({ type: "image", multiple: true, title: "Your images for the template" });
                        if (list.length) setImages(list.slice(0, 12));
                      }}
                    >
                      <Images size={15} /> {images.length ? `${images.length} of your images` : current?.wantsImages ? `Add your images (${current.wantsImages}+)` : "Use my images"}
                    </button>
                  )}
                </div>
                {brandLoaded && (
                  <TemplateGallery
                    recipes={recipes.filter((r) => r.id !== "page-blank" || source === "template")}
                    selectedId={recipeId}
                    onSelect={setRecipeId}
                    onUse={(id) => (setRecipeId(id), setStep("brand"))}
                    compose={previewDoc}
                    renderPagePreview={(doc) => <RecipePreview composed={doc} products={source === "product" ? picked : products.slice(0, 1)} />}
                  />
                )}
              </section>
            )}
          </>
        )}

        {step === "brand" && brand && (
          <>
            <h1>Looks like you?</h1>
            <p className="st-wlead">Your colours and fonts drive every section. Change them any time in the page's global design.</p>
            <div className="st-wbrand">
              <div className="st-wbrand__form">
                <label className="st-label">Name</label>
                <input className="st-input" style={{ height: 38, fontSize: 14, marginBottom: 14 }} placeholder={name} value={title} onChange={(e) => setTitle(e.target.value)} />
                <div className="st-row">
                  {(["primary", "background", "text"] as const).map((k) => (
                    <label key={k} className="st-token">
                      <span className="st-swatch" style={{ background: brand.colors[k] ?? (k === "background" ? "#ffffff" : "#141414") }}>
                        <input type="color" value={(brand.colors[k] ?? (k === "background" ? "#ffffff" : "#141414")).slice(0, 7)} onChange={(e) => setBrand({ ...brand, colors: { ...brand.colors, [k]: e.target.value } })} aria-label={k} />
                      </span>
                      <span>{k[0].toUpperCase() + k.slice(1)}</span>
                    </label>
                  ))}
                </div>
                <div className="st-row">
                  {(["heading", "body"] as const).map((k) => (
                    <div key={k}>
                      <label className="st-label">{k === "heading" ? "Headings" : "Text"}</label>
                      <select className="st-select" value={brand.fonts[k]} onChange={(e) => setBrand({ ...brand, fonts: { ...brand.fonts, [k]: e.target.value } })}>
                        {FONTS.map((f) => (
                          <option key={f.family}>{f.family}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {boot().user.canManage && (
                  <label className="st-check">
                    <input type="checkbox" checked={saveBrand} onChange={(e) => setSaveBrand(e.target.checked)} /> Save as the site brand (used by every new project and AI)
                  </label>
                )}
              </div>
              {<RecipePreview composed={(source === "scratch" && what !== "page" ? null : compose(source === "scratch" ? RECIPES.find((x) => x.id === "page-blank") : RECIPES.find((x) => x.id === recipeId), true)?.doc) ?? null} large products={source === "product" ? picked : products.slice(0, 1)} />}
            </div>
          </>
        )}
      </main>

      <footer className="st-wizard__foot">
        {step !== "what" ? (
          <button className="st-btn st-btn--lg" onClick={back}>
            <ArrowLeft /> Back
          </button>
        ) : (
          <span />
        )}
        <button className="st-btn st-btn--primary st-btn--lg" disabled={!canNext || busy} onClick={next}>
          {step === "brand" ? (busy ? "Creating…" : "Create & open") : "Continue"} <ArrowRight />
        </button>
      </footer>
    </div>
  );
}

/** Live preview of a composed document (flow pages: real renderer; canvas: first scene). */
const RecipePreview = memo(function RecipePreview({ composed, large, products = [] }: { composed: VDocument | null; large?: boolean; products?: Product[] }) {
  const W = 1280;
  const box = large ? 440 : 300;
  const out = useMemo(() => {
    if (!composed) return null;
    if (composed.type !== "page") return null;
    const scope = `vx-wiz-${large ? "l" : "s"}${composed.id.replace(/[^a-z0-9]/gi, "")}`;
    const scenes = composed.scenes.slice(0, large ? 5 : 3);
    const product = (id: number) => productView(products.find((p) => p.id === id));
    const pageProductId = products[0]?.id;
    return { scope, css: flowCss(composed, scope, scenes), html: scenes.map((s) => renderFlowSection(s, { doc: composed, scope, product, pageProductId, site: { name: boot().siteName, tagline: "", url: boot().siteUrl } })).join("") };
  }, [composed, large, products]);
  return (
    <span className="st-wprev" style={{ height: large ? 520 : 210, width: large ? box : undefined }} aria-hidden>
      {out ? (
        <span className={`vx-root vx-page ${out.scope}`} style={{ width: W, transform: `scale(${box / W})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
          <style>{out.css}</style>
          <span style={{ display: "block" }} dangerouslySetInnerHTML={{ __html: out.html }} />
        </span>
      ) : composed ? (
        <StageView doc={composed} scene={composed.scenes[0]} artboard={composed.artboards[0]} time={null} />
      ) : (
        <span className="st-wprev__empty">Blank canvas</span>
      )}
    </span>
  );
});
