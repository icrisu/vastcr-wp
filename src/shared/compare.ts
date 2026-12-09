/**
 * Before/after compare slider: pointer, touch and keyboard. Shared by the website player and
 * Studio's Preview. Expects the markup of app/Services/Renderer.php::effect() (`.vx-ba` box with a
 * `.vx-ba__handle`). Returns a cleanup that removes the listeners.
 */
export function wireCompare(host: HTMLElement): () => void {
  const box = host.classList.contains("vx-ba") ? host : host.querySelector<HTMLElement>(".vx-ba");
  const handle = box?.querySelector<HTMLElement>(".vx-ba__handle");
  if (!box || !handle) return () => undefined;
  let pos = parseFloat(getComputedStyle(box).getPropertyValue("--vx-ba")) || 50;
  const set = (v: number) => {
    pos = Math.max(0, Math.min(100, v));
    box.style.setProperty("--vx-ba", `${pos}%`);
    handle.setAttribute("aria-valuenow", String(Math.round(pos)));
  };
  const fromPointer = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    if (r.width > 0) set(((e.clientX - r.left) / r.width) * 100);
  };
  const down = (e: PointerEvent) => {
    box.setPointerCapture(e.pointerId);
    fromPointer(e);
    handle.focus({ preventScroll: true });
  };
  const move = (e: PointerEvent) => {
    if (box.hasPointerCapture(e.pointerId)) fromPointer(e);
  };
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    const next = { ArrowLeft: pos - step, ArrowDown: pos - step, ArrowRight: pos + step, ArrowUp: pos + step, Home: 0, End: 100 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation(); // keep slider arrow keys from changing slides
    set(next);
  };
  box.addEventListener("pointerdown", down);
  box.addEventListener("pointermove", move);
  handle.addEventListener("keydown", key);
  return () => {
    box.removeEventListener("pointerdown", down);
    box.removeEventListener("pointermove", move);
    handle.removeEventListener("keydown", key);
  };
}
