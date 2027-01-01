"use client";

/**
 * structured-chart.tsx — draws a sankey, network or tree spec (#681) with its
 * own container. Loaded on demand by `structured-chart-loader.tsx`; import it
 * from nowhere else. `AutoChart` has already refused a spec with a problem
 * (`structuredSpecIssue`), so nothing here guards the shape again.
 */
import { useMemo, type ReactNode } from "react";

// Straight from their files: through the barrel, a bundler may keep them with `AutoChart`.
import { NetworkChart, type NetworkDatapointDatum } from "../charts/network/network-chart";
import { SankeyChart } from "../charts/sankey/sankey-chart";
import { SankeyLink } from "../charts/sankey/sankey-link";
import { SankeyNode } from "../charts/sankey/sankey-node";
import { SankeyTooltip } from "../charts/sankey/sankey-tooltip";
import { TreeChart } from "../charts/tree-chart";
import type { ChartPlotHeight, Responsive } from "../charts/chart-breakpoint";
import type { ChartDatapointClickHandler } from "../charts/chart-datapoint";
import { useChartLocale } from "../charts/chart-locale";
import { useChartValueFormatter } from "../charts/chart-formatters";
import type {
  NetworkChartSpec,
  SankeyChartSpec,
  StructuredChartSpec,
  TreeChartSpec,
} from "./chart-spec";
import { sankeyData, treeRoot } from "./structured-spec";

export interface StructuredChartProps<Spec extends StructuredChartSpec = StructuredChartSpec> {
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
  const { locale } = useChartLocale();
  const root = useMemo(
    () => treeRoot(rows, { idKey, parentKey, labelKey }, locale),
    [rows, idKey, parentKey, labelKey, locale],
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
