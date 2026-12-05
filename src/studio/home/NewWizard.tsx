import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, PanelsTopLeft, BookOpen, GalleryHorizontalEnd, Clapperboard, X, ShoppingBag, Images } from "lucide-react";
import type { VAsset, VBrand, VDocument, VProjectType } from "@vastcr/engine/core";
import { RECIPES, composeFromRecipe, createBlankDocument, type CatalogProduct, type TemplateRecipe } from "@vastcr/engine/build";
import { api, type Product } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { PROJECT_TYPES } from "../projectTypes";
import { WizardContent } from "./WizardContent";
import { BLANK, WizardDesign } from "./WizardDesign";

type What = "page" | "lookbook" | "slider" | "other";
type Step = "what" | "content" | "design";

const WHATS: { key: What; name: string; desc: string; icon: typeof PanelsTopLeft }[] = [
  { key: "page", name: "Landing page", desc: "A real page with its own URL: sections, products, forms, A/B tests.", icon: PanelsTopLeft },
  { key: "lookbook", name: "Lookbook", desc: "An editorial, shoppable scroll story.", icon: BookOpen },
  { key: "slider", name: "Slider or hero", desc: "Animated heroes, sliders and carousels to embed anywhere.", icon: GalleryHorizontalEnd },
  { key: "other", name: "Video & social", desc: "Posts, stories, ads and short videos.", icon: Clapperboard },
];

/** Which gallery formats belong to each "What" choice. */
const FORMATS_FOR: Record<What, string[]> = { page: ["page", "onepage"], lookbook: ["lookbook"], slider: ["hero", "slider", "carousel"], other: ["social", "ad", "video"] };

const STEP_LABEL: Record<Step, string> = { what: "What", content: "Content", design: "Design" };
const DEFAULT_BRAND: VBrand = { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } };

/** Template id from "#/new?template=<id>" (the Templates screen links here). */
function templateFromHash(): string | null {
  const m = /[?&]template=([a-z0-9-]+)/i.exec(window.location.hash);
  return m ? m[1] : null;
}

function toCatalog(p: Product): CatalogProduct {
  return { id: p.id, sku: p.sku, title: p.title, url: p.url, price: p.price, regularPrice: p.regularPrice, shortDescription: p.shortDescription, image: p.image };
}

/**
 * New project wizard: What are you making → Content (products, your images, or samples) →
 * Design (every design rendered with that content and your brand, the chosen one playing
 * large beside the gallery, brand and Create in the same panel) → editor.
 */
