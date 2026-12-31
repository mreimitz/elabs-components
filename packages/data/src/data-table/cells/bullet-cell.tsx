"use client";

import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { barGeometry, bulletBandOf, positionOn } from "../cell-scales";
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
  /** Qualitative ranges in ascending order; the value's own band is read out by name. */
  bands?: readonly DataTableBulletBand[];
  /** `[lo, hi]` of the track, shared by the column; always contains zero. */
  domain: readonly [number, number];
  /** Room reserved for the printed value, in `ch` — see `BarCellProps.labelWidth`. */
  labelWidth?: number;
}

/**
 * An in-cell bullet (CSS only): the value as a bar from zero, the target as an
 * upright tick taller than the bar, optional bands behind both. Shape carries
 * the difference, so it reads without colour; the target and the band's name
 * are in the text for a screen reader.
 */
export const BulletCell = forwardRef<HTMLDivElement, BulletCellProps>(function BulletCell(
  { value, label, target, targetLabel, bands, domain, labelWidth, className, ...props },
  ref,
) {
  const bar = barGeometry(value ?? Number.NaN, domain);
  const band = bulletBandOf(value, bands);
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
          {[label ? `, ${targetLabel}` : targetLabel, ...(band ? [band.label] : [])].join(", ")}
        </span>
      </span>
      <span
        aria-hidden="true"
        data-slot="bullet-cell-track"
        className={cn("relative block h-4 min-w-12 flex-1", !bands?.length && "bg-muted")}
      >
        {bands?.map((entry, i) => {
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
            backgroundColor: bar.negative ? BAR_CELL_NEGATIVE_COLOR : BAR_CELL_POSITIVE_COLOR,
          }}
        />
        {target !== null && (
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
