"use client";

import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { barGeometry, bulletBandOf, bulletBands, pastEnd, positionOn } from "../cell-scales";
import type { DataTableBulletBand } from "../column-meta";
import { BAR_CELL_NEGATIVE_COLOR, BAR_CELL_POSITIVE_COLOR } from "./bar-cell";

/**
 * The band shades, lowest band first: the two neutral rungs charts' `BulletChart`
 * uses, the only ones that stand apart from the card and from each other in every
 * theme. A third band keeps the second shade and is set off by the gap between bands.
 */
export const BULLET_CELL_BAND_COLORS = [
  "var(--chart-grid)",
  "var(--chart-ring-background)",
] as const;

export interface BulletCellProps extends HTMLAttributes<HTMLDivElement> {
  /** The number the bar draws; `null` draws no bar. */
  value: number | null;
  /** The printed (formatted) value. */
  label: string;
  /** Where the target tick stands; `null` draws none. */
  target: number | null;
  /** The target in words ("target 120"), read out after the value. */
  targetLabel: string;
  /** Qualitative ranges; the value's own band is read out by name. */
  bands?: readonly DataTableBulletBand[];
  /** `[lo, hi]` of the track, shared by the column; always contains zero. */
  domain: readonly [number, number];
  /** Room reserved for the printed value, in `ch` — see `BarCellProps.labelWidth`. */
  labelWidth?: number;
}

/**
 * The arrow past an end of the track, for a number a fixed range cannot show: a
 * solid head on the bar, an open one, as tall as the tick, for the target. When
 * both are past the same end, the larger one stands further out.
 */
function PastEndMark({
  part,
  end,
  outer,
  color,
}: {
  part: "value" | "target";
  end: "start" | "end";
  outer: boolean;
  color: string;
}) {
  const height = part === "value" ? 8 : 20;
  return (
    <svg
      data-slot={`bullet-cell-${part}-past`}
      data-end={end}
      data-outer={outer || undefined}
      viewBox={`0 0 4 ${height}`}
      width={4}
      height={height}
      className={cn(
        "absolute top-1/2 -translate-y-1/2",
        end === "end" ? "rtl:-scale-x-100" : "-scale-x-100 rtl:scale-x-100",
      )}
      style={{ [end === "end" ? "insetInlineEnd" : "insetInlineStart"]: outer ? -9 : -4 }}
    >
      {part === "value" ? (
        <path d="M0 0 4 4 0 8Z" fill={color} />
      ) : (
        <path d="M.75 1 3.25 10 .75 19" fill="none" stroke={color} strokeWidth={1.5} />
      )}
    </svg>
  );
}

/**
 * An in-cell bullet (CSS only): the value as a bar from zero, the target as an
 * upright tick taller than the bar, optional bands behind both. A number past a
 * fixed range gets an arrow outside the track instead, so a target out of reach
 * never looks met. Shape carries the difference, so it reads without colour; the
 * target and the band's name are in the text for a screen reader.
 */
export const BulletCell = forwardRef<HTMLDivElement, BulletCellProps>(function BulletCell(
  { value, label, target, targetLabel, bands: bandsProp, domain, labelWidth, className, ...props },
  ref,
) {
  const bar = barGeometry(value ?? Number.NaN, domain);
  const bands = bulletBands(bandsProp);
  const band = bulletBandOf(value, bands);
  const barColor = bar.negative ? BAR_CELL_NEGATIVE_COLOR : BAR_CELL_POSITIVE_COLOR;
  const valuePast = pastEnd(value, domain);
  const targetPast = pastEnd(target, domain);
  const bothPast = valuePast !== null && valuePast === targetPast;
  const valueFurther = Math.abs(value ?? 0) >= Math.abs(target ?? 0);
  return (
    <div
      ref={ref}
      data-slot="bullet-cell"
      data-negative={bar.negative || undefined}
      className={cn("flex min-w-0 items-center gap-2", className)}
      {...props}
    >
      <span
        data-slot="bullet-cell-value"
        className="shrink-0 whitespace-nowrap text-end tabular-nums"
        style={labelWidth ? { width: `${labelWidth}ch` } : undefined}
      >
        {label}
        <span className="sr-only">
          {[label ? `, ${targetLabel}` : targetLabel, ...(band?.label ? [band.label] : [])].join(
            ", ",
          )}
        </span>
      </span>
      <span
        aria-hidden="true"
        data-slot="bullet-cell-track"
        className={cn(
          "relative block h-4 min-w-12 flex-1",
          bands.length === 0 && "bg-chart-ring-background",
        )}
      >
        {bands.map((entry, i) => {
          const start = i === 0 ? 0 : positionOn(bands[i - 1]?.to ?? 0, domain);
          const end = i === bands.length - 1 ? 100 : positionOn(entry.to, domain);
          return (
            <span
              key={entry.to}
              data-slot="bullet-cell-band"
              className={cn("absolute inset-y-0", i > 0 && "border-s border-card")}
              style={{
                insetInlineStart: `${start}%`,
                width: `${Math.max(0, end - start)}%`,
                backgroundColor:
                  BULLET_CELL_BAND_COLORS[Math.min(i, BULLET_CELL_BAND_COLORS.length - 1)],
              }}
            />
          );
        })}
        {domain[0] < 0 && domain[1] > 0 && (
          <span
            data-slot="bullet-cell-zero"
            className="absolute -inset-y-0.5 w-px bg-border-strong"
            style={{ insetInlineStart: `${bar.zero}%` }}
          />
        )}
        <span
          data-slot="bullet-cell-bar"
          className="absolute inset-y-1"
          style={{
            insetInlineStart: `${bar.start}%`,
            width: `${bar.size}%`,
            backgroundColor: barColor,
          }}
        />
        {valuePast && (
          <PastEndMark
            part="value"
            end={valuePast}
            outer={bothPast && valueFurther}
            color={barColor}
          />
        )}
        {targetPast && (
          <PastEndMark
            part="target"
            end={targetPast}
            outer={bothPast && !valueFurther}
            color="var(--foreground)"
          />
        )}
        {target !== null && !targetPast && (
          <span
            data-slot="bullet-cell-target"
            className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 bg-foreground rtl:translate-x-1/2"
            style={{ insetInlineStart: `${positionOn(target, domain)}%` }}
          />
        )}
      </span>
    </div>
  );
});
