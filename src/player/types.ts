import type { VAnimation, VAudioTrack, VDocument, VFlowMotion, VLayer, VTransition } from "@vastcr/engine/core";

/** Website cursor interaction (layer.interact.cursor). */
export type CursorPayload = { kind: "tilt" | "magnetic" | "depth"; strength: number };

/** Effect layer config for the player (app/Services/Renderer.php::effect_payload). */
export type FxPayload = { fx: Extract<VLayer, { type: "effect" }>["fx"]; assetIds: string[]; img: Record<string, string>; font: string | null };

/** Motion payload printed by app/Services/Renderer.php (no text, no content). */
export type Payload = {
  v: 1;
  base: number;
  settings: VDocument["settings"];
  scenes: { id: string; duration: number; trigger: "enter" | "scroll"; transition: VTransition | null; layers: { id: string; a: VAnimation[]; parallax?: number; fx?: FxPayload; cursor?: CursorPayload }[] }[];
  audio: (VAudioTrack & { src: string })[];
  /** Translated labels of the sound toggle (missing in pages cached before this field existed). */
  l10n?: { play: string; mute: string };
  /** Entrance motion of flow (page) nodes. */
  flow?: { id: string; m: VFlowMotion }[];
};
