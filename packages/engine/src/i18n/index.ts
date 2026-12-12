/**
 * Translation calls for the engine. Here they return the English text, so the engine runs
 * anywhere (player, tests, servers). The Studio build swaps this module for WordPress's own
 * `wp.i18n` (see vite.config.ts), so labels follow the user's language there.
 *
 * Always pass plain string literals: WordPress reads them from the built file.
 */

/*@__NO_SIDE_EFFECTS__*/
export function __(text: string, _domain: "vastcr"): string {
  return text;
}

/*@__NO_SIDE_EFFECTS__*/
export function _x(text: string, _context: string, _domain: "vastcr"): string {
  return text;
}

/*@__NO_SIDE_EFFECTS__*/
export function _n(single: string, plural: string, count: number, _domain: "vastcr"): string {
  return count === 1 ? single : plural;
}

/** The subset of sprintf we use: %s, %d, numbered %1$s, and %% for a percent sign. */
/*@__NO_SIDE_EFFECTS__*/
export function sprintf(format: string, ...args: (string | number)[]): string {
  let next = 0;
  return format.replace(/%(?:%|(?:(\d+)\$)?[sd])/g, (m, pos?: string) => (m === "%%" ? "%" : String(args[pos ? Number(pos) - 1 : next++])));
}
