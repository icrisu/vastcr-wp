import { describe, expect, it } from "vitest";
import { sampleLayer, animationTracks, type VAnimation } from "@vastcr/engine/core";
import { addKeyframeAt, addTrack, keyframeTimes, moveKeyframeTime, removeKeyframeAt, removeTrack, setKeyframeEasing, setKeyframeValue } from "../../src/studio/editor/keyframes";

const preset: VAnimation = { id: "a", kind: "in", preset: "slideUp", intensity: 1, start: 0, duration: 1000, easing: "linear" };
const custom: VAnimation = { ...preset, preset: undefined, tracks: animationTracks(preset) };
const sample = (a: VAnimation) => (t: number) => sampleLayer({ animations: [{ ...a, start: 0, duration: 1 }] }, t);

describe("keyframe editing", () => {
  it("converting a preset to tracks keeps the motion identical", () => {
    for (const t of [0, 250, 500, 999]) expect(sampleLayer({ animations: [custom] }, t)).toEqual(sampleLayer({ animations: [preset] }, t));
  });

  it("adding a keyframe keeps the value at that time (the curve between keys may re-ease)", () => {
    const a = addKeyframeAt(custom, 0.5, sample(custom))!;
    expect(keyframeTimes(a)).toEqual([0, 0.5, 1]);
    expect(sampleLayer({ animations: [a] }, 500).y).toBeCloseTo(sampleLayer({ animations: [custom] }, 500).y, 2);
    expect(sampleLayer({ animations: [a] }, 1000)).toEqual(sampleLayer({ animations: [custom] }, 1000));
    expect(addKeyframeAt(a, 0.5, sample(a))).toBeNull(); // already there
  });

  it("moving a keyframe stays between its neighbours", () => {
    const a = addKeyframeAt(custom, 0.5, sample(custom))!;
    expect(moveKeyframeTime(a, 0.5, 0.8)!.t).toBe(0.8);
    expect(moveKeyframeTime(a, 0.5, 1.4)!.t).toBeLessThan(1);
    expect(moveKeyframeTime(a, 0.5, -1)!.t).toBeGreaterThan(0);
    expect(moveKeyframeTime(a, 0.33, 0.4)).toBeNull();
  });

  it("values, easing, removal and tracks", () => {
    let a = addKeyframeAt(custom, 0.5, sample(custom))!;
    a = setKeyframeValue(a, 0.5, "y", -40);
    expect(sampleLayer({ animations: [a] }, 500).y).toBe(-40);
    a = setKeyframeEasing(a, 0.5, "easeOutBack");
    expect(a.tracks!.every((tr) => tr.keyframes.find((k) => k.t === 0.5)!.easing === "easeOutBack")).toBe(true);
    a = removeKeyframeAt(a, 0.5)!;
    expect(keyframeTimes(a)).toEqual([0, 1]);
    a = addTrack(a, "rotate")!;
    expect(a.tracks!.find((t) => t.property === "rotate")!.keyframes.map((k) => k.value)).toEqual([0, 0]);
    expect(addTrack(a, "rotate")).toBeNull();
    a = removeTrack(a, "rotate")!;
    expect(a.tracks!.some((t) => t.property === "rotate")).toBe(false);
  });
});
