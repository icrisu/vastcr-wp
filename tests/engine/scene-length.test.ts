import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VAnimation, VDocument, VLayer } from "@vastcr/engine/core";
import { clampSceneLength, motionEnd, motionsPastEnd, setSceneLength } from "../../src/studio/editor/sceneLength";
import { useEditor } from "../../src/studio/store";

const m = (kind: VAnimation["kind"], start: number, duration = 1000, extra: Partial<VAnimation> = {}): VAnimation => ({ id: `${kind}${start}`, kind, preset: "fadeIn", intensity: 1, start, duration, easing: "linear", ...extra });
const layer = (...animations: VAnimation[]) => ({ id: "l1", name: "Title", type: "text", paragraphs: [{ runs: [{ text: "abcde" }] }], animations }) as unknown as VLayer;

describe("scene length", () => {
  const s = () => useEditor.getState();
  const load = (...animations: VAnimation[]) => {
    const doc = { scenes: [{ id: "s1", duration: 6000, layers: [layer(...animations)] }] } as unknown as VDocument;
    useEditor.setState({ doc, sceneId: "s1", past: [], future: [], selection: ["l1"], animationId: null, playhead: 0, notice: null });
  };
  beforeEach(() => void vi.useFakeTimers()); // no autosave

  it("stays within the schema's limits, in whole ms", () => {
    expect([0, 1234.6, 9_999_000].map(clampSceneLength)).toEqual([500, 1235, 600_000]);
  });

  it("finds the last motion: staggers count, loops don't", () => {
    expect(motionEnd({ layers: [layer()] })).toBe(0);
    expect(motionEnd({ layers: [layer(m("in", 400), m("loop", 0, 9000))] })).toBe(1400);
    const split = m("in", 0, 1000, { split: { by: "chars", stagger: 100 } as VAnimation["split"] });
    expect(motionEnd({ layers: [layer(split)] })).toBe(1400);
    expect(motionsPastEnd({ layers: [layer(split, m("out", 2000))] }, 1400)).toBe(1);
  });

  it("shortens without touching motions, pulls the playhead back, says what is cut, and undoes", () => {
    load(m("in", 400), m("out", 5000, 600));
    s().setPlayhead(5500);
    const before = s().doc!.scenes[0].layers;
    setSceneLength(3000);
    expect(s().doc!.scenes[0].duration).toBe(3000);
    expect(s().doc!.scenes[0].layers).toEqual(before);
    expect(s().playhead).toBe(3000);
    expect(s().notice?.text).toMatch(/^1 motion runs past/);
    s().undo();
    expect(s().doc!.scenes[0].duration).toBe(6000);
  });

  it("an unchanged length adds no undo step, and a drag adds one", () => {
    load(m("in", 400));
    setSceneLength(6000);
    expect(s().past).toHaveLength(0);
    for (const ms of [5000, 4000, 3000]) setSceneLength(ms, "drag");
    expect(s().past).toHaveLength(1);
    s().undo();
    expect(s().doc!.scenes[0].duration).toBe(6000);
    expect(s().notice).toBeNull();
  });
});
