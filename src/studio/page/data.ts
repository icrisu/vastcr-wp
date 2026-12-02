import { create } from "zustand";
import type { ProductView } from "@vastcr/engine/render";
import { api, type Product, type ProjectSummary } from "../api";
import { boot } from "../bootstrap";

/** Live data the page editor previews with (products, embeddable projects). */
type PageData = {
  products: Map<number, Product>;
  projects: ProjectSummary[];
  loaded: boolean;
  load: () => Promise<void>;
  remember: (p: Product[]) => void;
};

export const usePageData = create<PageData>((set, get) => ({
  products: new Map(),
  projects: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    set({ loaded: true });
    const [prods, projs] = await Promise.all([
      boot().woocommerce ? api.products({ limit: 100 }).catch(() => ({ available: false, items: [] as Product[] })) : Promise.resolve({ available: false, items: [] as Product[] }),
      api.listProjects().catch(() => ({ items: [] as ProjectSummary[], total: 0 })),
    ]);
    get().remember(prods.items);
    set({ projects: projs.items.filter((p) => !p.isPage) });
  },
  remember: (items) => {
    const m = new Map(get().products);
    for (const p of items) m.set(p.id, p);
    set({ products: m });
  },
}));

export function productView(p: Product | undefined): ProductView | null {
  if (!p) return null;
  return {
    id: p.id,
    title: p.title,
    price: p.price,
    regularPrice: p.regularPrice,
    url: p.url,
    addToCartUrl: `${p.url}${p.url.includes("?") ? "&" : "?"}add-to-cart=${p.id}`,
    image: p.image ? { src: p.image.src, alt: p.image.alt, width: p.image.width, height: p.image.height } : null,
    shortDescription: p.shortDescription,
    sku: p.sku,
  };
}
