/**
 * Width- and height-derived tick targets (RM-108).
 *
 * An axis that paints the same five ticks at 900 px and at 380 px is either
 * sparse on a desktop or crowded on a phone. Datawrapper's River bikes chart
 * paints nine year ticks at 900 px and four at 380 px; these helpers turn that
 * convention into one rule every axis shares:
 *
 * - **x** — roughly one tick per {@link X_TICK_SPACING_PX} of plot width,
 *   clamped to {@link X_TICK_TARGET_MIN}–{@link X_TICK_TARGET_MAX};
 * - **y** — {@link Y_TICK_TARGET_SHORT} under {@link Y_TICK_SHORT_PLOT_PX} of
 *   plot height, else {@link Y_TICK_TARGET_TALL}.
 *
 * The result is a TARGET, not a promise: d3's `nice` tick generation and the
 * x axis' label de-dupe may paint one fewer or one more. Formatting of the
 * resulting set still goes through `valueFormatOptionsForSet` (#250) — the
 * count never decides the notation.
 *
 * RM-107 (the responsive contract) may later couple the x target to its
 * `narrow` breakpoint; until then the width maths below are the whole rule.
 */

/** Plot pixels per x tick — the River convention (≈ 9 ticks at 900 px). */
export const X_TICK_SPACING_PX = 90;
/** Fewest x ticks a width-derived target asks for (both ends of the domain). */
export const X_TICK_TARGET_MIN = 2;
/** Most x ticks a width-derived target asks for. */
export const X_TICK_TARGET_MAX = 10;

/** Plot height below which the y axis drops to {@link Y_TICK_TARGET_SHORT}. */
export const Y_TICK_SHORT_PLOT_PX = 200;
/** y tick target for a short plot (< {@link Y_TICK_SHORT_PLOT_PX}). */
export const Y_TICK_TARGET_SHORT = 3;
/** y tick target for every other plot — the historical default. */
export const Y_TICK_TARGET_TALL = 5;

/**
 * Default hint passed to `scale.ticks()` (d3 — approximate tick count) when an
 * axis asks for no size-derived target — the tall-plot target above (RM-188:
 * one tick table, where `y-axis-ticks.ts` used to keep a second one).
 */
export const Y_AXIS_DEFAULT_TICK_COUNT = Y_TICK_TARGET_TALL;

/** Minimum valid `numTicks` for `scale.ticks()` — values ≤ 0 yield no ticks. */
export const Y_AXIS_MIN_TICK_COUNT = 1;

/**
 * Upper bound for the tick count hint. D3 may return more "nice" ticks above ~10;
 * keeping the hint in a modest range avoids overcrowded axes.
 */
export const Y_AXIS_MAX_TICK_COUNT = 10;

/** Clamps a user `numTicks` value to a valid d3 tick-count hint. */
export function resolveYAxisTickCount(numTicks?: number): number {
  if (numTicks == null || !Number.isFinite(numTicks)) {
    return Y_AXIS_DEFAULT_TICK_COUNT;
  }
  const rounded = Math.round(numTicks);
  if (rounded < Y_AXIS_MIN_TICK_COUNT) {
    return Y_AXIS_MIN_TICK_COUNT;
  }
  if (rounded > Y_AXIS_MAX_TICK_COUNT) {
    return Y_AXIS_MAX_TICK_COUNT;
  }
  return rounded;
}

/**
 * `tickCount` on an axis: a fixed target, or `"auto"` for the axis' own default. Most axes
 * derive `"auto"` from the plot size; LiveXAxis's `"auto"` is a fixed 5 (RM-192).
 */
export type AxisTickCount = number | "auto";

/**
 * x tick target for a plot `innerWidth` pixels wide: one per
 * {@link X_TICK_SPACING_PX}, clamped to {@link X_TICK_TARGET_MIN}–{@link X_TICK_TARGET_MAX}.
 * A non-finite or non-positive width returns the minimum.
 */
export function tickTargetForWidth(innerWidth: number): number {
  if (!Number.isFinite(innerWidth) || innerWidth <= 0) {
    return X_TICK_TARGET_MIN;
  }
  const target = Math.round(innerWidth / X_TICK_SPACING_PX);
  return Math.min(X_TICK_TARGET_MAX, Math.max(X_TICK_TARGET_MIN, target));
}

