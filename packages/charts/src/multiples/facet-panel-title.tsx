"use client";

import { useChartValueFormatter } from "../charts/chart-formatters";
import type { ChartValueFormat } from "../charts/value-format";

export interface FacetPanelTitleProps {
  title: string;
  /** The figure beside the title; none when it is missing. */
  value: number | null | undefined;
  format?: ChartValueFormat;
  currency?: string;
}

/** Internal: the title row of a `ChartMultiples` panel, and of a panel drawn from a spec. */
export function FacetPanelTitle({ title, value, format, currency }: FacetPanelTitleProps) {
  const print = useChartValueFormatter(format, currency);
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2">
      <span className="truncate text-caption font-medium text-foreground">{title}</span>
      {value != null ? (
        <span
          className="shrink-0 text-caption text-muted-foreground tabular-nums"
          data-slot="chart-multiples-panel-value"
        >
          {print(value)}
        </span>
      ) : null}
    </div>
  );
}