export function NewWizard({ onClose }: { onClose: () => void }) {
  const notify = useEditor((s) => s.notify);
  const woo = boot().woocommerce;
  const preset = useMemo(() => RECIPES.find((r) => r.id === templateFromHash()), []);
  const presetWhat: What | null = preset ? ((Object.keys(FORMATS_FOR) as What[]).find((w) => FORMATS_FOR[w].includes(preset.format)) ?? null) : null;
  const [step, setStep] = useState<Step>(preset ? "design" : "what");
  const [what, setWhat] = useState<What>(presetWhat ?? "page");
  const [otherType, setOtherType] = useState<VProjectType>("social");
  const [images, setImages] = useState<VAsset[]>([]);
  const [title, setTitle] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [picked, setPicked] = useState<Product[]>([]);
  const [q, setQ] = useState("");
  const [recipeId, setRecipeId] = useState<string>(preset?.id ?? "");
  const [brand, setBrand] = useState<VBrand>(DEFAULT_BRAND);
  const [brandLoaded, setBrandLoaded] = useState(false);
  const [saveBrand, setSaveBrand] = useState(true);
  const [busy, setBusy] = useState(false);
  /** From the Templates screen: the content picker opens above the gallery instead of as a step. */
  const [contentOpen, setContentOpen] = useState(false);

  useEffect(() => {
    api
      .brand()
      .then((r) => {
        const suggested = r.suggested as Partial<VBrand> | null;
        setBrand(r.brand ?? (suggested?.colors?.primary ? ({ colors: { ...suggested.colors, primary: suggested.colors.primary }, fonts: { heading: suggested.fonts?.heading ?? "Fraunces", body: suggested.fonts?.body ?? "Inter" } } as VBrand) : DEFAULT_BRAND));
        setSaveBrand(!r.brand);
      })
      .catch(() => undefined)
      .finally(() => setBrandLoaded(true));
  }, []);
  useEffect(() => {
    if (!woo) return;
    const t = setTimeout(() => api.products({ search: q, limit: 24 }).then((r) => setProducts(r.items)).catch(() => setProducts([])), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, woo]);

  const multi = what !== "page";
  // A landing page takes one product: keep the first when switching to it.
  useEffect(() => {
    if (!multi && picked.length > 1) setPicked(picked.slice(0, 1));
  }, [multi, picked]);

  // The blank page is the "Blank canvas" card, not a gallery template.
  const recipes = useMemo(() => RECIPES.filter((r) => FORMATS_FOR[what].includes(r.format) && r.id !== "page-blank"), [what]);
  const name = title.trim() || (picked[0] && what === "page" ? picked[0].title : `Untitled ${WHATS.find((w) => w.key === what)!.name.toLowerCase()}`);
  const placeholderBase = `${boot().assetsUrl}templates/`;
  const catalog = useMemo(() => picked.map(toCatalog), [picked]);

  /** What the design step builds for a choice: exactly what Create will make. */
  const compose = (id: string, b: VBrand, docName: string): { doc: VDocument; pageProductId?: number } | null => {
    if (id === BLANK && what !== "page") return null;
    const r: TemplateRecipe | undefined = RECIPES.find((x) => x.id === (id === BLANK ? "page-blank" : id));
    return r ? composeFromRecipe(r, { title: docName, brand: b, images, placeholderBase, products: catalog }) : null;
  };

  // Thumbnails rebuild from a deferred brand so dragging a colour stays smooth.
  const thumbBrand = useDeferredValue(brand);
  const thumb = useMemo(() => {
    const cache = new Map<string, VDocument | null>();
    return (r: TemplateRecipe) => {
      if (!cache.has(r.id)) cache.set(r.id, compose(r.id, thumbBrand, name)?.doc ?? null);
      return cache.get(r.id)!;
    };
    // Thumbnails ignore typing in the name field; the large preview shows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thumbBrand, images, catalog, what, brandLoaded]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selectedDoc = useMemo(() => (recipeId ? (compose(recipeId, brand, name)?.doc ?? null) : null), [recipeId, brand, name, images, catalog, what]);

  /** First design to show selected: a product design when products are picked, else the most popular. */
  const firstPick = (list: TemplateRecipe[]) => (picked.length ? list.find((r) => r.wantsProduct) : undefined) ?? list.find((r) => r.popular) ?? list[0];
  const toDesign = () => {
    const current = recipes.find((r) => r.id === recipeId);
    if (recipeId !== BLANK && (!current || (picked.length > 0 && !current.wantsProduct && !preset))) setRecipeId(firstPick(recipes)?.id ?? BLANK);
    setStep("design");
  };

  const create = async (id = recipeId) => {
    if (busy) return;
    setBusy(true);
    try {
      if (saveBrand && boot().user.canManage) await api.saveBrand(brand).catch(() => undefined);
      let doc: VDocument;
      let productId: number | undefined;
      if (id === BLANK && what !== "page") doc = createBlankDocument(what === "other" ? otherType : what, name);
      else {
        const c = compose(id, brand, name);
        if (!c) throw new Error("Choose a design");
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

  const steps: Step[] = ["what", "content", "design"];
  const at = steps.indexOf(step);
  const back = () => setStep(step === "design" ? "content" : "what");
  const next = () => (step === "what" ? setStep("content") : toDesign());
  const contentLabel = picked.length || images.length ? `Continue with ${[picked.length && `${picked.length} product${picked.length > 1 ? "s" : ""}`, images.length && `${images.length} image${images.length > 1 ? "s" : ""}`].filter(Boolean).join(" and ")}` : "Continue with samples";

  const content = (compact?: boolean) => <WizardContent multi={multi} products={products} picked={picked} onPick={setPicked} q={q} onSearch={setQ} images={images} onImages={setImages} compact={compact} />;

  return (
    <div className="st-wizard" role="dialog" aria-modal="true" aria-label="Create">
      <header className="st-wizard__top">
        <a className="st-logo">
          VAST<b>CR</b>
        </a>
        <ol className="st-wizard__steps">
          {steps.map((s, i) => (
            <li key={s} data-state={s === step ? "current" : at > i ? "done" : "todo"}>
              {at > i ? (
                <button type="button" onClick={() => setStep(s)}>
                  <span>
                    <Check size={11} />
                  </span>
                  {STEP_LABEL[s]}
                </button>
              ) : (
                <>
                  <span>{i + 1}</span>
                  {STEP_LABEL[s]}
                </>
              )}
            </li>
          ))}
        </ol>
        <button className="st-btn st-btn--ghost st-icon-btn" onClick={onClose} aria-label="Close">
          <X />
        </button>
      </header>

      <main className={`st-wizard__body${step === "design" ? " st-wizard__body--wide" : ""}`}>
        {step === "what" && (
          <>
            <h1>What are you making?</h1>
            <div className="st-wcards">
              {WHATS.map((w) => {
                const Icon = w.icon;
                return (
                  <button key={w.key} className="st-wcard" aria-pressed={what === w.key} onClick={() => setWhat(w.key)} onDoubleClick={() => (setWhat(w.key), setStep("content"))}>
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

        {step === "content" && (
          <>
            <h1>What goes in it?</h1>
            <p className="st-wlead">Optional. Every design on the next step is shown with what you add here.</p>
            {content()}
          </>
        )}

        {step === "design" && brandLoaded && (
          <WizardDesign
            recipes={recipes}
            selectedId={recipeId}
            onSelect={setRecipeId}
            onCreate={(id) => void create(id)}
            thumb={thumb}
            selectedDoc={selectedDoc}
            picked={picked}
            name={name}
            title={title}
            onTitle={setTitle}
            brand={brand}
            onBrand={setBrand}
            saveBrand={saveBrand}
            onSaveBrand={setSaveBrand}
            above={
              preset && (
                <div className="st-wadd">
                  <button type="button" className="st-btn" aria-expanded={contentOpen} onClick={() => setContentOpen(!contentOpen)}>
                    {woo && <ShoppingBag size={14} />}
                    <Images size={14} />
                    {picked.length || images.length ? contentLabel.replace("Continue with", "Using") : woo ? "Add products / images" : "Add your images"}
                  </button>
                  {contentOpen && content(true)}
                </div>
              )
            }
          />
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
        {step === "design" ? (
          <button className="st-btn st-btn--primary st-btn--lg" disabled={busy || !recipeId} onClick={() => void create()}>
            {busy ? "Creating…" : "Create & open"} <ArrowRight />
          </button>
        ) : (
          <button className="st-btn st-btn--primary st-btn--lg" onClick={next}>
            {step === "content" ? contentLabel : "Continue"} <ArrowRight />
          </button>
        )}
      </footer>
    </div>
  );
}
