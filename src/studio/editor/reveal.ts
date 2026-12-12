/**
 * How far to scroll a container so an item shows, from the item's edges relative to the top of
 * the visible area. 0 when it already shows; an item taller than the area aligns to its top.
 */
export function revealDelta(top: number, bottom: number, viewHeight: number): number {
  if (top < 0) return top;
  if (bottom > viewHeight) return Math.min(bottom - viewHeight, top);
  return 0;
}
