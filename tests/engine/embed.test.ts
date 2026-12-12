import { afterEach, describe, expect, it, vi } from "vitest";
import { embedOrigin, toFrame, toHost } from "../../src/embed/protocol";
import { Viewport } from "../../src/player/viewport";

describe("embed messages", () => {
  it("accepts valid messages and rounds heights up", () => {
    expect(toHost({ vastcr: 1, type: "ready" })).toEqual({ vastcr: 1, type: "ready" });
    expect(toHost({ vastcr: 1, type: "size", height: 640.2 })).toEqual({ vastcr: 1, type: "size", height: 641 });
    expect(toFrame({ vastcr: 1, type: "view", top: -300, height: 800, screen: 760 })).toMatchObject({ top: -300, height: 800, screen: 760 });
  });

  it("ignores everything else", () => {
    for (const data of [null, "size", 5, {}, { type: "ready" }, { vastcr: 2, type: "ready" }, { vastcr: 1, type: "other" }]) {
      expect(toHost(data)).toBeNull();
      expect(toFrame(data)).toBeNull();
    }
    for (const height of [0, -1, NaN, Infinity, 1e9, "100", undefined]) expect(toHost({ vastcr: 1, type: "size", height })).toBeNull();
    expect(toHost({ vastcr: 1, type: "scroll", top: -5 })).toBeNull();
    expect(toFrame({ vastcr: 1, type: "view", top: 0, height: 800 })).toBeNull();
  });

  it("trusts only VASTCR iframes", () => {
    expect(embedOrigin("https://shop.com/?vastcr_embed=12")).toBe("https://shop.com");
    expect(embedOrigin("https://shop.com/blog/?lang=ro&vastcr_embed=12")).toBe("https://shop.com");
    expect(embedOrigin("https://ads.com/?x=1")).toBeNull();
    expect(embedOrigin("https://ads.com/?not_vastcr_embed=1")).toBeNull();
    expect(embedOrigin("?vastcr_embed=1")).toBeNull();
    expect(embedOrigin("")).toBeNull();
  });
});

describe("viewport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the window until a host website supplies its own", () => {
    vi.stubGlobal("innerHeight", 900);
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => (cb(), 0));
    const v = new Viewport();
    const seen: number[] = [];
    v.watch(() => seen.push(v.y(100)));
    expect(v.height).toBe(900);
    v.setHost(-400, 700);
    expect(v.height).toBe(700);
    expect(seen).toEqual([100, -300]);
  });
});
