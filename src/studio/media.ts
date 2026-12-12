import { __ } from "@wordpress/i18n";
import type { VAsset } from "@vastcr/engine/core";

type WpAttachment = { id: number; url: string; width?: number; height?: number; mime?: string; type?: string; alt?: string; title?: string; fileLength?: string; sizes?: Record<string, { url: string; width: number; height: number }> };
type WpMediaFrame = { on: (ev: string, cb: () => void) => void; open: () => void; state: () => { get: (k: string) => { toJSON: () => WpAttachment[] } } };
declare global {
  interface Window {
    wp?: { media?: (opts: Record<string, unknown>) => WpMediaFrame };
  }
}

/** Opens the WordPress Media Library and resolves with VASTCR assets. */
export function pickMedia(opts: { type?: "image" | "video" | "audio"; multiple?: boolean; title?: string } = {}): Promise<VAsset[]> {
  return new Promise((resolve) => {
    if (!window.wp?.media) {
      resolve([]);
      return;
    }
    const frame = window.wp.media({
      title: opts.title ?? __("Choose media", "vastcr"),
      multiple: opts.multiple ?? false,
      library: opts.type ? { type: opts.type } : undefined,
      button: { text: __("Use in VASTCR", "vastcr") },
    });
    frame.on("select", () => {
      const items = frame.state().get("selection").toJSON();
      resolve(items.map(attachmentToAsset));
    });
    frame.on("close", () => setTimeout(() => resolve([]), 50));
    frame.open();
  });
}

export function attachmentToAsset(a: WpAttachment): VAsset {
  const kind = a.type === "video" ? "video" : a.type === "audio" ? "audio" : a.mime === "image/svg+xml" ? "svg" : "image";
  return {
    id: `wp${a.id}`,
    kind,
    src: a.url,
    wpId: a.id,
    mime: a.mime,
    ...(a.width ? { width: a.width } : {}),
    ...(a.height ? { height: a.height } : {}),
    ...(a.alt ? { alt: a.alt.slice(0, 500) } : {}),
  };
}

export function productImageAsset(img: { wpId: number; src: string; width: number; height: number; alt: string }): VAsset {
  return { id: `wp${img.wpId}`, kind: "image", src: img.src, wpId: img.wpId, width: img.width, height: img.height, ...(img.alt ? { alt: img.alt } : {}) };
}
