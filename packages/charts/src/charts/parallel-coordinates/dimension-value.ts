/** Below this many axes a parallel-coordinates plot is not worth reading over a simpler chart. */
export const PARALLEL_COORDINATES_MIN_DIMENSIONS = 3;
/** Past this many axes the plot stops being readable (lieflat L20's own ceiling). */
export const PARALLEL_COORDINATES_MAX_DIMENSIONS = 6;

/**
 * The number a parallel-coordinates cell holds, or `undefined` for no value:
 * `null`, blank and non-numeric text are missing, never `0`.
 *
 * In this engine-free file, because the chart and `validateChartSpec` have to
 * agree on what is missing.
 */
export function dimensionValue(raw: unknown): number | undefined {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
