import type { VDocument, VProjectType, VPresentation } from "../schema/document";
import { DOC_SCHEMA } from "../schema/constants";
import { ARTBOARD_PRESETS } from "../core/responsive";
import { newId } from "../core/tree";

/** Sensible artboards and presentation per project type. */
export const PROJECT_TYPE_DEFAULTS: Record<VProjectType, { artboards: string[]; presentation: VPresentation; sceneDuration: number }> = {
  page: { artboards: ["desktop", "tablet", "mobile"], presentation: "scroll", sceneDuration: 4000 },
  slider: { artboards: ["desktop", "tablet", "mobile"], presentation: "slider", sceneDuration: 6000 },
  landing: { artboards: ["desktop", "tablet", "mobile"], presentation: "scroll", sceneDuration: 4000 },
  lookbook: { artboards: ["desktop", "tablet", "mobile"], presentation: "scroll", sceneDuration: 4000 },
  campaign: { artboards: ["desktop", "tablet", "mobile"], presentation: "scroll", sceneDuration: 5000 },
  interactive: { artboards: ["desktop", "tablet", "mobile"], presentation: "scroll", sceneDuration: 5000 },
  social: { artboards: ["square", "portrait", "story"], presentation: "single", sceneDuration: 6000 },
  product_ad: { artboards: ["portrait", "square", "story"], presentation: "video", sceneDuration: 5000 },
  video: { artboards: ["landscape", "square", "story"], presentation: "video", sceneDuration: 5000 },
};

/** A valid, empty project of the given type (one empty scene). */
export function createBlankDocument(type: VProjectType, title: string, id = newId("p")): VDocument {
  const d = PROJECT_TYPE_DEFAULTS[type];
  const artboards = d.artboards.map((key, i) => {
    const p = ARTBOARD_PRESETS[key];
    return {
      id: key,
      name: p.name,
      preset: key as VDocument["artboards"][number]["preset"],
      width: p.width,
      height: p.height,
      // Format variants (social/video) are separate canvases, not website breakpoints.
      ...(i > 0 && p.maxContainerWidth && d.presentation !== "video" && d.presentation !== "single" ? { maxContainerWidth: p.maxContainerWidth } : {}),
    };
  });
  return {
    schema: DOC_SCHEMA,
    id,
    type,
    meta: { title },
    artboards,
    scenes: [
      type === "page"
        ? { id: newId("s"), name: "Section 1", duration: d.sceneDuration, background: { type: "none" }, trigger: "enter", layers: [], layout: "flow", flow: { tag: "section", children: [] } }
        : { id: newId("s"), name: "Scene 1", duration: d.sceneDuration, background: { type: "solid", color: "#ffffff" }, trigger: "enter", layers: [] },
    ],
    assets: {},
    audio: { tracks: [] },
    settings: { presentation: d.presentation, autoplay: true, loop: true, controls: true, maxWidth: 0, reducedMotion: "respect" },
    fonts: [],
  };
}
