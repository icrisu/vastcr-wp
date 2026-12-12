import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VAnimation, VDocument, VLayer } from "@vastcr/engine/core";
import { planMotion } from "../../src/studio/editor/addMotion";
import { useEditor } from "../../src/studio/store";

const m = (kind: VAnimation["kind"], start: number, duration = 1000, extra: Partial<VAnimation> = {}): VAnimation => ({ id: `${kind}${start}`, kind, preset: "fadeIn", intensity: 1, start, duration, easing: "linear", ...extra });
const layer = (...animations: VAnimation[]) => ({ id: "l1", name: "Title", type: "text", paragraphs: [{ runs: [{ text: "abcde" }] }], animations }) as unknown as VLayer;
const scene = { duration: 6000 };
/** The plan with every field present, so "not set" can be asserted. */
const plan = (...args: Parameters<typeof planMotion>) => ({ sceneDuration: undefined, repeats: undefined, ...planMotion(...args) });

describe("adding a motion", () => {
  beforeEach(() => void vi.useFakeTimers()); // no autosave

  it("the first In goes near the start and the first Out near the end", () => {
    expect(plan(layer(), scene, "in")).toMatchObject({ animation: { start: 400 }, sceneDuration: undefined, repeats: undefined });
    expect(plan(layer(), scene, "out")).toMatchObject({ animation: { start: 5300 }, sceneDuration: undefined, repeats: undefined });
    expect(plan(layer(m("in", 400)), scene, "out")).toMatchObject({ animation: { start: 5300 }, repeats: undefined });
    expect(plan(layer(), { duration: 800 }, "in").animation.start).toBe(0);
  });

  it("In after In, Out goes last, whatever the stored order", () => {
    const seq = [m("in", 1500), m("out", 2600, 600)];
    for (const l of [layer(...seq), layer(...seq.reverse())]) {
      expect(plan(l, scene, "in")).toMatchObject({ animation: { start: 3400 }, sceneDuration: undefined, repeats: undefined });
    }
  });

  it("extends the scene when there is no room, undone together", () => {
    const l = layer(m("in", 400), m("out", 5300, 600));
    const added = plan(l, scene, "in");
    expect(added).toMatchObject({ animation: { start: 6100, duration: 1000 }, sceneDuration: 7100 });
    const doc = { scenes: [{ id: "s1", duration: 6000, layers: [l] }] } as unknown as VDocument;
    useEditor.setState({ doc, sceneId: "s1", past: [], future: [], selection: ["l1"], animationId: null });
    const s = () => useEditor.getState();
    expect(s().dispatch([{ op: "setAnimation", layerId: "l1", animation: added.animation }, { op: "updateScene", sceneId: "s1", patch: { duration: added.sceneDuration } }], "Add animation")).toBe(true);
    expect(s().doc!.scenes[0]).toMatchObject({ duration: 7100 });
    s().undo();
    expect(s().doc!.scenes[0].duration).toBe(6000);
    expect(s().doc!.scenes[0].layers[0].animations).toHaveLength(2);
  });

  it("a missing In goes before the Out when it fits, else after", () => {
    expect(plan(layer(m("out", 5300, 600)), scene, "in")).toMatchObject({ animation: { start: 400 }, repeats: undefined });
    expect(plan(layer(m("out", 1200, 600)), scene, "in").animation.start).toBe(200);
    expect(plan(layer(m("out", 500, 600)), scene, "in").animation.start).toBe(1300);
  });

  it("an Out never overlaps a late In", () => {
    expect(plan(layer(m("in", 4900)), scene, "out")).toMatchObject({ animation: { start: 6100 }, sceneDuration: 6700 });
  });

  it("reports a repeat of the last In or Out, ignoring loops", () => {
    expect(plan(layer(m("in", 400), m("loop", 2000)), scene, "in").repeats?.id).toBe("in400");
    expect(plan(layer(m("out", 3000), m("in", 400)), scene, "out").repeats?.id).toBe("out3000");
    expect(plan(layer(m("in", 400), m("loop", 0)), scene, "loop")).toMatchObject({ animation: { start: 0 }, repeats: undefined });
  });

  it("waits for the last letter of split text", () => {
    const split = { by: "chars", stagger: 100, order: "forward" } as const;
    expect(plan(layer(m("in", 0), m("out", 2000, 600, { split })), scene, "in").animation.start).toBe(2000 + 400 + 600 + 200);
  });
});
