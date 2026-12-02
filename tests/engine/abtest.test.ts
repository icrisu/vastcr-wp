import { describe, expect, it } from "vitest";
import { evaluateTest, probBBeatsA } from "@vastcr/engine/analyze";

describe("A/B maths", () => {
  it("is 0.5 for identical data and symmetric", () => {
    expect(probBBeatsA({ n: 100, c: 10 }, { n: 100, c: 10 })).toBeCloseTo(0.5, 2);
    const p = probBBeatsA({ n: 1000, c: 100 }, { n: 1000, c: 130 });
    const q = probBBeatsA({ n: 1000, c: 130 }, { n: 1000, c: 100 });
    expect(p + q).toBeCloseTo(1, 3);
  });
  it("matches a known value (1000/100 vs 1000/130 ≈ 0.98)", () => {
    expect(probBBeatsA({ n: 1000, c: 100 }, { n: 1000, c: 130 })).toBeGreaterThan(0.97);
    expect(probBBeatsA({ n: 1000, c: 100 }, { n: 1000, c: 130 })).toBeLessThan(0.99);
  });
  it("guards small samples and names a decisive leader", () => {
    expect(evaluateTest([{ id: "a", visitors: 20, conversions: 2 }, { id: "b", visitors: 20, conversions: 9 }]).enoughData).toBe(false);
    const v = evaluateTest([{ id: "a", visitors: 2000, conversions: 100 }, { id: "b", visitors: 2000, conversions: 150 }]);
    expect(v.enoughData && v.decisive && v.leader).toBe("b");
    expect(v.variants[1].uplift).toBeCloseTo(0.5, 5);
  });
});
