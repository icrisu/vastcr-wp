import { describe, expect, it } from "vitest";
import { createBlankDocument } from "@vastcr/engine/build";
import { validateDocument, type VDocument } from "@vastcr/engine/schema";
import { formatSize, lengthWarnings, pickArtboard, placeStage, sameShape } from "../../src/studio/export/formats";
import { transitionDir, transitionFrame, transitionProgress } from "../../src/studio/export/transitions";
import { envelope, gainAt, scheduleTrack, sourcePosition, trackWindow } from "../../src/studio/export/audio";

const ab = (id: string, width: number, height: number) => ({ id, name: id, preset: "custom", width, height }) as VDocument["artboards"][number];

describe("export formats", () => {
  it("fit letterboxes and fill crops, centred", () => {
    expect(placeStage(1080, 1920, 1920, 1080, "fit")).toEqual({ x: 656.25, y: 0, w: 607.5, h: 1080 });
    const fill = placeStage(1080, 1920, 1920, 1080, "fill");
    expect(fill.w).toBe(1920);
    expect(fill.y).toBeLessThan(0);
    expect(fill.x).toBe(0);
  });

  it("picks the artboard closest in shape", () => {
    const doc = { artboards: [ab("landscape", 1920, 1080), ab("square", 1080, 1080), ab("story", 1080, 1920), ab("portrait", 1080, 1350)] };
    expect(pickArtboard(doc, "vertical", doc.artboards[0]).id).toBe("story");
    expect(pickArtboard(doc, "feed", doc.artboards[0]).id).toBe("portrait");
    expect(pickArtboard(doc, "youtube", doc.artboards[2]).id).toBe("landscape");
    expect(pickArtboard(doc, "custom", doc.artboards[1]).id).toBe("square");
  });

  it("sizes outputs by short side, even dimensions, capped at 4K", () => {
    const a = ab("d", 1440, 810);
    expect(formatSize("vertical", a, 1080)).toEqual({ width: 1080, height: 1920 });
    expect(formatSize("youtube", a, 720)).toEqual({ width: 1280, height: 720 });
    expect(formatSize("custom", ab("m", 391, 781), 1080)).toEqual({ width: 1080, height: 2158 });
    expect(formatSize("vertical", a, 1440)).toEqual({ width: 1440, height: 2560 });
    expect(sameShape({ width: 1080, height: 1920 }, { width: 720, height: 1280 })).toBe(true);
  });

  it("warns past platform length limits", () => {
    expect(lengthWarnings("vertical", 30)).toEqual([]);
    expect(lengthWarnings("vertical", 90)).toEqual(["Stories allows up to 60 s"]);
    expect(lengthWarnings("youtube", 900)).toEqual([]);
  });
});

describe("export transitions", () => {
  const dir = transitionDir(undefined);
  it("starts hidden and ends at rest", () => {
    for (const type of ["fade", "slide", "zoom", "wipe", "blur"] as const) {
      const end = transitionFrame(type, 1, dir, 100, 50);
      expect(end, type).toMatchObject({ alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0 });
      if (end.clip) expect(end.clip).toEqual({ x: 0, y: 0, w: 100, h: 50 });
    }
    expect(transitionFrame("slide", 0, dir, 100, 50).dx).toBe(100);
    expect(transitionFrame("slide", 0, transitionDir("up"), 100, 50).dy).toBe(50);
    expect(transitionFrame("wipe", 0.25, dir, 100, 50).clip).toEqual({ x: 75, y: 0, w: 25, h: 50 });
    expect(transitionFrame("zoom", 0, dir, 100, 50)).toMatchObject({ alpha: 0, scale: 1.08 });
  });

  it("eases like the website player", () => {
    const tr = { type: "fade" as const, duration: 1000, easing: "easeInOutCubic" as const };
    expect(transitionProgress(tr, 0)).toBe(0);
    expect(transitionProgress(tr, 500)).toBeCloseTo(0.5, 3);
    expect(transitionProgress(tr, 250)).toBeLessThan(0.25);
    expect(transitionProgress(tr, 1000)).toBe(1);
  });
});

