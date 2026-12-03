import { splitPlan, splitTokens, type SplitPlan, type VAnimation, type VLayer } from "@vastcr/engine/core";

/**
 * Splits the server-rendered text of a layer into word/letter units for split-text
 * motion. Units are numbered in document order with the engine's tokenizer, exactly like
 * Studio's StageView, so `plan.units[i]` is the motion of unit i everywhere.
 *
 * Accessibility: the split copy is aria-hidden and a visually hidden plain copy of each
 * text node is kept next to it, so screen readers read words, not letters.
 */
export function splitLayerText(box: HTMLElement, layerId: string, anims: VAnimation[]): { plan: SplitPlan; units: HTMLElement[] } | null {
  const text = box.querySelector<HTMLElement>(".vx-text");
  if (!text) return null;
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  const plan = splitPlan({ id: layerId, type: "text", animations: anims } as unknown as VLayer, nodes.map((n) => n.data));
  if (!plan) return null;

  const units: HTMLElement[] = [];
  for (const node of nodes) {
    const hidden = document.createElement("span");
    hidden.setAttribute("aria-hidden", "true");
    let word: HTMLElement | null = null;
    for (const tok of splitTokens(node.data, plan.by)) {
      if (!tok.unit) {
        word = null;
        hidden.append(tok.text);
        continue;
      }
      if (units.length >= plan.count) {
        (word ?? hidden).append(tok.text);
        continue;
      }
      const u = document.createElement("span");
      u.className = "vx-u";
      u.textContent = tok.text;
      units.push(u);
      if (plan.by === "chars") {
        if (!word) {
          word = document.createElement("span");
          word.className = "vx-w";
          hidden.append(word);
        }
        word.append(u);
      } else hidden.append(u);
    }
    const sr = document.createElement("span");
    sr.className = "vx-sr";
    sr.textContent = node.data;
    node.replaceWith(sr, hidden);
  }
  return { plan, units };
}
