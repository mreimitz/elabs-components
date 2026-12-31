/**
 * The number a parallel-coordinates cell holds, or `undefined` for no value:
 * `null`, blank and non-numeric text are missing, never `0`.
 *
 * Its own engine-free file, because the chart and `validateChartSpec` have to
 * agree on what is missing.
 */
export function dimensionValue(raw: unknown): number | undefined {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
