import { memo, useMemo } from "react";
import type { VDocument } from "@vastcr/engine/core";
import { flowCss, renderFlowSection } from "@vastcr/engine/render";
import type { Product } from "../api";
import { boot } from "../bootstrap";
import { productView } from "../page/data";

/** Static preview of a composed flow page (Studio's flow renderer), scaled from 1280 px to `box`. */
export const RecipePreview = memo(function RecipePreview({ composed, box = 300, height = 210, products = [] }: { composed: VDocument; box?: number; height?: number; products?: Product[] }) {
  const W = 1280;
  const out = useMemo(() => {
    const scope = `vx-wiz-${box}${composed.id.replace(/[^a-z0-9]/gi, "")}`;
    const scenes = composed.scenes.slice(0, box > 300 ? 5 : 3);
    const product = (id: number) => productView(products.find((p) => p.id === id));
    const pageProductId = products[0]?.id;
    return { scope, css: flowCss(composed, scope, scenes), html: scenes.map((s) => renderFlowSection(s, { doc: composed, scope, product, pageProductId, site: { name: boot().siteName, tagline: "", url: boot().siteUrl } })).join("") };
  }, [composed, box, products]);
  return (
    <span className="st-wprev" style={{ height }} aria-hidden>
      <span className={`vx-root vx-page ${out.scope}`} style={{ width: W, transform: `scale(${box / W})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
        <style>{out.css}</style>
        <span style={{ display: "block" }} dangerouslySetInnerHTML={{ __html: out.html }} />
      </span>
    </span>
  );
});
