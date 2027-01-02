"use client";

import { memo, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { cn, useLocale } from "@elabs-ai/components-ui";
import { ChartAxisPart } from "./chart-axis-part";
import { ChartHtmlLayer, type ChartHtmlTarget, useChartHtmlTarget } from "./chart-html-layer";
import { AxisTitle, type AxisTitlePlacement, INSIDE_TICK_PADDING_PX } from "./axis-title";
import { useChartValueSetFormatter } from "./chart-formatters";
import type { ChartValueFormat } from "./value-format";
import { useChartConfig } from "./chart-config-context";
import { useStaticChartPreview } from "./static-chart-preview-context";
import { useChartStable, useYScale } from "./chart-context";
import { useChartFrameSeriesBridge } from "../chart-frame/inline-chip";
import { DEFAULT_Y_DOMAIN_TWEEN_MS } from "./chart-phase";
import { LINE_LOADING_PULSE_EASE } from "./line-loading-timing";
import {
  type AxisTickCount,
  resolveAxisTickTarget,
  tickTargetForHeight,
  withoutNonFiniteNumTicks,
} from "./tick-targets";
import { seriesLabelInk } from "./labels/series-label-ink";
import {
  type AxisDomain,
  DEFAULT_Y_AXIS_ID,
  normalizeYAxisId,
  type ValueScaleType,
  type YAxisOrientation,
} from "./y-axis-scales";
import {
  DualAxisContext,
  VALUE_AXIS_LABEL_PADDING_PX,
  valueAxisIsPainted,
  valueAxisTickLabel,
  valueAxisTickValues,
} from "./y-axis-labels";
import { resolveYAxisTickCount } from "./y-axis-ticks";
import { applyAliases, resolveProps } from "@elabs-ai/components-ui/definition";
import { Y_AXIS_PART } from "../definitions/parts/y-axis.definition";
import { useResolvedChartProps } from "./use-resolved-chart-props";

/** Where tick labels sit relative to the plot (RM-108). */
export type AxisLabelPlacement = "inside" | "outside";

const Y_AXIS_POSITION_TWEEN_MS = DEFAULT_Y_DOMAIN_TWEEN_MS;

export interface YAxisProps {
  /** Scale group id (Recharts `yAxisId`). Default: `"left"`. */
  yAxisId?: string | number;
  /** Which side of the chart to render labels. Default: `"left"`. */
  position?: YAxisOrientation;
  /**
   * @deprecated Use `position` — the same values (ADR 0042 A.2, row 11). Read until 7.0.0,
   * with one development warning; when both are set, `position` wins.
   */
  orientation?: YAxisOrientation;
  /**
   * @deprecated Use `tickCount` — `numTicks` still wins when both are set, exactly as before
   * (ADR 0042 A.2, row 7). Clamped to {@link Y_AXIS_MIN_TICK_COUNT}–{@link
   * Y_AXIS_MAX_TICK_COUNT}. Read until 7.0.0, with one development warning.
   */
  numTicks?: number;
  /**
   * Tick target (RM-108). `"auto"` (default) derives it from the plot height —
   * `tickTargetForHeight(innerHeight)`: 3 under 200 px, else 5.
   */
  tickCount?: AxisTickCount;
  /** Render exactly these tick values (RM-108), bypassing generation. */
  ticks?: number[];
  /**
   * Pin either end of the value domain (RM-108); `"auto"` keeps the
   * data-derived end. Read by the chart container, so place `YAxis` as a
   * direct child. On a length encoding (bars) the domain always includes 0 —
   * a non-zero lower bound is ignored with a dev warning (`charts-honesty`).
   */
  domain?: AxisDomain;
  /**
   * How values map to pixels (RM-108). `"log"` refuses data or a domain that
   * touches 0 (dev warning, renders linear); bars are linear only. Default:
   * `"linear"`.
   */
  scale?: ValueScaleType;
  /** Axis title — names the unit of every tick (RM-108). */
  title?: ReactNode;
  /**
   * `"outside"` (default) — above the top tick label in the margin, or just
   * inside the plot when a thin top margin leaves no room above that label;
   * `"inside"` — `HaloText` at the top of the axis inside the plot.
   */
  titlePlacement?: AxisTitlePlacement;
  /**
   * `"outside"` (default) — tick labels in the margin beside the plot;
   * `"inside"` — labels sit just above their grid line inside the plot.
   */
  labelPlacement?: AxisLabelPlacement;
  /**
   * How tick values are rendered. Default: `"compact"` — `1.5M`, not `1500k`
   * and not `1500000`. Pass `"number"` for every digit.
   */
  valueFormat?: ChartValueFormat;
  /** ISO 4217 code for `valueFormat: "currency"`. Falls back to `ChartConfigProvider`, then `"USD"`. */
  currency?: string;
  /** Custom formatter for tick labels. Overrides `valueFormat` entirely when set. */
  formatValue?: (value: number) => string;
  /**
   * Unit text appended to {@link unitOn} tick(s) — `<YAxis unit="%" />` paints
   * `"80 %"` on that tick, not every tick (RM-109). The tooltip is the place a
   * unit repeats on every value (the blog's "3.4 % unemployed", not a bare
   * "3.4 %"); see `TooltipRow.unit`.
   */
  unit?: string;
  /** Which tick(s) {@link unit} paints on. Default: `"last"`. */
  unitOn?: "last" | "first" | "all";
}

// Dual-axis — RM-121
export interface YAxisProps {
  /**
   * Paint the tick labels and title in the colour of this axis' series when
   * it carries exactly ONE series; neutral otherwise (RM-121, Datawrapper's
   * "label colour: match data"). The text goes through `seriesLabelInk` — the
   * stroke mixed toward the label ink so it still reads at 4.5:1. Default `false`.
   */
  matchSeriesColor?: boolean;
  /**
   * A caption naming which scale this is, above the tick column (RM-121).
   * `"auto"` → "Left scale" / "Right scale" by `position`, through the
   * locale seam (`charts.axis.leftScale` / `charts.axis.rightScale`).
   */
  sideLabel?: ReactNode | "auto";
}

/** Resolve `sideLabel="auto"` through the locale seam. Internal. */
export function useSideLabel(
  sideLabel: ReactNode | "auto" | undefined,
  position: YAxisOrientation,
): ReactNode {
  const { t } = useLocale();
  if (sideLabel !== "auto") return sideLabel;
  return position === "right" ? t("charts.axis.rightScale") : t("charts.axis.leftScale");
}

/** A `YAxis` element's props as the axis itself reads them: aliases and defaults applied. Internal. */
export function resolveYAxisProps(rawProps: YAxisProps): YAxisProps {
  return resolveProps(Y_AXIS_PART, applyAliases(Y_AXIS_PART, withoutNonFiniteNumTicks(rawProps)));
}

export function YAxis(rawProps: YAxisProps) {
  // RM-192 (ADR 0042 A.2, rows 7, 11): the part's own alias hook — `numTicks`→`tickCount`
  // (old-wins) and `orientation`→`position` (new-wins). `withoutNonFiniteNumTicks` keeps a
  // non-finite `numTicks` from looking "set" to the generic old-wins merge (`tick-targets.ts`).
  const props = useResolvedChartProps(Y_AXIS_PART, withoutNonFiniteNumTicks(rawProps));
  // RM-117: hand the chart's series colours to an enclosing ChartFrame
  // (read by InlineChip). No visual change; a no-op outside a frame.
  useChartFrameSeriesBridge();
  const { containerRef, xScaleType } = useChartStable();
  const { density } = useChartConfig();
  const dualAxis = useContext(DualAxisContext);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const container = useChartHtmlTarget(containerRef, mounted);
  const quantitativeX = xScaleType === "linear";
  if (!container || !valueAxisIsPainted(density, { dualAxis, quantitativeX })) {
    return null;
  }

  return <YAxisInner {...props} container={container} />;
}

const YAxisInner = memo(function YAxisInner({
  yAxisId,
  position = "left",
  numTicks,
  tickCount,
  ticks: tickValuesProp,
  title,
  titlePlacement = "outside",
  labelPlacement = "outside",
  valueFormat,
  currency,
  formatValue,
  unit,
  unitOn = "last",
  matchSeriesColor = false,
  sideLabel,
  container,
}: YAxisProps & { container: ChartHtmlTarget }) {
  const still = useStaticChartPreview();
  const { margin, innerWidth, innerHeight, width, height, lines } = useChartStable();
  // RM-121: the one series this axis carries, when there is exactly one.
  const axisKey = normalizeYAxisId(yAxisId);
  const matchedInk = useMemo(() => {
    if (!matchSeriesColor) return undefined;
    const own = lines.filter((line) => normalizeYAxisId(line.yAxisId) === axisKey);
    return own.length === 1 && own[0]?.stroke ? seriesLabelInk(own[0].stroke) : undefined;
  }, [matchSeriesColor, lines, axisKey]);
  const resolvedSideLabel = useSideLabel(sideLabel, position);
  const yScale = useYScale(yAxisId);
  const isLeft = position === "left";
  const isInside = labelPlacement === "inside";

  const resolvedFormat = valueFormat;
  // RM-108: explicit `numTicks` > numeric `tickCount` > the height-derived target.
  const tickTarget = resolveYAxisTickCount(
    resolveAxisTickTarget({
      numTicks,
      tickCount,
      autoTarget: tickTargetForHeight(innerHeight),
    }),
  );
  const tickValues = useMemo(
    () => valueAxisTickValues(yScale, tickValuesProp, tickTarget),
    [yScale, tickTarget, tickValuesProp],
  );
  // #250: one unit for the whole tick set, whatever the count.
  const defaultFormat = useChartValueSetFormatter(tickValues, resolvedFormat, currency);
  const format = formatValue ?? defaultFormat;

  // `tickValues` (above) is RM-108's already-resolved set — honoring
  // `numTicks`/`tickCount`/`domain`/`scale`/an explicit `ticks` prop — so the
  // RM-109 unit logic below decorates THAT set rather than re-deriving a
  // second, independent one straight off `yScale` (which would silently drop
  // every one of those RM-108 behaviours).
  const ticks = useMemo(
    () =>
      tickValues.map((value, index) => ({
        value,
        y: (yScale(value) ?? 0) + margin.top,
        label: valueAxisTickLabel(tickValues, index, { format, unit, unitOn }),
      })),
    [tickValues, yScale, margin.top, format, unit, unitOn],
  );

  // Inside labels + inside title would stack two texts in the same top-left
  // corner; the River convention instead appends the title to the TOP tick
  // label ("2K riders"), so the unit reads with the number it qualifies.
  const titleJoinsTopLabel =
    isInside && titlePlacement === "inside" && title != null && sideLabel == null;
  const topTick =
    ticks.length > 0 ? ticks.reduce((top, tick) => (tick.y < top.y ? tick : top)) : undefined;

  // Inside labels sit in the plot, just above their grid line, flush with the
  // axis' plot edge; outside labels keep their shipped margin column.
  const columnStyle = isInside
    ? { left: margin.left, width: innerWidth }
    : isLeft
      ? { left: 0, width: margin.left }
      : { right: 0, width: margin.right };

  // RM-121: the side label leads the title ("Right scale · %"); both take the
  // matched ink (AxisTitle's own neutral ink would otherwise win).
  const titleNode =
    resolvedSideLabel != null ? (
      <>
        <span data-slot="y-axis-side-label">{resolvedSideLabel}</span>
        {title != null ? <> · {title}</> : null}
      </>
    ) : (
      title
    );
  const heading =
    matchedInk && titleNode != null ? (
      <span style={{ color: matchedInk }}>{titleNode}</span>
    ) : (
      titleNode
    );

  return (
    <>
      <ChartAxisPart axis={axisKey === DEFAULT_Y_AXIS_ID ? "y" : "y2"} side={position} />
      <ChartHtmlLayer target={container}>
        <div
          className="pointer-events-none absolute inset-0"
          data-label-placement={labelPlacement}
          data-series-color={matchedInk ? "" : undefined}
          data-slot="y-axis"
          data-tick-count={ticks.length}
          style={matchedInk ? { color: matchedInk } : undefined}
        >
          <div className="absolute top-0 bottom-0" style={columnStyle}>
            {ticks.map((tick) => (
              <div
                className="absolute flex items-center"
                key={tick.value}
                style={{
                  // RM-127 (a-4/#609): position via `transform`, not `top` — `top`
                  // is a layout property, so N ticks each transitioning it fire N
                  // independent reflows per frame. Under load the browser can miss
                  // a frame for one tick but not its neighbour, and the two
                  // desync mid-tween — briefly rendering on top of each other
                  // before both settle at their (never-conflicting) final rows.
                  // `transform` is compositor-only: every tick's move is folded
                  // into the SAME rasterized layer update, so they stay in
                  // lockstep for the whole transition, every frame.
                  top: 0,
                  transform: `translateY(${tick.y}px) ${isInside ? "translateY(-100%)" : "translateY(-50%)"}`,
                  // Still mode (#647): a tick is where it belongs in every frame.
                  transition: still
                    ? undefined
                    : `transform ${Y_AXIS_POSITION_TWEEN_MS}ms cubic-bezier(${LINE_LOADING_PULSE_EASE.join(", ")})`,
                  ...(isInside
                    ? isLeft
                      ? {
                          left: 0,
                          justifyContent: "flex-start",
                          paddingBottom: INSIDE_TICK_PADDING_PX,
                        }
                      : {
                          right: 0,
                          justifyContent: "flex-end",
                          paddingBottom: INSIDE_TICK_PADDING_PX,
                        }
                    : isLeft
                      ? {
                          right: 0,
                          justifyContent: "flex-end",
                          paddingRight: VALUE_AXIS_LABEL_PADDING_PX,
                        }
                      : {
                          left: 0,
                          justifyContent: "flex-start",
                          paddingLeft: VALUE_AXIS_LABEL_PADDING_PX,
                        }),
                }}
              >
                {/* RM-109: a unit-bearing tick ("700 km") is the widest label the
                axis paints — without `whitespace-nowrap` it wraps onto a
                second line at narrow widths and crowds the tick below it
                (same fix x-axis.tsx already has for its own tick labels). */}
                <span
                  className={cn(
                    "whitespace-nowrap text-meta",
                    // RM-121: the matched ink rides on the root's `color`.
                    matchedInk ? "text-current" : "text-chart-label",
                  )}
                >
                  {tick.label}
                  {titleJoinsTopLabel && tick.value === topTick?.value ? (
                    <>
                      {" "}
                      <span className="font-medium">{title}</span>
                    </>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
          {titleJoinsTopLabel ? null : (
            <AxisTitle
              axis={axisKey === DEFAULT_Y_AXIS_ID ? "y" : "y2"}
              height={height}
              innerHeight={innerHeight}
              innerWidth={innerWidth}
              margin={margin}
              placement={titlePlacement}
              side={position}
              topTick={topTick && { y: topTick.y, labelPlacement }}
              width={width}
            >
              {heading}
            </AxisTitle>
          )}
        </div>
      </ChartHtmlLayer>
    </>
  );
});

YAxis.displayName = "YAxis";

export default YAxis;
