/**
 * chart-tone.ts — the named theme roles a stored chart may colour a mark with (#675).
 *
 * A stored `ChartSpec` never carries a free colour: it names a role and the theme decides
 * what that role looks like in light and in dark. One vocabulary for every spec field that
 * picks a colour, so a new field takes a `ChartTone` instead of inventing its own list.
 *
 * Pure: no React, no imports. The validator reads it too.
 */

type SeriesToneNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/**
 * A named theme role for a mark.
 *
 * - `"series-1"` … `"series-12"` — the theme's series colours, in palette order. They say
 *   "which series", never "good" or "bad".
 * - `"positive"` / `"negative"` / `"neutral"` — a meaning: a gain, a loss, neither.
 *
 * `positive` and `negative` sit at the same lightness, so they look alike in greyscale.
 * Whatever paints them adds a second channel: see {@link isNegativeTone}.
 */
export type ChartTone = `series-${SeriesToneNumber}` | "positive" | "negative" | "neutral";

const TONE_COLORS: Record<ChartTone, string> = {
  "series-1": "var(--chart-1)",
  "series-2": "var(--chart-2)",
  "series-3": "var(--chart-3)",
  "series-4": "var(--chart-4)",
  "series-5": "var(--chart-5)",
  "series-6": "var(--chart-6)",
  "series-7": "var(--chart-7)",
  "series-8": "var(--chart-8)",
  "series-9": "var(--chart-9)",
  "series-10": "var(--chart-10)",
  "series-11": "var(--chart-11)",
  "series-12": "var(--chart-12)",
  // The two far arms and the middle of the diverging ramp: `chartCssVars.signPositive` /
  // `signNegative`, and the step between them (locked by `auto-chart-tones.test.tsx`).
  positive: "var(--chart-div-pos-2)",
  negative: "var(--chart-div-neg-2)",
  neutral: "var(--chart-div-mid)",
};

/** Every {@link ChartTone}, series tones first. */
export const CHART_TONES = Object.keys(TONE_COLORS) as readonly ChartTone[];

/** Is this value one of the named roles? */
export function isChartTone(value: unknown): value is ChartTone {
  return typeof value === "string" && Object.hasOwn(TONE_COLORS, value);
}

/** The theme token a role is painted with. */
export function resolveChartTone(tone: ChartTone): string {
  return TONE_COLORS[tone];
}

/**
 * Does this role need the non-hue channel (WCAG 1.4.1)? `negative` carries it, so a gain and
 * a loss still read apart in greyscale: a hatch on a bar, a dash on a line or an outline, a
 * diamond for a point.
 *
 * Hatch and dash each have a second meaning: a hatch also says "forecast or plan"
 * (`fillStyle`), a dash also says "period not over yet". The mark cannot tell which, so the
 * series `label` has to.
 */
export function isNegativeTone(tone: ChartTone | undefined): boolean {
  return tone === "negative";
}

/** The only literal a series `color` may hold: one of the theme's twelve series tokens. */
const CHART_TOKEN_RE = /^var\(--chart-(?:[1-9]|1[0-2])\)$/;

/** Is this `var(--chart-1)` … `var(--chart-12)`? Anything else is a colour AutoChart does not paint. */
export function isChartSeriesToken(value: unknown): value is string {
  return typeof value === "string" && CHART_TOKEN_RE.test(value);
}
