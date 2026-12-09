import { useEffect, useState } from "react";
import { Images, Sparkles, X } from "lucide-react";
import type { VAsset } from "@vastcr/engine/core";
import { api, type ContentType, type Entry, type Product } from "../api";
import { boot } from "../bootstrap";
import { pickMedia } from "../media";
import { ItemPicker } from "./ItemPicker";

/** Most products or entries a design takes (sliders and lookbooks show up to nine). */
export const MAX_PRODUCTS = 9;
/** Most images from the media library. */
export const MAX_IMAGES = 12;

/** Content-type dropdown value for WooCommerce products. */
export const WOO = "__woo";

/** Where a slider or lookbook starts from (chosen under the type on the first step). */
export type Source = "woo" | "entries" | "images" | "scratch";

/**
 * Content step of the New wizard.
 * - "combined": products (when WooCommerce is active) beside your images; landing pages,
 *   video & social, and the content panel above the gallery from the Templates screen.
 * - "woo" / "entries": one search picker, your images beside it as photo fallbacks.
 * - "images": the media library picker on its own.
 * Everything is optional: whatever is left empty is filled with sample content.
 */
export function WizardContent({
  mode,
  multi,
  picked,
  onPick,
  entryTypes,
  entryType,
  onEntryType,
  pickedEntries,
  onPickEntries,
  images,
  onImages,
  compact,
}: {
  mode: "combined" | Exclude<Source, "scratch">;
  /** Several items (sliders, lookbooks…) or exactly one (a landing page). */
  multi: boolean;
  picked: Product[];
  onPick: (list: Product[]) => void;
  entryTypes: ContentType[];
  entryType: string;
  onEntryType: (type: string) => void;
  pickedEntries: Entry[];
  onPickEntries: (list: Entry[]) => void;
  images: VAsset[];
  onImages: (list: VAsset[]) => void;
  /** Shown above the design gallery (opened from the Templates screen): smaller grid, no Cloud link. */
  compact?: boolean;
}) {
  const woo = boot().woocommerce;
  const showProducts = mode === "woo" || (mode === "combined" && woo);
  const main = showProducts ? <ProductPicker multi={multi} picked={picked} onPick={onPick} compact={compact} /> : mode === "entries" ? <EntryPicker types={entryTypes} type={entryType} onType={onEntryType} picked={pickedEntries} onPick={onPickEntries} products={picked} onProducts={onPick} compact={compact} /> : null;

  if (mode === "images") {
    return (
      <div className={`st-wcontent st-wcontent--single${compact ? " st-wcontent--compact" : ""}`}>
        <ImagesSection images={images} onImages={onImages} lead="Pick the photos for your design, in the order you want them. Each slide or look uses the next one." />
      </div>
    );
  }
  return (
    <div className={`st-wcontent${compact ? " st-wcontent--compact" : ""}${main ? "" : " st-wcontent--nowoo"}`}>
      {main}
      <div className="st-wcontent__side">
        <ImagesSection images={images} onImages={onImages} lead={main ? `Used first, before ${mode === "entries" && entryType !== WOO ? "entry" : "product"} photos. Leave empty to use those.` : "Leave empty to use the design's own art."} />
        {!compact && <p className="st-wcontent__skip">Nothing to add yet? Just continue: every design comes with sample content you can replace later.</p>}
        {!compact && boot().cloud.connected && (
          <a className="st-wcontent__cloud" href={`${boot().cloud.cloudUrl ?? boot().cloudUrl}/dashboard`} target="_blank" rel="noreferrer">
            <Sparkles size={14} /> Or describe it to your AI assistant in VASTCR Cloud
          </a>
        )}
      </div>
    </div>
  );
}

