/** Safari has no CanvasRenderingContext2D.filter: blur is then approximated by down/up-scaling. */
export const CANVAS_FILTER = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;
