import { __ } from "@wordpress/i18n";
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
  products: [{ label: __("Made for your products", "vastcr"), test: (r) => !!r.wantsProduct }, { label: __("More designs (use your product photos)", "vastcr"), test: () => true }],
  entries: [{ label: __("Made for your entries", "vastcr"), test: (r) => !!r.wantsProduct }, { label: __("More designs (use your entry images)", "vastcr"), test: () => true }],
  images: [{ label: __("Made for your images", "vastcr"), test: (r) => !!r.wantsImages }, { label: __("More designs (use your images)", "vastcr"), test: () => true }],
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
              <b>{__("Blank canvas", "vastcr")}</b>
              <small>{__("Start empty, in your brand.", "vastcr")}</small>
            </button>
          }
        />
      </div>
      <aside className="st-wpanel" aria-label={__("Selected design", "vastcr")}>
        <div className="st-wpanel__stage">
          <LivePreview doc={selectedDoc} renderPagePreview={(doc) => <RecipePreview composed={doc} box={404} height={300} products={picked} />} />
        </div>
        <div className="st-wpanel__meta">
          <b>{selectedId === BLANK ? __("Blank canvas", "vastcr") : (selected?.name ?? __("Pick a design", "vastcr"))}</b>
          {selected && selectedId !== BLANK && (
            <small>
              {selected.description}
              {selected.wantsProduct && !focus && <> {__("Add products or entries to see your own.", "vastcr")}</>}
            </small>
          )}
        </div>
        <label className="st-label" htmlFor="st-wname">
          {__("Name", "vastcr")}
        </label>
        <input id="st-wname" className="st-input st-wpanel__name" placeholder={name} value={title} onChange={(e) => onTitle(e.target.value)} />
        <p className="st-label">{__("Brand", "vastcr")}</p>
        <BrandInline brand={brand} onChange={onBrand} save={saveBrand} onSave={onSaveBrand} />
        <p className="st-hint st-wpanel__tip">
          <Play size={11} /> {__("Hover a card to play it. Double click to create it right away.", "vastcr")}
        </p>
      </aside>
    </div>
  );
}