/** WooCommerce products, searched on the server, with category chips. */
function ProductPicker({ multi, picked, onPick, compact, head }: { multi: boolean; picked: Product[]; onPick: (list: Product[]) => void; compact?: boolean; head?: React.ReactNode }) {
  const [cats, setCats] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    api
      .productCategories()
      .then((list) => setCats(list.filter((c) => c.count > 0 && c.slug !== "uncategorized").sort((a, b) => b.count - a.count).slice(0, 8).map((c) => ({ value: c.slug, label: c.name }))))
      .catch(() => setCats([]));
  }, []);
  return (
    <ItemPicker<Product>
      fetchPage={(search, page, category) => api.products({ search, category, page, limit: compact ? 12 : 24 })}
      tile={(p) => ({ title: p.title, sub: p.price, src: p.image?.src })}
      picked={picked}
      onPick={onPick}
      multi={multi}
      max={multi ? MAX_PRODUCTS : 1}
      noun="products"
      title={multi ? "Products" : "Product"}
      hint={multi ? `Pick up to ${MAX_PRODUCTS}. Photos, names and live prices flow into the design.` : "The page is built around it and the price stays live."}
      filters={cats}
      compact={compact}
      head={head}
    />
  );
}

/**
 * Entries of one content type, chosen in a dropdown: WooCommerce products (when active),
 * posts and pages, then custom post types. One type at a time: switching clears the picks.
 */
function EntryPicker({ types, type, onType, picked, onPick, products, onProducts, compact }: { types: ContentType[]; type: string; onType: (t: string) => void; picked: Entry[]; onPick: (list: Entry[]) => void; products: Product[]; onProducts: (list: Product[]) => void; compact?: boolean }) {
  const woo = boot().woocommerce;
  const label = types.find((t) => t.name === type)?.label ?? "Entries";
  const core = types.filter((t) => t.name === "post" || t.name === "page");
  const custom = types.filter((t) => t.name !== "post" && t.name !== "page");
  const option = (t: ContentType) => (
    <option key={t.name} value={t.name}>
      {t.label} ({t.count})
    </option>
  );
  const head = (
    <div className="st-wtype">
      <select className="st-select" value={type} onChange={(e) => onType(e.target.value)} aria-label="Content type">
        {woo && (
          <optgroup label="Shop">
            <option value={WOO}>WooCommerce products</option>
          </optgroup>
        )}
        {core.length > 0 && <optgroup label="Content">{core.map(option)}</optgroup>}
        {custom.length > 0 && <optgroup label="Custom post types">{custom.map(option)}</optgroup>}
      </select>
      {(type === WOO ? products : picked).length > 0 && <small className="st-hint">Changing the type clears your picks.</small>}
    </div>
  );
  if (type === WOO) return <ProductPicker multi picked={products} onPick={onProducts} compact={compact} head={head} />;
  return (
    <ItemPicker<Entry>
      key={type}
      fetchPage={(search, page) => api.contentEntries({ type, search, page, limit: compact ? 12 : 24 })}
      tile={(e) => ({ title: e.title, sub: e.image ? `${1 + e.gallery.length} image${e.gallery.length ? "s" : ""}` : undefined, src: e.image?.src })}
      picked={picked}
      onPick={onPick}
      multi
      max={MAX_PRODUCTS}
      noun={label.toLowerCase()}
      title={label}
      hint={`Pick up to ${MAX_PRODUCTS}. Titles, images and links flow into the design: the featured image first, then image and gallery fields.`}
      resetKey={type}
      compact={compact}
      head={head}
    />
  );
}

function ImagesSection({ images, onImages, lead }: { images: VAsset[]; onImages: (list: VAsset[]) => void; lead: string }) {
  return (
    <section className="st-wsource">
      <header className="st-wsource__head">
        <div>
          <h2>Your images</h2>
          <p>{lead}</p>
        </div>
      </header>
      {images.length > 0 && (
        <ul className="st-wimages">
          {images.map((a) => (
            <li key={a.id}>
              <img src={a.src} alt="" />
              <button type="button" aria-label="Remove image" onClick={() => onImages(images.filter((x) => x.id !== a.id))}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {boot().user.canUpload ? (
        <button
          type="button"
          className="st-btn"
          disabled={images.length >= MAX_IMAGES}
          onClick={async () => {
            const list = await pickMedia({ type: "image", multiple: true, title: "Your images for the design" });
            if (list.length) onImages([...images, ...list.filter((a) => !images.some((x) => x.id === a.id))].slice(0, MAX_IMAGES));
          }}
        >
          <Images size={15} /> {images.length >= MAX_IMAGES ? `${MAX_IMAGES} images, the most a design takes` : images.length ? "Add more" : "Choose images"}
        </button>
      ) : (
        <p className="st-hint">Ask an admin for upload rights to use your own images.</p>
      )}
    </section>
  );
}
