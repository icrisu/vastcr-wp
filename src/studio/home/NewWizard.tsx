import { __, _n, sprintf } from "@wordpress/i18n";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, PanelsTopLeft, BookOpen, GalleryHorizontalEnd, Clapperboard, X, ShoppingBag, Images, Files, FilePlus2 } from "lucide-react";
import type { VAsset, VBrand, VDocument, VProjectType } from "@vastcr/engine/core";
import { RECIPES, composeFromRecipe, createBlankDocument, type CatalogProduct, type TemplateRecipe } from "@vastcr/engine/build";
import { api, ApiError, type ContentType, type Entry, type Product } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { PROJECT_TYPES } from "../projectTypes";
import { WOO, WizardContent, type Source } from "./WizardContent";
import { BLANK, WizardDesign, type Focus } from "./WizardDesign";

type What = "page" | "lookbook" | "slider" | "other";
type Step = "what" | "content" | "design";

const WHATS: { key: What; name: string; desc: string; icon: typeof PanelsTopLeft }[] = [
  { key: "page", name: __("Landing page", "vastcr"), desc: __("A real page with its own URL: sections, products, forms, A/B tests.", "vastcr"), icon: PanelsTopLeft },
  { key: "lookbook", name: __("Lookbook", "vastcr"), desc: __("An editorial, shoppable scroll story.", "vastcr"), icon: BookOpen },
  { key: "slider", name: __("Slider or hero", "vastcr"), desc: __("Animated heroes, sliders and carousels to embed anywhere.", "vastcr"), icon: GalleryHorizontalEnd },
  { key: "other", name: __("Video & social", "vastcr"), desc: __("Posts, stories, ads and short videos.", "vastcr"), icon: Clapperboard },
];

/** Which gallery formats belong to each "What" choice. */
const FORMATS_FOR: Record<What, string[]> = { page: ["page", "onepage"], lookbook: ["lookbook"], slider: ["hero", "slider", "carousel"], other: ["social", "ad", "video"] };

const STEP_LABEL: Record<Step, string> = { what: __("What", "vastcr"), content: __("Content", "vastcr"), design: __("Design", "vastcr") };
const SOURCE_STEP: Record<Source, string> = { woo: __("Products", "vastcr"), entries: __("Entries", "vastcr"), images: __("Images", "vastcr"), scratch: __("Content", "vastcr") };

/** Whole sentences per choice: a name dropped into a sentence does not translate well. */
const WHAT_TEXT: Record<What, { untitled: string; empty: string; create: string }> = {
  page: { untitled: __("Untitled landing page", "vastcr"), empty: __("An empty landing page in your brand. Build it your way.", "vastcr"), create: __("Create blank landing page", "vastcr") },
  lookbook: { untitled: __("Untitled lookbook", "vastcr"), empty: __("An empty lookbook in your brand. Build it your way.", "vastcr"), create: __("Create blank lookbook", "vastcr") },
  slider: { untitled: __("Untitled slider", "vastcr"), empty: __("An empty slider in your brand. Build it your way.", "vastcr"), create: __("Create blank slider", "vastcr") },
  other: { untitled: __("Untitled video or social post", "vastcr"), empty: __("An empty video or social post in your brand. Build it your way.", "vastcr"), create: __("Create blank video or social post", "vastcr") },
};

/** Types that start from a source (Woo products, entries, your images or scratch). */
const SOURCED: What[] = ["slider", "lookbook"];
const storedSource = (w: What): Source | null => {
  try {
    const v = window.localStorage.getItem(`vastcr.wizard.source.${w}`);
    return v === "woo" || v === "entries" || v === "images" || v === "scratch" ? v : null;
  } catch {
    return null;
  }
};
const DEFAULT_BRAND: VBrand = { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } };

/** Template id from "#/new?template=<id>" (the Templates screen links here). */
function templateFromHash(): string | null {
  const m = /[?&]template=([a-z0-9-]+)/i.exec(window.location.hash);
  return m ? m[1] : null;
}