/**
 * y tick target for a plot `innerHeight` pixels tall: {@link Y_TICK_TARGET_SHORT}
 * under {@link Y_TICK_SHORT_PLOT_PX}, else {@link Y_TICK_TARGET_TALL}. A
 * non-finite height returns the tall target (the pre-RM-108 default).
 */
export function tickTargetForHeight(innerHeight: number): number {
  if (!Number.isFinite(innerHeight)) {
    return Y_TICK_TARGET_TALL;
  }
  return innerHeight < Y_TICK_SHORT_PLOT_PX ? Y_TICK_TARGET_SHORT : Y_TICK_TARGET_TALL;
}

/**
 * Enforces a hard tick ceiling on a generated set. The targets above are hints a
 * "nice" generator may exceed; a density cap (`sm`, at most four ticks) is not.
 * Keeps every 2nd (3rd, …) entry, so the survivors stay evenly spaced and on the
 * boundaries the generator chose. `max` unset, or a set within it, returns
 * `ticks` itself.
 */
export function capTickCount<T>(ticks: T[], max: number | undefined): T[] {
  if (max == null || ticks.length <= max) {
    return ticks;
  }
  const stride = Math.ceil(ticks.length / max);
  return ticks.filter((_, index) => index % stride === 0);
}

/**
 * One precedence for every axis: an explicit `numTicks` (the long-standing
 * override) wins, then a numeric `tickCount`, then `"auto"` → `autoTarget`.
 * A non-finite explicit value is ignored rather than trusted.
 *
 * RM-192 (ADR 0042 A.2, rows 6–9): `numTicks` is now a deprecated `old-wins` alias of
 * `tickCount` on XAxis, YAxis, BarValueAxis and LiveXAxis. This function is still the one
 * place the numeric TARGET is resolved — a non-finite `numTicks` already fell through to
 * `tickCount`/`autoTarget` here before the rename. What changed is what a raw, non-finite
 * `numTicks` given ALONE looks like to a consumer reading the prop directly, before this
 * function runs: {@link withoutNonFiniteNumTicks} now strips it upstream (so both a pinned
 * `tickCount` beside it survives, and the prop reads as simply unset) rather than leaving a
 * `NaN`/`Infinity` value sitting on the props object. XAxis's own auto-vs-pinned calendar-step
 * branch reads the raw prop this way, so a non-finite `numTicks` alone now takes the same
 * calendar-aligned auto path a caller who never set it takes, instead of the exact-interpolated
 * pinned path it fell into before; LiveXAxis no longer throws `RangeError` computing a step from
 * a non-finite tick count. See the changeset for the full list of affected parts.
 */
export function resolveAxisTickTarget({
  numTicks,
  tickCount = "auto",
  autoTarget,
}: {
  numTicks?: number;
  tickCount?: AxisTickCount;
  autoTarget: number;
}): number {
  if (numTicks != null && Number.isFinite(numTicks)) {
    return numTicks;
  }
  if (typeof tickCount === "number" && Number.isFinite(tickCount)) {
    return tickCount;
  }
  return autoTarget;
}

/**
 * RM-192 (ADR 0042 A.2, rows 6–9): the part's own alias hook, called on raw props before
 * `useResolvedChartProps`. The generic `old-wins` alias merge only checks whether `numTicks`
 * is _defined_ (`!== undefined`) — including `null` — but `resolveAxisTickTarget` has always
 * required it to be _finite_ before letting it win, so `null`, `NaN` and `±Infinity` must never
 * reach the generic merge, or any of them would silently stomp an explicit `tickCount` instead
 * of leaving it alone. The check below is `!== undefined`, not the `!= null` a first pass might
 * reach for — `!= null` is false for `null` itself, which would let a `numTicks={null}` slip
 * through unstripped. Every other `numTicks` value (finite, or simply unset) passes through
 * untouched.
 */
export function withoutNonFiniteNumTicks<P extends { numTicks?: number }>(rawProps: P): P {
  if (rawProps.numTicks !== undefined && !Number.isFinite(rawProps.numTicks)) {
    const { numTicks: _droppedNonFiniteNumTicks, ...rest } = rawProps;
    return rest as P;
  }
  return rawProps;
}
