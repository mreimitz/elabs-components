"use client";

/**
 * structured-chart.tsx — draws a sankey, network or tree spec (#681) with its
 * own container. `AutoChart` has already refused a spec with a problem
 * (`structuredSpecIssue`), so nothing here guards the shape again.
 */
import { useMemo, type ReactNode } from "react";

import {
  NetworkChart,
  type NetworkDatapointDatum,
  SankeyChart,
  SankeyLink,
  SankeyNode,
  SankeyTooltip,
  TreeChart,
} from "../charts";
import type { ChartPlotHeight, Responsive } from "../charts/chart-breakpoint";
import type { ChartDatapointClickHandler } from "../charts/chart-datapoint";
import { useChartValueFormatter } from "../charts/chart-formatters";
import type {
  NetworkChartSpec,
  SankeyChartSpec,
  StructuredChartSpec,
  TreeChartSpec,
} from "./chart-spec";
import { sankeyData, treeRoot } from "./structured-spec";

interface StructuredChartProps<Spec extends StructuredChartSpec = StructuredChartSpec> {
  spec: Spec;
  plotHeight: Responsive<ChartPlotHeight> | undefined;
  copyValueOnActivate: boolean;
  onDatapointClick: ChartDatapointClickHandler | undefined;
}

export function StructuredChart(props: StructuredChartProps): ReactNode {
  const { spec } = props;
  switch (spec.type) {
    case "sankey":
      return <SankeySpecChart {...props} spec={spec} />;
    case "network":
      return <NetworkSpecChart {...props} spec={spec} />;
    case "tree":
      return <TreeSpecChart {...props} spec={spec} />;
  }
}

/** `SankeyChart` has no datapoint layer, so it takes neither the click handler nor the copy. */
function SankeySpecChart({ spec, plotHeight }: StructuredChartProps<SankeyChartSpec>) {
  const { nodes, links } = spec;
  const formatValue = useChartValueFormatter(spec.valueFormat, spec.currency);
  const data = useMemo(() => sankeyData(nodes, links), [nodes, links]);
  return (
    <SankeyChart
      accessibleDescription={spec.description ?? spec.altText}
      accessibleLabel={spec.title}
      data={data}
      plotHeight={plotHeight}
    >
      <SankeyLink />
      <SankeyNode formatValue={formatValue} />
      <SankeyTooltip formatValue={formatValue} />
    </SankeyChart>
  );
}

function NetworkSpecChart({
  spec,
  plotHeight,
  copyValueOnActivate,
  onDatapointClick,
}: StructuredChartProps<NetworkChartSpec>) {
  return (
    <NetworkChart
      accessibleDescription={spec.description ?? spec.altText}
      accessibleLabel={spec.title}
      copyValueOnActivate={copyValueOnActivate}
      layout={spec.layout ?? "force"}
      links={spec.links}
      nodes={spec.nodes}
      onDatapointClick={
        // The host's handler reads any datum; the network's own type has no index signature.
        onDatapointClick as ChartDatapointClickHandler<NetworkDatapointDatum> | undefined
      }
      plotHeight={plotHeight}
      valueFormat={spec.valueFormat}
    />
  );
}

function TreeSpecChart({
  spec,
  plotHeight,
  copyValueOnActivate,
  onDatapointClick,
}: StructuredChartProps<TreeChartSpec>) {
  const { data: rows, idKey, parentKey, labelKey } = spec;
  const root = useMemo(
    () => treeRoot(rows, { idKey, parentKey, labelKey }),
    [rows, idKey, parentKey, labelKey],
  );
  return (
    <TreeChart
      accessibleDescription={spec.description ?? spec.altText}
      accessibleLabel={spec.title}
      copyValueOnActivate={copyValueOnActivate}
      data={root}
      onDatapointClick={onDatapointClick}
      plotHeight={plotHeight}
    />
  );
}
