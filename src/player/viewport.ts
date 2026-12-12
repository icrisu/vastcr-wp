/**
 * The part of the page the visitor sees. Normally the window. In an iframe as tall as its
 * content the window never scrolls, so the host website's script supplies the real one.
 *
 * Pass the instance to lazy chunks, never import it there: WordPress loads player.js with a
 * version and chunks import it without one, which gives them a second copy of the module.
 */
export class Viewport {
  private host: { top: number; height: number } | null = null;
  private subs: (() => void)[] = [];

  get height() {
    return this.host?.height ?? innerHeight;
  }
  /** Position of a getBoundingClientRect().top in the visible viewport. */
  y(top: number) {
    return top + (this.host?.top ?? 0);
  }
  setHost(top: number, height: number) {
    this.host = { top, height };
    this.subs.forEach((cb) => cb());
  }
  /** Runs `update` now and, at most once per frame, whenever the view moves. */
  watch(update: () => void) {
    let raf = 0;
    const on = () => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };
    this.subs.push(on);
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    update();
  }
}
