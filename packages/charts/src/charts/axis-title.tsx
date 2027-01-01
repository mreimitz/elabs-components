"use client";

import type { ReactNode } from "react";
import { cn } from "@elabs-ai/components-ui";
import { HaloText } from "../marks/halo-text";
import { useAxisTitlePart } from "./chart-axis-part";
import type { Margin } from "./chart-context";

/**
 * Where an axis title sits (RM-108).
 * - `"inside"` — `HaloText` at the axis' far end INSIDE the plot (the River
 *   convention: top of a y axis, right end of an x axis). Costs no margin.
 * - `"outside"` — plain text in the chart margin beyond the tick labels.
 */
export type AxisTitlePlacement = "inside" | "outside";

/** Which edge of the plot an axis (and its title) belongs to. */
export type AxisSide = "left" | "right" | "top" | "bottom";

export interface AxisTitleProps {
  side: AxisSide;
  /** The part a click on the title selects when the chart has `onPartSelect`. */
  axis?: "x" | "y" | "y2";
  placement: AxisTitlePlacement;
  margin: Margin;
  innerWidth: number;
  innerHeight: number;
  width: number;
  height: number;
  /** A vertical value axis' highest tick, which an outside title keeps clear of. */
  topTick?: AxisTopTick;
  children: ReactNode;
}

// ── Crosshair label fade (RM-188) ────────────────────────────────────────────

/** Past the date pill's half width, a tick label fades back in over this many px. */
export const CROSSHAIR_LABEL_FADE_BUFFER_PX = 20;

export interface CrosshairLabelFadeInput {
  /** The label's centre, in the overlay's px. */
  x: number;
  /** The crosshair's x in the same px, or `null` with no pointer. */
  crosshairX: number | null;
  isHovering: boolean;
  /** Half the date pill's width: a label under the pill is hidden outright. */
  tickerHalfWidth: number;
  /** Hide this label outright (the hovered date is already on the pill). */
  hidden?: boolean;
}

/**
 * The opacity of a category/time tick label while the crosshair's date pill
 * sits on the axis: `0` under the pill, fading linearly back to `1` over
 * {@link CROSSHAIR_LABEL_FADE_BUFFER_PX}. The one copy `XAxis` and `BarXAxis`
 * share (it used to be pasted into each).
 */
export function crosshairLabelOpacity({
  x,
  crosshairX,
  isHovering,
  tickerHalfWidth,
  hidden = false,
}: CrosshairLabelFadeInput): number {
  if (!isHovering || crosshairX === null) return 1;
  const distance = Math.abs(x - crosshairX);
  if (distance < tickerHalfWidth) return 0;
  if (hidden) return 0;
  if (distance < tickerHalfWidth + CROSSHAIR_LABEL_FADE_BUFFER_PX) {
    return (distance - tickerHalfWidth) / CROSSHAIR_LABEL_FADE_BUFFER_PX;
  }
  return 1;
}

/** Gap between an inside title and the plot edge it hugs, in px. */
const INSIDE_INSET_PX = 4;
/** Baseline offset for an inside title hung from the top edge (≈ one cap height). */
const INSIDE_TOP_BASELINE_PX = 12;
/** The least height an outside vertical title's row takes in a thin top margin, in px. */
const TITLE_MIN_ROW_PX = 15;
/** The title's own line box (`leading-none`) at the largest density, rounded up, in px. */
const TITLE_LINE_PX = 13;
/** One `text-meta` tick line box at the largest density (`data-density="spacious"`), in px. */
const TICK_LINE_PX = 17;
/** Air between an outside vertical title and the top tick label under it, in px. */
const TITLE_TICK_GAP_PX = 1.5;
/** Padding between an inside tick label and the grid line it sits on, in px. */
export const INSIDE_TICK_PADDING_PX = 2;
/**
 * How far above the plot's top edge an OUTSIDE vertical title's row ends
 * (RM-127, a-13) — half a tick line plus air, so a tick label centred on that
 * edge never paints under it.
 */
const TITLE_TOP_TICK_CLEARANCE_PX = TICK_LINE_PX / 2 + TITLE_TICK_GAP_PX;

/** The highest tick of a vertical value axis, as its title has to clear it. */
export interface AxisTopTick {
  /** The tick's position, in container px. */
  y: number;
  /** `"outside"` labels are centred on `y`; `"inside"` labels sit above it. */
  labelPlacement: "inside" | "outside";
}

/**
 * Where an outside vertical title's row ends, in container px, or `null` when
 * the top tick label leaves no room for the title above it (#515). A top tick
 * that is clear of the title's usual row never moves it.
 */
