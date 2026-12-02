import type { VDocument, VFill, VFlowNode, VNodeStyle } from "../schema/document";
import { isBox, resolveTokenValue, walkNodes } from "../core/flow";
import { contrastRatio as contrast, type Finding } from "./index";

type Add = (f: Omit<Finding, "id">) => void;

function solid(fill: VFill | undefined, doc: VDocument): string | null {
  if (!fill) return null;
  if (fill.type === "solid") return String(resolveTokenValue(fill.color, doc.tokens));
  if (fill.type === "gradient") return String(resolveTokenValue(fill.stops[Math.floor(fill.stops.length / 2)].color, doc.tokens));
  return null;
}

function px(v: unknown, doc: VDocument): number | null {
  const r = resolveTokenValue(v, doc.tokens);
  return typeof r === "number" ? r : null;
}

/**
 * Flow (page) checks: headings, alt text, contrast through tokens, dead CTAs, empty
 * content, stale countdowns and heavy images. Findings name the node (nodeId) so an
 * agent can fix them with updateNode / updateNodeStyle.
 */
export function analyzeFlow(doc: VDocument, add: Add, now = Date.now()): { nodes: number; hasCta: boolean } {
  let nodes = 0;
  let hasCta = false;
  const headings: { level: number; sceneId: string; nodeId: string }[] = [];
  const pageText = String(resolveTokenValue(doc.tokens?.color?.text ?? "#141414", doc.tokens));
  const pageBg = String(resolveTokenValue(doc.tokens?.color?.background ?? "#ffffff", doc.tokens));

  for (const scene of doc.scenes) {
    if (scene.layout !== "flow" || !scene.flow) continue;
    const sectionBg = solid(scene.flow.style?.background, doc) ?? pageBg;
    const sectionColor = scene.flow.style?.color ? String(resolveTokenValue(scene.flow.style.color, doc.tokens)) : pageText;
    if (!scene.flow.children.length) add({ severity: "info", category: "content", message: `Section “${scene.name}” is empty.`, sceneId: scene.id, fix: "Add content from the section library or delete it." });

    // Walk with inherited colour/background (CSS inheritance + nearest painted ancestor).
    const visit = (list: VFlowNode[], inherited: { color: string; bg: string; overImage: boolean }) => {
      for (const node of list) {
        nodes++;
        const st: VNodeStyle = node.style ?? {};
        const ownBg = solid(st.background, doc);
        const bgIsMedia = st.background?.type === "image" || st.background?.type === "video";
        const ctx = {
          color: st.color ? String(resolveTokenValue(st.color, doc.tokens)) : inherited.color,
          bg: ownBg ?? inherited.bg,
          overImage: ownBg ? false : bgIsMedia || inherited.overImage,
        };
        const where = { sceneId: scene.id, nodeId: node.id };
        const label = node.name ?? node.type;

        if (node.type === "text") {
          const m = /^h([1-6])$/.exec(node.tag);
          if (m) headings.push({ level: Number(m[1]), ...where });
          if (node.paragraphs.every((p) => p.runs.every((r) => !r.text.trim())) && !node.bind) {
            add({ severity: "warning", category: "content", message: `A ${node.tag} text block in “${scene.name}” is empty.`, ...where, fix: "Add copy or delete it." });
          }
          const size = px(st.fontSize, doc) ?? (m ? 32 : 17);
          const weight = st.fontWeight ?? (m ? 700 : 400);
          const large = size >= 24 || (size >= 19 && weight >= 700);
          const ratio = contrast(ctx.color, ctx.bg);
          if (!ctx.overImage && ratio !== null && ratio < (large ? 3 : 4.5)) {
            add({ severity: ratio < 2 ? "error" : "warning", category: "contrast", message: `Low contrast (${ratio.toFixed(2)}:1) for text in “${scene.name}”.`, ...where, fix: `Use a text colour with at least ${large ? "3" : "4.5"}:1 contrast against the background.` });
          }
        }
        if (node.type === "image") {
          const asset = node.assetId ? doc.assets[node.assetId] : undefined;
          if (!node.a11y?.decorative && !node.alt && !asset?.alt && !node.bind) {
            add({ severity: "warning", category: "accessibility", message: `An image in “${scene.name}” has no alternative text.`, ...where, fix: "Describe the image, or mark it decorative." });
          }
          if (asset?.width && asset.width > 2560) {
            add({ severity: "info", category: "assets", message: `An image in “${scene.name}” is ${asset.width}px wide; pages load faster with ≤ 2560px.`, ...where, fix: "Use a smaller image size from the media library." });
          }
        }
        if (node.type === "button") {
          hasCta = true;
          if ((node.href === "#" || !node.href) && !node.bind) {
            add({ severity: "warning", category: "content", message: `Button “${node.label}” in “${scene.name}” doesn't link anywhere.`, ...where, fix: "Set its link (a page, product, #section or URL)." });
          }
        }
        if (node.type === "product-card" || node.type === "add-to-cart" || node.type === "form" || node.type === "pricing" || node.link) hasCta = true;
        if (node.type === "countdown" && Date.parse(node.until) < now) {
          add({ severity: "warning", category: "content", message: `The countdown in “${scene.name}” has already ended.`, ...where, fix: "Set a future date or remove the countdown." });
        }
        if (isBox(node)) {
          if (!node.children.length) add({ severity: "info", category: "layout", message: `An empty ${node.type} (“${label}”) in “${scene.name}”.`, ...where, fix: "Add content or remove it." });
          visit(node.children, ctx);
        }
      }
    };
    visit(scene.flow.children, { color: sectionColor, bg: sectionBg, overImage: scene.flow.style?.background?.type === "image" || scene.flow.style?.background?.type === "video" });
  }

  if (nodes > 0) {
    const h1 = headings.filter((h) => h.level === 1);
    if (h1.length === 0) add({ severity: "warning", category: "accessibility", message: "The page has no H1 heading.", fix: "Make the main hero headline an H1." });
    if (h1.length > 1) add({ severity: "info", category: "accessibility", message: `The page has ${h1.length} H1 headings.`, sceneId: h1[1].sceneId, nodeId: h1[1].nodeId, fix: "Keep one H1; use H2 for section titles." });
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level > headings[i - 1].level + 1) {
        add({ severity: "info", category: "accessibility", message: `Heading level jumps from H${headings[i - 1].level} to H${headings[i].level}.`, sceneId: headings[i].sceneId, nodeId: headings[i].nodeId, fix: `Use H${headings[i - 1].level + 1} here.` });
      }
    }
  }
  return { nodes, hasCta };
}
