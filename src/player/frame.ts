import { toFrame, type ToHost } from "../embed/protocol";
import type { Viewport } from "./viewport";

/** A project inside an iframe on another website (templates/embed.php). */
export function startFrame(viewport: Viewport) {
  const html = document.documentElement;
  // The host is unknown until it answers. Nothing here is private: a height and a scroll offset.
  const send = (m: ToHost) => parent.postMessage(m, "*");
  let connected = false;
  let sent = 0;
  const measure = () => {
    const height = document.body.getBoundingClientRect().height;
    if (height <= 0 || height === sent) return;
    sent = height;
    send({ vastcr: 1, type: "size", height });
  };

  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const msg = toFrame(e.data);
    if (!msg) return;
    if (msg.type === "hello") return send({ vastcr: 1, type: "ready" });
    // Before the first measurement: 100svh is the iframe's own height, which would grow forever.
    html.style.setProperty("--vx-screen", `${msg.screen}px`);
    viewport.setHost(msg.top, msg.height);
    // Chrome pauses observers in iframes that are off screen, but still delivers messages.
    if (connected) return measure();
    connected = true;
    // The host now follows our height, so a scrollbar could only flash while it catches up.
    html.style.overflow = "hidden";
    new ResizeObserver(measure).observe(document.body);
    measure();
  });

  // <base target="_top"> would open "#section" links as a new address in the whole window.
  document.addEventListener("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link || e.defaultPrevented) return;
    e.preventDefault();
    const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!target) return;
    if (connected) send({ vastcr: 1, type: "scroll", top: Math.max(0, target.getBoundingClientRect().top) });
    else target.scrollIntoView();
  });

  if (parent !== window) send({ vastcr: 1, type: "ready" });
}
