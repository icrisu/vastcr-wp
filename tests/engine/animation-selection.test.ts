import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VAnimation, VDocument } from "@vastcr/engine/core";
import { selectedAnimationLayer, useEditor } from "../../src/studio/store";

const anim = (id: string): VAnimation => ({ id, kind: "in", preset: "slideUp", intensity: 1, start: 0, duration: 1000, easing: "linear" });
const target = () => selectedAnimationLayer(useEditor.getState())?.id ?? null;
const layer = () => useEditor.getState().doc!.scenes[0].layers[0];

describe("timeline animation selection", () => {
  beforeEach(() => {
    vi.useFakeTimers(); // no autosave
    const doc = { scenes: [{ id: "s1", layers: [{ id: "l1", animations: [anim("a1"), anim("a2")] }] }] } as unknown as VDocument;
    useEditor.setState({ doc, sceneId: "s1", past: [], future: [], selection: [], animationId: null });
  });

  it("selects the animation with its layer, and selecting the layer clears it", () => {
    useEditor.getState().selectAnimation("l1", "a1");
    expect(useEditor.getState()).toMatchObject({ selection: ["l1"], animationId: "a1" });
    expect(target()).toBe("l1");
    useEditor.getState().select(["l1"]);
    expect(target()).toBeNull();
    expect(useEditor.getState()).toMatchObject({ selection: ["l1"], animationId: null });
  });

  it("stays on the removed animation, and undo brings it back on the same layer", () => {
    const s = useEditor.getState();
    s.selectAnimation("l1", "a1");
    expect(s.dispatch([{ op: "removeAnimation", layerId: "l1", animationId: "a1" }], "Remove animation")).toBe(true);
    expect(layer().animations!.map((a) => a.id)).toEqual(["a2"]);
    expect(useEditor.getState()).toMatchObject({ selection: ["l1"], animationId: "a1" });
    expect(target()).toBeNull();
    s.undo();
    expect(target()).toBe("l1");
    expect(layer().animations!.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(useEditor.getState().animationId).toBe("a1");
  });
});
