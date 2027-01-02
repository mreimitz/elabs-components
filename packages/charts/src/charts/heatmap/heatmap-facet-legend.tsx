"use client";

import { useMemo } from "react";

import { useChartValueFormatter, useChartValueSetFormatterFactory } from "../chart-formatters";
import type { ChartValueFormat } from "../value-format";
import { HEATMAP_CHART } from "../../definitions/heatmap-chart.definition";
import { buildHeatmapScale, buildMatrixGrid, mergeLabelOrder } from "./heatmap-chart";
import { HeatmapLegend } from "./heatmap-legend";

export interface HeatmapFacetLegendProps {
  /** Each panel's rows and the column its cells read. */
  panels: ReadonlyArray<{ rows: Record<string, unknown>[]; valueKey: string }>;
  xDataKey: string;
  yDataKey: string;
  xOrder?: string[];
  yOrder?: string[];
  valueFormat?: ChartValueFormat;
}

/**
 * The one ramp key of a faceted heatmap (#695): the range every panel shares, and a key for a
 * zero or a missing cell when any panel has one. Internal to `AutoChart`, whose heatmaps keep
 * the chart's default ramp.
 */
export function HeatmapFacetLegend({
  panels,
  xDataKey,
  yDataKey,
  xOrder,
  yOrder,
  valueFormat = HEATMAP_CHART.defaults.valueFormat,
}: HeatmapFacetLegendProps) {
  const { palette, steps, emptyValue } = HEATMAP_CHART.defaults;
  const formatValue = useChartValueFormatter(valueFormat);
  const formatValueSet = useChartValueSetFormatterFactory(valueFormat);
  const scale = useMemo(() => {
    const rows = panels.map((panel) => panel.rows);
    const columns = xOrder ?? mergeLabelOrder(rows, xDataKey);
    const lines = yOrder ?? mergeLabelOrder(rows, yDataKey);
    const grids = panels.map((panel) =>
      buildMatrixGrid(panel.rows, xDataKey, yDataKey, panel.valueKey, columns, lines),
    );
    const all = {
      cells: grids.flatMap((grid) => grid.cells),
      columns: columns.length,
      rows: lines.length,
      columnLabels: columns,
      rowLabels: lines,
      monthTicks: [],
    };
    return buildHeatmapScale(all, palette, steps, false, "none");
  }, [panels, palette, steps, xDataKey, xOrder, yDataKey, yOrder]);
  return (
    <HeatmapLegend
      continuous={scale.continuous}
      emptyValue={emptyValue}
      formatValue={formatValue}
      formatValueSet={formatValueSet}
      hi={scale.hi}
      lo={scale.lo}
      missingCount={scale.missingCount}
      swatches={scale.swatches}
      zeroCount={scale.zeroCount}
    />
  );
}
