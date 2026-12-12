/** WordPress's own packages, provided by the page at runtime (see vite.config.ts). */
declare module "@wordpress/element" {
  import type { ReactElement, ReactNode } from "react";
  /** Puts elements into a translated sentence: `<b>…</b>` and `<icon/>` in the text map to `{ b, icon }`. */
  export function createInterpolateElement(text: string, map: Record<string, ReactElement>): ReactNode;
}
