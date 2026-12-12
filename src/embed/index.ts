import { embedOrigin, toHost, type ToFrame } from "./protocol";

/**
 * Runs on the other website, next to the iframe. Gives every VASTCR iframe the exact height of
 * its design and tells it where it is in the window, which scroll-linked motion needs.
 * Frames are found through their messages, so iframes added later (React, page builders) work.
 */
function start() {
  const frames = new Set<HTMLIFrameElement>();
  let raf = 0;

  const view = (frame: HTMLIFrameElement) => {
    const origin = embedOrigin(frame.src);
    if (!origin) return;
    // Excludes the address bar of mobile browsers, so "full screen" does not jump while scrolling.
    const screen = document.compatMode === "CSS1Compat" ? document.documentElement.clientHeight : innerHeight;
    const msg: ToFrame = { vastcr: 1, type: "view", top: frame.getBoundingClientRect().top, height: innerHeight, screen };
    frame.contentWindow?.postMessage(msg, origin);
  };
  const update = () => {
    raf ||= requestAnimationFrame(() => {
      raf = 0;
      frames.forEach((f) => (f.isConnected ? view(f) : frames.delete(f)));
    });
  };

  addEventListener("message", (e) => {
    const msg = toHost(e.data);
    if (!msg) return;
    const frame = [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === e.source);
    if (!frame || embedOrigin(frame.src) !== e.origin) return;
    if (msg.type === "ready") {
      frames.add(frame);
      view(frame);
    } else if (msg.type === "size") {
      frame.style.setProperty("height", `${msg.height}px`, "important");
      update(); // Embeds below this one moved.
    } else {
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      scrollTo({ top: scrollY + frame.getBoundingClientRect().top + msg.top, behavior: smooth ? "smooth" : "auto" });
    }
  });
  // Capture: the page may scroll inside an element instead of the window.
  addEventListener("scroll", update, { passive: true, capture: true });
  addEventListener("resize", update);

  // Frames that loaded before this script sent "ready" to nobody: ask again. Carries no data.
  const hello: ToFrame = { vastcr: 1, type: "hello" };
  document.querySelectorAll("iframe").forEach((f) => embedOrigin(f.src) && f.contentWindow?.postMessage(hello, "*"));
}

// The code is pasted once per project, so the script can run several times on a page.
const w = window as Window & { vastcrEmbed?: 1 };
if (!w.vastcrEmbed) {
  w.vastcrEmbed = 1;
  start();
}