function toCatalog(p: Product): CatalogProduct {
  return { id: p.id, sku: p.sku, title: p.title, url: p.url, price: p.price, regularPrice: p.regularPrice, shortDescription: p.shortDescription, image: p.image };
}

function entryToCatalog(e: Entry): CatalogProduct {
  return { id: e.id, kind: "entry", title: e.title, url: e.url, price: "", shortDescription: e.excerpt, image: e.image, gallery: e.gallery };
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
  const [picked, setPicked] = useState<Product[]>([]);
  const [source, setSourceState] = useState<Source>(() => (woo ? "woo" : "images"));
  const [entryTypes, setEntryTypes] = useState<ContentType[] | null>(null);
  const [entryType, setEntryType] = useState("");
  const [pickedEntries, setPickedEntries] = useState<Entry[]>([]);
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
    api
      .contentTypes()
      .then((list) => {
        setEntryTypes(list);
        // Custom types first: posts and pages, then WooCommerce products, are the fallback.
        setEntryType((list.find((t) => t.name !== "post" && t.name !== "page") ?? list[0])?.name ?? (woo ? WOO : ""));
      })
      .catch(() => setEntryTypes([]));
  }, []);

  const sourced = SOURCED.includes(what);
  /** Whether a source can be chosen on this site. */
  const usable = (s: Source) => (s === "woo" ? woo : s === "entries" ? woo || !!entryTypes?.length : true);
  const setSource = (s: Source) => {
    if (!usable(s)) return;
    setSourceState(s);
    try {
      window.localStorage.setItem(`vastcr.wizard.source.${what}`, s);
    } catch {
      // Private mode: the choice is just not remembered.
    }
  };
  // Each type remembers its last source; fall back when it is not available here
  // (entries are accepted while the post types are still loading, checked below).
  useEffect(() => {
    if (!sourced) return;
    const s = storedSource(what);
    setSourceState(s && (usable(s) || (s === "entries" && entryTypes === null)) ? s : woo ? "woo" : "images");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what]);
  useEffect(() => {
    if (entryTypes && !entryTypes.length && !woo && source === "entries") setSourceState("images");
  }, [entryTypes, source, woo]);
  /** The content step a sourced type shows; landing pages and video & social keep the combined one. */
  const mode = sourced && source !== "scratch" ? source : "combined";
  const scratch = sourced && source === "scratch";

  const multi = what !== "page";
  // A landing page takes one product: keep the first when switching to it.
  useEffect(() => {
    if (!multi && picked.length > 1) setPicked(picked.slice(0, 1));
  }, [multi, picked]);

  // The blank page is the "Blank canvas" card, not a gallery template.
  const recipes = useMemo(() => RECIPES.filter((r) => FORMATS_FOR[what].includes(r.format) && r.id !== "page-blank"), [what]);
  const name = title.trim() || (picked[0] && what === "page" ? picked[0].title : WHAT_TEXT[what].untitled);
  const placeholderBase = `${boot().assetsUrl}templates/`;
  /** The entries step browsing WooCommerce products (from the content-type dropdown). */
  const entryProducts = mode === "entries" && entryType === WOO;
  const catalog = useMemo(() => (mode === "entries" && !entryProducts ? pickedEntries.map(entryToCatalog) : mode === "images" ? [] : picked.map(toCatalog)), [mode, entryProducts, picked, pickedEntries]);
  /** One content type at a time: switching the dropdown clears what was picked. */
  const changeEntryType = (t: string) => {
    if (t === entryType) return;
    setEntryType(t);
    setPickedEntries([]);
    setPicked([]);
  };
  /** Content images: none in "your images" mode with nothing picked is fine, samples fill in. */
  const focus: Focus = mode === "images" ? (images.length ? "images" : null) : catalog.length ? (mode === "entries" && !entryProducts ? "entries" : "products") : null;
  /** Designs made for the content at hand. */
  const fits = (r: TemplateRecipe) => (focus === "images" ? !!r.wantsImages : focus ? !!r.wantsProduct : true);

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

  /** First design to show selected: one made for the content at hand, else the most popular. */
  const firstPick = (list: TemplateRecipe[]) => (focus ? list.find((r) => fits(r) && r.popular) ?? list.find(fits) : undefined) ?? list.find((r) => r.popular) ?? list[0];
  const toDesign = () => {
    const current = recipes.find((r) => r.id === recipeId);
    if (recipeId !== BLANK && (!current || (focus && !fits(current) && !preset))) setRecipeId(firstPick(recipes)?.id ?? BLANK);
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
        if (!c) throw new Error(__("Choose a design", "vastcr"));
        doc = c.doc;
        productId = c.pageProductId;
      }
      const project = await api.createProject(doc);
      if (doc.type === "page" && productId) await api.savePageSettings(project.id, { productId }).catch(() => undefined);
      navigate(`/project/${project.id}`);
    } catch (e) {
      // The server lists what it rejected (JSON pointer + reason): keep it for bug reports.
      if (e instanceof ApiError && e.data?.issues) console.warn("[VASTCR] Create rejected:", e.data.issues);
      notify("error", (e as Error).message);
      setBusy(false);
    }
  };

  const label = (s: Step) => (s === "content" && sourced ? SOURCE_STEP[source] : STEP_LABEL[s]);
  const steps: Step[] = scratch ? ["what"] : ["what", "content", "design"];
  const at = steps.indexOf(step);
  const back = () => setStep(step === "design" ? "content" : "what");
  const next = () => (scratch ? void create(BLANK) : step === "what" ? setStep("content") : toDesign());
  /** What was picked, in words ("3 products and 1 image"); empty when nothing was. */
  const pickedText = (() => {
    const parts: string[] = [];
    if (mode === "entries" && !entryProducts) {
      if (pickedEntries.length) parts.push(sprintf(_n("%d entry", "%d entries", pickedEntries.length, "vastcr"), pickedEntries.length));
    } else if (mode !== "images" && picked.length) parts.push(sprintf(_n("%d product", "%d products", picked.length, "vastcr"), picked.length));
    if (images.length) parts.push(sprintf(_n("%d image", "%d images", images.length, "vastcr"), images.length));
    return parts.length > 1 ? sprintf(__("%1$s and %2$s", "vastcr"), parts[0], parts[1]) : (parts[0] ?? "");
  })();
  const contentLabel = pickedText ? sprintf(__("Continue with %s", "vastcr"), pickedText) : __("Continue with samples", "vastcr");

  const content = (compact?: boolean) => (
    <WizardContent
      mode={mode}
      multi={multi}
      picked={picked}
      onPick={setPicked}
      entryTypes={entryTypes ?? []}
      entryType={entryType}
      onEntryType={changeEntryType}
      pickedEntries={pickedEntries}
      onPickEntries={setPickedEntries}
      images={images}
      onImages={setImages}
      compact={compact}
    />
  );
  const SOURCES: { key: Source; name: string; desc: string; off?: React.ReactNode; icon: typeof PanelsTopLeft }[] = [
    {
      key: "woo",
      name: __("WooCommerce products", "vastcr"),
      desc: __("Search your shop and pick products. Photos, names and live prices flow in.", "vastcr"),
      icon: ShoppingBag,
      off: !woo && (
        <>
          {__("WooCommerce is not installed or activated.", "vastcr")}
          {boot().user.canManage && (
            <>
              {" "}
              <a href={`${boot().adminUrl}plugin-install.php?s=woocommerce&tab=search&type=term`} onClick={(e) => e.stopPropagation()}>
                {__("Get WooCommerce", "vastcr")}
              </a>
            </>
          )}
        </>
      ),
    },
    {
      key: "entries",
      name: __("Posts & custom post types", "vastcr"),
      desc: woo ? __("Posts, pages, custom post types or shop products, with their featured image and image fields.", "vastcr") : __("Portfolios, trips, events, recipes… with their featured image and image fields.", "vastcr"),
      icon: Files,
      off: !woo && entryTypes !== null && !entryTypes.length && __("No post types with published entries yet.", "vastcr"),
    },
    { key: "images", name: __("Your images", "vastcr"), desc: __("Upload photos or pick them from the media library.", "vastcr"), icon: Images },
    { key: "scratch", name: __("Start from scratch", "vastcr"), desc: WHAT_TEXT[what].empty, icon: FilePlus2 },
  ];

  return (
    <div className="st-wizard" role="dialog" aria-modal="true" aria-label={__("Create", "vastcr")}>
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
                  {label(s)}
                </button>
              ) : (
                <>
                  <span>{i + 1}</span>
                  {label(s)}
                </>
              )}
            </li>
          ))}
        </ol>
        <button className="st-btn st-btn--ghost st-icon-btn" onClick={onClose} aria-label={__("Close", "vastcr")}>
          <X />
        </button>
      </header>

      <main className={`st-wizard__body${step === "design" ? " st-wizard__body--wide" : ""}`}>
        {step === "what" && (
          <>
            <h1>{__("What are you making?", "vastcr")}</h1>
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
              <div className="st-types st-wsub">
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
            {sourced && (
              <div className="st-wsub">
                <h2 className="st-wsub__title">{__("Start from", "vastcr")}</h2>
                <div className="st-types st-types--sources">
                  {SOURCES.map((s) => {
                    const Icon = s.icon;
                    const off = !!s.off;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        className="st-type"
                        aria-pressed={!off && source === s.key}
                        aria-disabled={off || undefined}
                        onClick={() => setSource(s.key)}
                        onDoubleClick={() => !off && (setSource(s.key), s.key === "scratch" ? void create(BLANK) : setStep("content"))}
                      >
                        <span className="st-type__icon">
                          <Icon />
                        </span>
                        <span className="st-type__name">{s.name}</span>
                        <span className="st-type__desc">{s.desc}</span>
                        {off && <span className="st-type__off">{s.off}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {step === "content" && (
          <>
            <h1>{mode === "woo" ? __("Which products?", "vastcr") : mode === "entries" ? __("Which entries?", "vastcr") : mode === "images" ? __("Which images?", "vastcr") : __("What goes in it?", "vastcr")}</h1>
            <p className="st-wlead">{__("Optional. Every design on the next step is shown with what you add here.", "vastcr")}</p>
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
            picked={mode === "combined" ? picked : []}
            focus={focus}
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
                    {pickedText ? sprintf(__("Using %s", "vastcr"), pickedText) : woo ? __("Add products / images", "vastcr") : __("Add your content", "vastcr")}
                  </button>
                  {contentOpen && sourced && (
                    <div className="st-wchips st-wchips--tabs" role="tablist" aria-label={__("Content", "vastcr")}>
                      {(["woo", "entries", "images"] as Source[]).filter(usable).map((s) => (
                        <button key={s} type="button" role="tab" aria-selected={source === s} aria-pressed={source === s} onClick={() => setSource(s)}>
                          {SOURCE_STEP[s]}
                        </button>
                      ))}
                    </div>
                  )}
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
            <ArrowLeft /> {__("Back", "vastcr")}
          </button>
        ) : (
          <span />
        )}
        {step === "design" ? (
          <button className="st-btn st-btn--primary st-btn--lg" disabled={busy || !recipeId} onClick={() => void create()}>
            {busy ? __("Creating…", "vastcr") : __("Create & open", "vastcr")} <ArrowRight />
          </button>
        ) : (
          <button className="st-btn st-btn--primary st-btn--lg" disabled={busy} onClick={next}>
            {scratch ? (busy ? __("Creating…", "vastcr") : WHAT_TEXT[what].create) : step === "content" ? contentLabel : __("Continue", "vastcr")} <ArrowRight />
          </button>
        )}
      </footer>
    </div>
  );
}
