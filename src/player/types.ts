import type { VAnimation, VAudioTrack, VDocument, VFlowMotion, VTransition } from "@vastcr/engine/core";

/** Motion payload printed by app/Services/Renderer.php (no text, no content). */
export type Payload = {
  v: 1;
  base: number;
  settings: VDocument["settings"];
  scenes: { id: string; duration: number; trigger: "enter" | "scroll"; transition: VTransition | null; layers: { id: string; a: VAnimation[]; parallax?: number }[] }[];
  audio: (VAudioTrack & { src: string })[];
  /** Entrance motion of flow (page) nodes. */
  flow?: { id: string; m: VFlowMotion }[];
};
