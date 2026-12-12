/**
 * Messages between an embedded project (src/player/frame.ts) and the script on the other
 * website (src/embed/index.ts). The script's address has no version, so a website can run an
 * older copy than the frame: only add optional fields, never change the meaning of one.
 */
export type ToFrame =
  | { vastcr: 1; type: "hello" }
  /** The host's viewport: `top` is the iframe's top edge in it, `screen` the height "full screen" means. */
  | { vastcr: 1; type: "view"; top: number; height: number; screen: number };

export type ToHost =
  | { vastcr: 1; type: "ready" }
  | { vastcr: 1; type: "size"; height: number }
  /** Bring this offset inside the iframe to the top of the window (an #anchor link). */
  | { vastcr: 1; type: "scroll"; top: number };

const MAX = 200_000;

const number = (v: unknown, min: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= MAX;

const message = (data: unknown) => {
  const m = data as Record<string, unknown> | null;
  return typeof m === "object" && m !== null && m.vastcr === 1 ? m : null;
};

/** A valid message from the host, or null. */
export function toFrame(data: unknown): ToFrame | null {
  const m = message(data);
  if (m?.type === "hello") return { vastcr: 1, type: "hello" };
  if (m?.type === "view" && number(m.top, -MAX) && number(m.height, 1) && number(m.screen, 1)) return { vastcr: 1, type: "view", top: m.top as number, height: m.height as number, screen: m.screen as number };
  return null;
}

/** A valid message from a frame, or null. */
export function toHost(data: unknown): ToHost | null {
  const m = message(data);
  if (m?.type === "ready") return { vastcr: 1, type: "ready" };
  if (m?.type === "size" && number(m.height, 1)) return { vastcr: 1, type: "size", height: Math.ceil(m.height as number) };
  if (m?.type === "scroll" && number(m.top, 0)) return { vastcr: 1, type: "scroll", top: m.top as number };
  return null;
}

/** Origin of an embed's address, or null for any other iframe (ads and videos send messages too). */
export function embedOrigin(src: string): string | null {
  if (!/[?&]vastcr_embed=\d+/.test(src)) return null;
  try {
    return new URL(src).origin;
  } catch {
    return null;
  }
}
