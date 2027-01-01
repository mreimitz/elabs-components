/** Fixtures for the still-mode tests (#647): one per `ChartType`, plus the explicit-only charts. */
import type { ReactElement } from "react";
import { AutoChart } from "./auto-chart";
import type { ChartSpec, ChartType } from "./chart-spec";
import {
  Bar,
  BarChart,
  BarXAxis,
  BulletChart,
  Gauge,
  NetworkChart,
  ParallelCoordinatesChart,
  Ring,
  RingChart,
  SankeyChart,
  SankeyLink,
  SankeyNode,
  TreeChart,
} from "../charts";
import { Gantt } from "../gantt";
import { ChartMultiples } from "../multiples";
import { Sparkline } from "../sparkline";

const months = ["2024-01-01", "2024-02-01", "2024-03-01", "2024-04-01"];
const series = months.map((date, i) => ({ date, a: 4 + i * 3, b: 9 - i }));
const cohorts = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    cohort: i % 2 === 0 ? "A" : "B",
    ms: 100 + ((i * 37) % 300),
  }));
const square = (id: string, x: number) => ({
  type: "Feature" as const,
  properties: { id, name: id },
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [x, 0],
        [x, 10],
        [x + 10, 10],
        [x + 10, 0],
        [x, 0],
      ],
    ],
  },
});

export const STILL_SPECS: Record<ChartType, ChartSpec> = {
  line: { type: "line", data: series, x: "date", series: ["a", "b"] },
  area: { type: "area", data: series, x: "date", series: ["a", "b"] },
  bar: {
    type: "bar",
    data: [
      { region: "North", a: 42, b: 20 },
      { region: "South", a: 31, b: 26 },
    ],
    x: "region",
    series: ["a", "b"],
  },
  pie: {
    type: "pie",
    data: [
      { label: "Direct", value: 320 },
      { label: "Organic", value: 280 },
    ],
    x: "label",
    series: ["value"],
  },
  scatter: {
    type: "scatter",
    data: [
      { price: 10, sales: 40 },
      { price: 14, sales: 31 },
      { price: 22, sales: 12 },
    ],
    x: "price",
    xType: "number",
    series: ["sales"],
  },
  radar: {
    type: "radar",
    data: [
      { skill: "Speed", a: 60, b: 30 },
      { skill: "Cost", a: 40, b: 80 },
      { skill: "Reach", a: 70, b: 50 },
    ],
    x: "skill",
    series: ["a", "b"],
  },
  funnel: {
    type: "funnel",
    data: [
      { stage: "Visitors", count: 1200 },
      { stage: "Signups", count: 480 },
      { stage: "Paid", count: 90 },
    ],
    x: "stage",
    series: ["count"],
  },
  candlestick: {
    type: "candlestick",
    data: [
      { date: "2024-01-15", open: 112, high: 119, low: 110, close: 118 },
      { date: "2024-01-16", open: 118, high: 124, low: 116, close: 113 },
      { date: "2024-01-17", open: 113, high: 121, low: 112, close: 120 },
    ],
    x: "date",
    series: ["open", "high", "low", "close"],
  },
  heatmap: {
    type: "heatmap",
    data: ["Mon", "Tue"].flatMap((day, d) =>
      ["09", "10"].map((hour, h) => ({ day, hour, visits: 5 + d * 8 + h * 3 })),
    ),
    x: "hour",
    y2: "day",
    series: ["visits"],
  },
  calendar: {
    type: "calendar",
    data: Array.from({ length: 14 }, (_, i) => ({
      date: `2024-01-${String(i + 1).padStart(2, "0")}`,
      commits: i,
    })),
    x: "date",
    series: ["commits"],
  },
  waterfall: {
    type: "waterfall",
    data: [
      { stage: "Gross", value: 480 },
      { stage: "Discounts", value: -60 },
      { stage: "Net", value: 420 },
    ],
    x: "stage",
    series: ["value"],
  },
  dumbbell: {
    type: "dumbbell",
    data: [
      { region: "North", before: 42, after: 61 },
      { region: "South", before: 31, after: 46 },
    ],
    x: "region",
    series: ["before", "after"],
  },
  unit: {
    type: "unit",
    data: [
      { group: "Cycled", share: 41 },
      { group: "Walked", share: 59 },
    ],
    x: "group",
    series: ["share"],
  },
  treemap: {
    type: "treemap",
    data: [],
    x: "name",
    series: [],
    hierarchy: {
      name: "Spend",
      children: [
        {
          name: "Cloud",
          children: [
            { name: "Compute", value: 25 },
            { name: "Storage", value: 15 },
          ],
        },
        { name: "People", children: [{ name: "Salaries", value: 60 }] },
      ],
    },
  },
  histogram: {
    type: "histogram",
    data: cohorts(40),
    x: "ms",
    series: ["ms"],
  },
  box: { type: "box", data: cohorts(40), x: "cohort", series: ["ms"], group: "cohort" },
  strip: { type: "strip", data: cohorts(20), x: "cohort", series: ["ms"], group: "cohort" },
  bump: {
    type: "bump",
    data: [
      { quarter: "Q1", team: "Alpha", rank: 1 },
      { quarter: "Q1", team: "Beta", rank: 2 },
      { quarter: "Q2", team: "Alpha", rank: 2 },
      { quarter: "Q2", team: "Beta", rank: 1 },
    ],
    x: "quarter",
    series: ["rank"],
  },
  stream: { type: "stream", data: series, x: "date", series: ["a", "b"], stacked: true },
  "diverging-bar": {
    type: "diverging-bar",
    data: [
      { question: "Useful", agree: 60, disagree: 20 },
      { question: "Fast", agree: 35, disagree: 45 },
    ],
    x: "question",
    series: ["disagree", "agree"],
  },
  "dual-axis": {
    type: "dual-axis",
    data: series.map(({ date, a, b }) => ({ date, a: a * 1000, b })),
    x: "date",
    series: [
      { key: "a", mark: "column" },
      { key: "b", mark: "line", axis: "right" },
    ],
  },
  choropleth: {
    type: "choropleth",
    geo: { type: "FeatureCollection", features: [square("West", 0), square("East", 10)] },
    match: { row: "state", feature: "id" },
    data: [
      { state: "West", rate: 12 },
      { state: "East", rate: 30 },
    ],
    x: "state",
    series: ["rate"],
  },
  parallel: {
    type: "parallel",
    // Porto's latency is missing, so its two other values are drawn as dots.
    data: [
      { product: "Atlas", price: 10, latency: 120, rating: 4 },
      { product: "Nimbus", price: 14, latency: 90, rating: 3 },
      { product: "Porto", price: 12, latency: null, rating: 5 },
    ],
    x: "product",
    series: ["price", "latency", "rating"],
  },
};