export function outsideTitleRowEnd(marginTop: number, topTick?: AxisTopTick): number | null {
  const usual = Math.max(marginTop - TITLE_TOP_TICK_CLEARANCE_PX, TITLE_MIN_ROW_PX);
  if (!topTick) return usual;
  const reach =
    topTick.labelPlacement === "inside" ? TICK_LINE_PX + INSIDE_TICK_PADDING_PX : TICK_LINE_PX / 2;
  const end = Math.min(usual, topTick.y - reach - TITLE_TICK_GAP_PX);
  return end >= TITLE_LINE_PX ? end : null;
}

/**
 * AxisTitle — the one axis-title renderer every axis shares. Rendered INSIDE
 * the axis' portal (a positioned overlay on the chart container), so its
 * coordinates are container pixels.
 *
 * The inside variant is ink (`HaloText` is `aria-hidden`), so it carries an
 * `sr-only` copy: a title names the unit of every tick, which no other mark
 * restates.
 */
export function AxisTitle({
  side,
  axis,
  placement,
  margin,
  innerWidth,
  innerHeight,
  width,
  height,
  topTick,
  children,
}: AxisTitleProps) {
  const isVertical = side === "left" || side === "right";
  const part = useAxisTitlePart(axis, !isVertical);
  const target = part && "pointer-events-auto";
  if (children == null || children === false || children === "") {
    return null;
  }

  if (placement === "inside") {
    const plotRight = margin.left + innerWidth - INSIDE_INSET_PX;
    const plotLeft = margin.left + INSIDE_INSET_PX;
    const plotTop = margin.top + INSIDE_TOP_BASELINE_PX;
    const plotBottom = margin.top + innerHeight - INSIDE_INSET_PX;
    const anchor =
      side === "left"
        ? { x: plotLeft, y: plotTop, textAnchor: "start" as const }
        : side === "right"
          ? { x: plotRight, y: plotTop, textAnchor: "end" as const }
          : side === "top"
            ? { x: plotRight, y: plotTop, textAnchor: "end" as const }
            : { x: plotRight, y: plotBottom, textAnchor: "end" as const };
    return (
      <>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
          data-slot="axis-title"
          data-placement="inside"
          data-side={side}
          height={height}
          width={width}
        >
          <HaloText
            {...part}
            className={cn("fill-chart-label text-meta font-semibold", target)}
            textAnchor={anchor.textAnchor}
            x={anchor.x}
            y={anchor.y}
          >
            {children}
          </HaloText>
        </svg>
        <span className="sr-only">{children}</span>
      </>
    );
  }

  const rowEnd = isVertical ? outsideTitleRowEnd(margin.top, topTick) : null;

  // A top margin too thin for a title above the top tick label (#515): the
  // title moves just inside the plot, under that tick's grid line, instead of
  // printing over the label or being cut off at the chart's top edge. It stays
  // HTML, because an outside title may be any node and SVG text may not.
  if (isVertical && rowEnd === null && topTick) {
    return (
      <div
        className="absolute flex text-chart-label text-meta leading-none font-medium"
        data-placement="inside"
        data-side={side}
        data-slot="axis-title"
        style={{
          top: topTick.y + INSIDE_INSET_PX,
          // A title wider than the plot wraps rather than leaving the chart.
          maxWidth: Math.max(0, innerWidth - 2 * INSIDE_INSET_PX),
          textAlign: side,
          ...(side === "left"
            ? { left: margin.left + INSIDE_INSET_PX }
            : { right: margin.right + INSIDE_INSET_PX }),
          // The same halo `HaloText` paints, so marks and grid lines do not cut the text.
          paintOrder: "stroke",
          strokeLinejoin: "round",
          WebkitTextStroke: "3px var(--chart-background)",
        }}
      >
        <span {...part} className={cn("min-w-0 break-words", target)}>
          {children}
        </span>
      </div>
    );
  }

  return (
    <div
      className={
        isVertical
          ? // Sits right above the top tick label — unless a TOP x axis shares
            // that margin band (its tick labels would collide at the corner):
            // then it moves up to the band's first row, beside the x title.
            "absolute flex items-end text-chart-label text-meta leading-none font-medium [*:has(>[data-slot=x-axis][data-orientation=top])>[data-slot=y-axis]>&]:items-start"
          : "absolute flex text-chart-label text-meta leading-none font-medium"
      }
      data-placement="outside"
      data-side={side}
      data-slot="axis-title"
      style={
        isVertical
          ? {
              // Above the top tick label, aligned with the tick column's outer
              // edge. The row ends clear of that label's own line box (a-13).
              top: 0,
              height: rowEnd ?? TITLE_MIN_ROW_PX,
              ...(side === "left" ? { left: 0 } : { right: 0, justifyContent: "flex-end" }),
            }
          : {
              // The margin band beyond the tick labels, at the axis' far (end) side.
              ...(side === "bottom" ? { bottom: 0 } : { top: 0 }),
              insetInlineEnd: margin.right,
              justifyContent: "flex-end",
            }
      }
    >
      <span {...part} className={cn("whitespace-nowrap", target)}>
        {children}
      </span>
    </div>
  );
}