describe("export audio", () => {
  const doc = createBlankDocument("video", "x");
  const scenes = [
    { ...doc.scenes[0], id: "s1", duration: 4000 },
    { ...doc.scenes[0], id: "s2", duration: 6000 },
  ];
  const track = { id: "a", name: "a", kind: "music" as const, assetId: "x", start: 500, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, loop: false };

  it("offsets scene audio to its scene and stops at the scene end", () => {
    expect(trackWindow({ scenes }, { ...track, sceneId: "s2" }, 20_000, 10_000)).toEqual({ at: 4500, len: 5500 });
    expect(trackWindow({ scenes }, track, 3000, 10_000)).toEqual({ at: 500, len: 3000 });
    expect(trackWindow({ scenes }, { ...track, loop: true }, 3000, 10_000)).toEqual({ at: 500, len: 9500 });
    expect(trackWindow({ scenes }, { ...track, sceneId: "missing" }, 3000, 10_000)).toBeNull();
  });

  it("fades in and out, and fits both fades into a short clip", () => {
    const faded = { ...track, volume: 0.8, fadeIn: 1000, fadeOut: 2000 };
    const points = envelope(faded, 10_000);
    expect(gainAt(points, 0)).toBe(0);
    expect(gainAt(points, 500)).toBeCloseTo(0.4);
    expect(gainAt(points, 5000)).toBeCloseTo(0.8);
    expect(gainAt(points, 9000)).toBeCloseTo(0.4);
    expect(gainAt(points, 10_000)).toBe(0);
    expect(envelope(faded, 1500).map((p) => p.t)).toEqual([0, 500, 500, 1500]);
    expect(envelope(track, 5000)).toEqual([{ t: 0, value: 1 }]);
  });

  it("holds the last volume keyframe until the fade out", () => {
    const points = envelope({ ...track, fadeOut: 1000, volumeKeyframes: [{ t: 2000, value: 0.5 }] }, 10_000);
    expect(gainAt(points, 1000)).toBeCloseTo(0.75);
    expect(gainAt(points, 8000)).toBeCloseTo(0.5);
    expect(gainAt(points, 9500)).toBeCloseTo(0.25);
  });

  it("finds the place in the file, going back to its start when looped", () => {
    expect(sourcePosition({ offset: 1000, loop: false }, 3000, 500)).toBe(1500);
    expect(sourcePosition({ offset: 1000, loop: true }, 3000, 2500)).toBe(500);
    expect(sourcePosition({ offset: 0, loop: true }, 3000, 9000)).toBe(0);
  });

  it("schedules from the middle of a track, later, or not at all", () => {
    const starts: number[][] = [];
    const gains: number[][] = [];
    const node = { connect: (x: unknown) => x };
    const ctx = {
      createGain: () => ({ ...node, gain: { setValueAtTime: (v: number, t: number) => gains.push([v, t]), linearRampToValueAtTime: (v: number, t: number) => gains.push([v, t]) } }),
      createBufferSource: () => ({ ...node, start: (...a: number[]) => starts.push(a) }),
    } as unknown as BaseAudioContext;
    const play = (t: typeof track, fromMs: number) => scheduleTrack(ctx, node as unknown as AudioNode, { duration: 3 } as AudioBuffer, t, { at: 500, len: 9500 }, fromMs, 10);
    play({ ...track, loop: true, fadeIn: 1000 }, 1000);
    expect(starts[0]).toEqual([10, 0.5, 9]);
    expect(gains).toEqual([[0.5, 10], [1, 10.5]]);
    play(track, 0);
    expect(starts[1]).toEqual([10.5, 0, 9.5]);
    expect(play(track, 10_000)).toBeNull();
    expect(starts).toHaveLength(2);
  });

  it("export preferences validate and stay optional", () => {
    const d = createBlankDocument("video", "x");
    d.settings.export = { formats: ["vertical", "youtube"], fit: "fit", quality: 1080, fps: 30, music: { source: "cloud", trackId: "t1", url: "https://vastcr.com/m/t1.mp3", volume: 0.6, fade: 1.5, duck: true } };
    expect(validateDocument(d).ok).toBe(true);
    d.settings.export = { quality: 999 as 1080 };
    expect(validateDocument(d).ok).toBe(false);
  });
});