/** Charts a flat spec cannot express; rendered directly, and from a spec of their own (#681). */
export const STILL_ELEMENTS: Record<string, () => ReactElement> = {
  "sankey spec": () => (
    <AutoChart
      spec={{
        type: "sankey",
        nodes: [{ id: "a", label: "Src" }, { id: "b" }],
        links: [{ source: "a", target: "b", value: 10 }],
      }}
    />
  ),
  "network spec": () => (
    <AutoChart
      spec={{
        type: "network",
        nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
        links: [
          { source: "a", target: "b" },
          { source: "b", target: "c" },
        ],
      }}
    />
  ),
  "tree spec": () => (
    <AutoChart
      spec={{
        type: "tree",
        idKey: "id",
        parentKey: "up",
        data: [{ id: "top" }, { id: "left", up: "top" }, { id: "right", up: "top" }],
      }}
    />
  ),
  sankey: () => (
    <SankeyChart
      data={{
        nodes: [{ name: "Src" }, { name: "Dst" }],
        links: [{ source: 0, target: 1, value: 10 }],
      }}
    >
      <SankeyLink />
      <SankeyNode />
    </SankeyChart>
  ),
  network: () => (
    <NetworkChart
      layout="circular"
      links={[{ source: "a", target: "b" }]}
      nodes={[
        { id: "a", label: "Alpha", value: 9 },
        { id: "b", label: "Beta", value: 4 },
      ]}
    />
  ),
  parallel: () => (
    <ParallelCoordinatesChart
      data={[
        { product: "Atlas", price: 10, latency: 120 },
        { product: "Nimbus", price: 14, latency: 90 },
      ]}
      dimensions={[
        { key: "price", label: "Price" },
        { key: "latency", label: "Latency" },
      ]}
      entity="product"
    />
  ),
  tree: () => (
    <TreeChart data={{ name: "Engineering", children: [{ name: "Platform" }, { name: "Web" }] }} />
  ),
  ring: () => (
    <RingChart data={[{ label: "Storage", value: 60, maxValue: 100 }]}>
      <Ring index={0} />
    </RingChart>
  ),
  gauge: () => <Gauge centerValue={62} value={62} />,
  bullet: () => <BulletChart target={100} value={82} />,
  sparkline: () => <Sparkline accessibleLabel="Edits per week" values={[1, 4, 2, 8]} />,
  gantt: () => (
    <Gantt
      style={{ height: 300 }}
      tasks={[
        {
          id: "1",
          name: "Design",
          start: new Date("2024-01-01"),
          end: new Date("2024-01-10"),
          progress: 50,
        },
      ]}
    />
  ),
  multiples: () => (
    <ChartMultiples
      by="chip"
      columns={2}
      data={["Jan", "Feb", "Mar", "Apr"].flatMap((month, i) =>
        ["A100", "H100"].map((chip, c) => ({ chip, month, price: 10 + i + c * 5 })),
      )}
      dataKeys={["price"]}
      xDataKey="month"
    >
      {({ data }) => (
        <BarChart data={data} xDataKey="month">
          <Bar dataKey="price" />
          <BarXAxis />
        </BarChart>
      )}
    </ChartMultiples>
  ),
};
