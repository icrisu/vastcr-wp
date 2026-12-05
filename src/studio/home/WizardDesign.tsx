import { useMemo } from "react";
import { FilePlus2, Play } from "lucide-react";
import type { VBrand, VDocument } from "@vastcr/engine/core";
import type { TemplateRecipe } from "@vastcr/engine/build";
import { LivePreview, TemplateGallery } from "./TemplateGallery";
import { BrandInline } from "./BrandInline";
import { RecipePreview } from "./RecipePreview";
import type { Product } from "../api";

/** What the picked content is, so designs made for it come first. */
export type Focus = "products" | "entries" | "images" | null;

const GROUPS: Record<NonNullable<Focus>, { label: string; test: (r: TemplateRecipe) => boolean }[]> = {
  products: [{ label: "Made for your products", test: (r) => !!r.wantsProduct }, { label: "More designs (use your product photos)", test: () => true }],
  entries: [{ label: "Made for your entries", test: (r) => !!r.wantsProduct }, { label: "More designs (use your entry images)", test: () => true }],
  images: [{ label: "Made for your images", test: (r) => !!r.wantsImages }, { label: "More designs (use your images)", test: () => true }],
};

/** Id of the "Blank canvas" choice in the design step (a page uses the page-blank recipe). */
export const BLANK = "__blank";

/**
 * Step 3 of the New wizard: every design rendered with the user's content and brand on the
 * left; the chosen one playing large on the right, with its name, brand and Create.
 */
export function WizardDesign({
  recipes,
  selectedId,
  onSelect,
  onCreate,
  thumb,
  selectedDoc,
  picked,
  focus,
  name,
  title,
  onTitle,
  brand,
  onBrand,
  saveBrand,
  onSaveBrand,
  above,
}: {
  recipes: TemplateRecipe[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Creates the project now (double click on a card; the footer has the Create button). */
  onCreate: (id?: string) => void;
  /** Gallery thumbnail document of a recipe (cached, built with a deferred brand). */
  thumb: (r: TemplateRecipe) => VDocument | null;
  /** The selected design, composed with the live brand and name. Null for a blank canvas. */
  selectedDoc: VDocument | null;
  /** Picked products, for page previews (empty for other content). */
  picked: Product[];
  focus: Focus;
  name: string;
  title: string;
  onTitle: (t: string) => void;
  brand: VBrand;
  onBrand: (b: VBrand) => void;
  saveBrand: boolean;
  onSaveBrand: (on: boolean) => void;
  /** Shown above the gallery (the content picker when arriving from the Templates screen). */
  above?: React.ReactNode;
}) {
  const groups = useMemo(() => (focus ? GROUPS[focus] : undefined), [focus]);
  const pagePreview = (doc: VDocument) => <RecipePreview composed={doc} products={picked} />;
  const selected = recipes.find((r) => r.id === selectedId);
  return (
    <div className="st-wdesign">
      <div className="st-wdesign__gallery">
        {above}
        <TemplateGallery
          layout="panel"
          facets={["format"]}
          recipes={recipes}
          selectedId={selectedId}
          onSelect={onSelect}
          onUse={(id) => onCreate(id)}
          compose={thumb}
          renderPagePreview={pagePreview}
          groups={groups}
          leading={
            <button type="button" className="st-tcard st-tcard--blank" aria-selected={selectedId === BLANK} onClick={() => onSelect(BLANK)} onDoubleClick={() => onCreate(BLANK)}>
              <FilePlus2 size={22} />
              <b>Blank canvas</b>
              <small>Start empty, in your brand.</small>
            </button>
          }
        />
      </div>
      <aside className="st-wpanel" aria-label="Selected design">
        <div className="st-wpanel__stage">
          <LivePreview doc={selectedDoc} renderPagePreview={(doc) => <RecipePreview composed={doc} box={404} height={300} products={picked} />} />
        </div>
        <div className="st-wpanel__meta">
          <b>{selectedId === BLANK ? "Blank canvas" : (selected?.name ?? "Pick a design")}</b>
          {selected && selectedId !== BLANK && (
            <small>
              {selected.description}
              {selected.wantsProduct && !focus && " Add products or entries to see your own."}
            </small>
          )}
        </div>
        <label className="st-label" htmlFor="st-wname">
          Name
        </label>
        <input id="st-wname" className="st-input st-wpanel__name" placeholder={name} value={title} onChange={(e) => onTitle(e.target.value)} />
        <p className="st-label">Brand</p>
        <BrandInline brand={brand} onChange={onBrand} save={saveBrand} onSave={onSaveBrand} />
        <p className="st-hint st-wpanel__tip">
          <Play size={11} /> Hover a card to play it. Double click to create it right away.
        </p>
      </aside>
    </div>
  );
}
