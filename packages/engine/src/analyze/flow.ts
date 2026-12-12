import { __, _n, sprintf } from "../i18n";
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
    if (!scene.flow.children.length) add({ severity: "info", category: "content", message: sprintf(__("Section “%s” is empty.", "vastcr"), scene.name), sceneId: scene.id, fix: __("Add content from the section library or delete it.", "vastcr") });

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
            add({ severity: "warning", category: "content", message: sprintf(__("A %1$s text block in “%2$s” is empty.", "vastcr"), node.tag, scene.name), ...where, fix: __("Add copy or delete it.", "vastcr") });
          }
          const size = px(st.fontSize, doc) ?? (m ? 32 : 17);
          const weight = st.fontWeight ?? (m ? 700 : 400);
          const large = size >= 24 || (size >= 19 && weight >= 700);
          const ratio = contrast(ctx.color, ctx.bg);
          if (!ctx.overImage && ratio !== null && ratio < (large ? 3 : 4.5)) {
            add({ severity: ratio < 2 ? "error" : "warning", category: "contrast", message: sprintf(__("Low contrast (%1$s:1) for text in “%2$s”.", "vastcr"), ratio.toFixed(2), scene.name), ...where, fix: sprintf(__("Use a text colour with at least %s:1 contrast against the background.", "vastcr"), large ? "3" : "4.5") });
          }
        }
        if (node.type === "image") {
          const asset = node.assetId ? doc.assets[node.assetId] : undefined;
          if (!node.a11y?.decorative && !node.alt && !asset?.alt && !node.bind) {
            add({ severity: "warning", category: "accessibility", message: sprintf(__("An image in “%s” has no alternative text.", "vastcr"), scene.name), ...where, fix: __("Describe the image, or mark it decorative.", "vastcr") });
          }
          if (asset?.width && asset.width > 2560) {
            add({ severity: "info", category: "assets", message: sprintf(__("An image in “%1$s” is %2$spx wide; pages load faster with ≤ 2560px.", "vastcr"), scene.name, asset.width), ...where, fix: __("Use a smaller image size from the media library.", "vastcr") });
          }
        }
        if (node.type === "button") {
          hasCta = true;
          if ((node.href === "#" || !node.href) && !node.bind) {
            add({ severity: "warning", category: "content", message: sprintf(__("Button “%1$s” in “%2$s” doesn't link anywhere.", "vastcr"), node.label, scene.name), ...where, fix: __("Set its link (a page, product, #section or URL).", "vastcr") });
          }
        }
        if (node.type === "product-card" || node.type === "add-to-cart" || node.type === "form" || node.type === "pricing" || node.link) hasCta = true;
        if (node.type === "countdown" && Date.parse(node.until) < now) {
          add({ severity: "warning", category: "content", message: sprintf(__("The countdown in “%s” has already ended.", "vastcr"), scene.name), ...where, fix: __("Set a future date or remove the countdown.", "vastcr") });
        }
        if (isBox(node)) {
          if (!node.children.length) add({ severity: "info", category: "layout", message: sprintf(__("An empty %1$s (“%2$s”) in “%3$s”.", "vastcr"), node.type, label, scene.name), ...where, fix: __("Add content or remove it.", "vastcr") });
          visit(node.children, ctx);
        }
      }
    };
    visit(scene.flow.children, { color: sectionColor, bg: sectionBg, overImage: scene.flow.style?.background?.type === "image" || scene.flow.style?.background?.type === "video" });
  }

  if (nodes > 0) {
    const h1 = headings.filter((h) => h.level === 1);
    if (h1.length === 0) add({ severity: "warning", category: "accessibility", message: __("The page has no H1 heading.", "vastcr"), fix: __("Make the main hero headline an H1.", "vastcr") });
    if (h1.length > 1) add({ severity: "info", category: "accessibility", message: sprintf(_n("The page has %d H1 heading.", "The page has %d H1 headings.", h1.length, "vastcr"), h1.length), sceneId: h1[1].sceneId, nodeId: h1[1].nodeId, fix: __("Keep one H1; use H2 for section titles.", "vastcr") });
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level > headings[i - 1].level + 1) {
        add({ severity: "info", category: "accessibility", message: sprintf(__("Heading level jumps from H%1$s to H%2$s.", "vastcr"), headings[i - 1].level, headings[i].level), sceneId: headings[i].sceneId, nodeId: headings[i].nodeId, fix: sprintf(__("Use H%s here.", "vastcr"), headings[i - 1].level + 1) });
      }
    }
  }
  return { nodes, hasCta };
}
