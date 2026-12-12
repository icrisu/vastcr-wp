import type { VDocument, VLayer } from "../schema/document";

/** Padding around a product card's text, in ems (.vx-card__body in shared/stage.css). */
const PAD = { x: 1.2, y: 1.1 };

/** Height of a card without photo and title, in ems: the price alone, or the price and its link. */
const heightEm = (button: boolean) => (button ? 6.2 : 3.9);

/** Frame of a live price (a product card showing only text) whose words start exactly at x, y. */
export function priceFrame(x: number, y: number, w: number, size: number, button = false): [number, number, number, number] {
  return [Math.round(x - PAD.x * size), Math.round(y - PAD.y * size), Math.round(w + 2 * PAD.x * size), Math.round(heightEm(button) * size)];
}

/**
 * Lines live prices up with the text around them on the artboards adaptSceneToArtboard laid
 * out: it puts the card's box at the margin, so its words would start a little further in.
 */
export function alignPrices(doc: VDocument): void {
  const align = (layers: VLayer[]) => {
    for (const l of layers) {
      if (l.type !== "product-card" || l.show.image || l.show.title) continue;
      for (const o of Object.values(l.overrides ?? {})) {
        if (o.x === undefined || o.y === undefined || o.w === undefined) continue;
        const size = o.fontSize ?? l.style?.fontSize ?? 16;
        // Two thirds of the top padding: the gap above was made for the box, not for its words.
        const [x, , w, h] = priceFrame(o.x, 0, o.w, size, l.show.button);
        Object.assign(o, { x, y: Math.round(o.y - (PAD.y * size * 2) / 3), w, h });
      }
    }
  };
  for (const s of doc.scenes) align(s.layers);
}
