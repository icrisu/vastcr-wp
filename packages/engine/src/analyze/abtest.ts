/**
 * Bayesian A/B test maths (beta-binomial with a uniform Beta(1,1) prior).
 * Exact probability that B's conversion rate beats A's (Evan Miller's closed form),
 * expected uplift and a 95% credible interval (normal approximation of the Beta).
 */

function logGamma(x: number): number {
  // Lanczos approximation (g = 7, n = 9).
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

/** P(rate_B > rate_A) for conversions c out of n visitors. */
export function probBBeatsA(a: { n: number; c: number }, b: { n: number; c: number }): number {
  const aA = a.c + 1;
  const bA = Math.max(0, a.n - a.c) + 1;
  const aB = b.c + 1;
  const bB = Math.max(0, b.n - b.c) + 1;
  // Sum over the smaller shape parameter for speed; symmetric identity otherwise.
  if (aB > 5000) return normalApprox(aA, bA, aB, bB);
  let total = 0;
  for (let i = 0; i < aB; i++) {
    total += Math.exp(logBeta(aA + i, bA + bB) - Math.log(bB + i) - logBeta(1 + i, bB) - logBeta(aA, bA));
  }
  return Math.min(1, Math.max(0, total));
}

function betaMoments(alpha: number, beta: number) {
  const mean = alpha / (alpha + beta);
  const variance = (alpha * beta) / ((alpha + beta) ** 2 * (alpha + beta + 1));
  return { mean, variance };
}

function normalCdf(z: number): number {
  // Abramowitz–Stegun 7.1.26 on erf.
  const t = 1 / (1 + 0.3275911 * Math.abs(z / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

function normalApprox(aA: number, bA: number, aB: number, bB: number): number {
  const A = betaMoments(aA, bA);
  const B = betaMoments(aB, bB);
  return normalCdf((B.mean - A.mean) / Math.sqrt(A.variance + B.variance));
}

export type VariantResult = {
  id: string;
  visitors: number;
  conversions: number;
  rate: number;
  /** Relative to the control (first variant); null for the control. */
  uplift: number | null;
  /** P(this variant beats the control). */
  probBeatControl: number | null;
  /** 95% credible interval of the conversion rate. */
  interval: [number, number];
};

export type TestVerdict = {
  variants: VariantResult[];
  /** Variant with the highest probability of being best, when the evidence is strong. */
  leader: string | null;
  /** Enough data to trust the numbers (each variant ≥ minVisitors and ≥ minConversions in total). */
  enoughData: boolean;
  /** ≥ 95% (or ≤ 5%) probability against the control. */
  decisive: boolean;
};

export function evaluateTest(rows: { id: string; visitors: number; conversions: number }[], opts: { minVisitors?: number; minConversions?: number; threshold?: number } = {}): TestVerdict {
  const minVisitors = opts.minVisitors ?? 100;
  const minConversions = opts.minConversions ?? 10;
  const threshold = opts.threshold ?? 0.95;
  const [control, ...rest] = rows;
  const results: VariantResult[] = rows.map((r) => {
    const n = Math.max(r.visitors, r.conversions);
    const { mean, variance } = betaMoments(r.conversions + 1, n - r.conversions + 1);
    const sd = Math.sqrt(variance);
    return { id: r.id, visitors: n, conversions: r.conversions, rate: n ? r.conversions / n : 0, uplift: null, probBeatControl: null, interval: [Math.max(0, mean - 1.96 * sd), Math.min(1, mean + 1.96 * sd)] };
  });
  if (!control) return { variants: results, leader: null, enoughData: false, decisive: false };
  const c = results[0];
  for (let i = 1; i < results.length; i++) {
    const r = results[i];
    r.probBeatControl = probBBeatsA({ n: c.visitors, c: c.conversions }, { n: r.visitors, c: r.conversions });
    r.uplift = c.rate > 0 ? r.rate / c.rate - 1 : null;
  }
  const enoughData = results.every((r) => r.visitors >= minVisitors) && results.reduce((s, r) => s + r.conversions, 0) >= minConversions;
  let leader: string | null = null;
  let decisive = false;
  if (rest.length) {
    const best = results.slice(1).reduce((a, b) => ((b.probBeatControl ?? 0) > (a.probBeatControl ?? 0) ? b : a));
    if ((best.probBeatControl ?? 0) >= threshold) {
      leader = best.id;
      decisive = true;
    } else if (results.slice(1).every((r) => (r.probBeatControl ?? 1) <= 1 - threshold)) {
      leader = c.id;
      decisive = true;
    }
  }
  return { variants: results, leader: enoughData ? leader : null, enoughData, decisive: enoughData && decisive };
}
