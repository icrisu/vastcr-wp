import { Check, Images, Search, Sparkles, X, ImageOff } from "lucide-react";
import type { VAsset } from "@vastcr/engine/core";
import type { Product } from "../api";
import { boot } from "../bootstrap";
import { pickMedia } from "../media";

/** Most products a design takes (sliders and lookbooks show up to nine). */
export const MAX_PRODUCTS = 9;

/**
 * Step 2 of the New wizard: what goes into the design. Products (WooCommerce) and the
 * user's own images, both optional; anything left empty is filled with sample content.
 */
export function WizardContent({
  multi,
  products,
  picked,
  onPick,
  q,
  onSearch,
  images,
  onImages,
  compact,
}: {
  /** Several products (sliders, lookbooks…) or exactly one (a landing page). */
  multi: boolean;
  products: Product[];
  picked: Product[];
  onPick: (list: Product[]) => void;
  q: string;
  onSearch: (q: string) => void;
  images: VAsset[];
  onImages: (list: VAsset[]) => void;
  /** Shown above the design gallery (opened from the Templates screen): smaller grid, no Cloud link. */
  compact?: boolean;
}) {
  const woo = boot().woocommerce;
  const toggle = (p: Product) => {
    const on = picked.some((x) => x.id === p.id);
    onPick(multi ? (on ? picked.filter((x) => x.id !== p.id) : [...picked, p].slice(0, MAX_PRODUCTS)) : on ? [] : [p]);
  };
  return (
    <div className={`st-wcontent${compact ? " st-wcontent--compact" : ""}${woo ? "" : " st-wcontent--nowoo"}`}>
      {woo && (
        <section className="st-wsource">
          <header className="st-wsource__head">
            <div>
              <h2>{multi ? "Products" : "Product"}</h2>
              <p>{multi ? `Pick up to ${MAX_PRODUCTS}. Photos, names and live prices flow into the design.` : "The page is built around it and the price stays live."}</p>
            </div>
            <label className="st-wsource__search">
              <Search size={14} />
              <input placeholder="Search products" value={q} onChange={(e) => onSearch(e.target.value)} aria-label="Search products" />
            </label>
          </header>
          {picked.length > 0 && (
            <ol className="st-wtray" aria-label="Picked products">
              {picked.map((p, i) => (
                <li key={p.id}>
                  {p.image ? <img src={p.image.src} alt="" /> : <span className="st-wtray__noimg"><ImageOff size={12} /></span>}
                  {multi && <b>{i + 1}</b>}
                  <span className="st-wtray__name">{p.title}</span>
                  <button type="button" aria-label={`Remove ${p.title}`} onClick={() => toggle(p)}>
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="st-wproducts">
            {products.map((p) => {
              const on = picked.some((x) => x.id === p.id);
              return (
                <button key={p.id} type="button" className="st-wproduct" aria-pressed={on} onClick={() => toggle(p)}>
                  {p.image ? (
                    <img src={p.image.src} alt="" />
                  ) : (
                    <span className="st-wproduct__noimg">
                      <ImageOff size={16} />
                      <small>No image</small>
                    </span>
                  )}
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
      <div className="st-wcontent__side">
        <section className="st-wsource">
          <header className="st-wsource__head">
            <div>
              <h2>Your images</h2>
              <p>Used first, before product photos. Leave empty to use the design's own art.</p>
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
              onClick={async () => {
                const list = await pickMedia({ type: "image", multiple: true, title: "Your images for the design" });
                if (list.length) onImages([...images, ...list.filter((a) => !images.some((x) => x.id === a.id))].slice(0, 12));
              }}
            >
              <Images size={15} /> {images.length ? "Add more" : "Choose images"}
            </button>
          ) : (
            <p className="st-hint">Ask an admin for upload rights to use your own images.</p>
          )}
        </section>
        {!compact && (
          <p className="st-wcontent__skip">
            Nothing to add yet? Just continue: every design comes with sample content you can replace later.
          </p>
        )}
        {!compact && boot().cloud.connected && (
          <a className="st-wcontent__cloud" href={`${boot().cloud.cloudUrl ?? boot().cloudUrl}/dashboard`} target="_blank" rel="noreferrer">
            <Sparkles size={14} /> Or describe it to your AI assistant in VASTCR Cloud
          </a>
        )}
      </div>
    </div>
  );
}
