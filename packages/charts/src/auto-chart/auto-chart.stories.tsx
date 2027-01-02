"use client";

import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@elabs-ai/components-ui";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ChartConfigProvider } from "../charts/chart-config-context";
import { measureTitleVsTopTick } from "../charts/axis-title.story-measure";
import { AutoChart } from "./auto-chart";
import type {
  ChartSpec,
  ChartSpecView,
  ChartType,
  NetworkChartSpec,
  SankeyChartSpec,
  TreeChartSpec,
} from "./chart-spec";
import { explainChartType } from "./infer-chart-type";

const meta = {
  title: "Charts/AutoChart",
  component: AutoChart,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof AutoChart>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Shared data fixtures ──────────────────────────────────────────────────────

// Choropleth — RM-124: eight states, each row joined to the bundled map by its
// postal code. Cooling degree days, a normal-year figure per state.
const choroplethSpecData = [
  { state: "CA", cooling: 1_290 },
  { state: "TX", cooling: 2_980 },
  { state: "FL", cooling: 3_520 },
  { state: "NY", cooling: 780 },
  { state: "IL", cooling: 1_040 },
  { state: "GA", cooling: 2_210 },
  { state: "AZ", cooling: 4_130 },
  { state: "WA", cooling: 310 },
];

const temporalData = [
  { date: "2024-01-01", revenue: 12000, expenses: 8500 },
  { date: "2024-02-01", revenue: 15200, expenses: 9100 },
  { date: "2024-03-01", revenue: 14100, expenses: 8800 },
  { date: "2024-04-01", revenue: 18300, expenses: 10200 },
  { date: "2024-05-01", revenue: 21000, expenses: 11500 },
  { date: "2024-06-01", revenue: 19800, expenses: 10900 },
];

const categoricalData = [
  { quarter: "Q1", north: 42000, south: 31000, west: 27000 },
  { quarter: "Q2", north: 48000, south: 35000, west: 31000 },
  { quarter: "Q3", north: 52000, south: 40000, west: 36000 },
  { quarter: "Q4", north: 61000, south: 46000, west: 42000 },
];

const pieData = [
  { channel: "Direct", visits: 32000 },
  { channel: "Organic", visits: 28000 },
  { channel: "Referral", visits: 19000 },
  { channel: "Social", visits: 14000 },
  { channel: "Email", visits: 7000 },
];

const scatterData = [
  { spend: 10000, conversions: 420 },
  { spend: 14000, conversions: 580 },
  { spend: 9000, conversions: 380 },
  { spend: 18000, conversions: 720 },
  { spend: 22000, conversions: 890 },
  { spend: 16000, conversions: 640 },
  { spend: 11500, conversions: 490 },
];

const radarData = [
  { metric: "Speed", teamA: 85, teamB: 70 },
  { metric: "Accuracy", teamA: 90, teamB: 82 },
  { metric: "Efficiency", teamA: 75, teamB: 88 },
  { metric: "Quality", teamA: 92, teamB: 78 },
  { metric: "Innovation", teamA: 68, teamB: 95 },
];

const funnelData = [
  { stage: "Awareness", users: 10000 },
  { stage: "Interest", users: 6800 },
  { stage: "Consideration", users: 4200 },
  { stage: "Intent", users: 2100 },
  { stage: "Purchase", users: 980 },
];

// ── Stories ───────────────────────────────────────────────────────────────────

/** Line chart inferred from temporal x data (no explicit type). */
export const LineInferred: Story = {
  args: {
    spec: {
      // type omitted — AutoChart infers "line" from ISO date strings
      data: temporalData,
      x: "date",
      series: [
        { key: "revenue", label: "Revenue" },
        { key: "expenses", label: "Expenses" },
      ],
      title: "Monthly Revenue vs Expenses",
      description: "Revenue and expenses, Jan–Jun 2024.",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

// Analytics — RM-138 / RM-139
/**
 * `spec.analytics` — the serialisable overlays an agent can ask for: here an
 * average line, the 25–75 percentile band and a linear trend with its r² in
 * the legend. No callbacks in a spec; `AutoChart` hands the list to the
 * container unchanged.
 */
export const WithAnalytics: Story = {
  args: {
    spec: {
      type: "line",
      data: temporalData,
      x: "date",
      series: [{ key: "revenue", label: "Revenue" }],
      title: "Monthly revenue, with statistics",
      legend: true,
      analytics: [
        { kind: "band", spread: { percentiles: [25, 75] }, id: "iqr" },
        { kind: "line", value: "mean", id: "mean" },
        { kind: "trend", id: "trend" },
      ],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-analytic="mean"]')).not.toBeNull();
      expect(canvasElement.querySelector('[data-analytic="iqr"]')).not.toBeNull();
      expect(
        canvasElement.querySelector('[data-slot="analytic-series"][data-analytic="trend"]'),
      ).not.toBeNull();
    });
  },
};

/** Grouped bar chart with three regional series. */
export const BarGrouped: Story = {
  args: {
    spec: {
      type: "bar",
      data: categoricalData,
      x: "quarter",
      series: [
        { key: "north", label: "North" },
        { key: "south", label: "South" },
        { key: "west", label: "West" },
      ],
      title: "Sales by Region and Quarter",
      stacked: false,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Stacked bar chart — same data, stacked mode. */
export const BarStacked: Story = {
  args: {
    spec: {
      type: "bar",
      data: categoricalData,
      x: "quarter",
      series: [
        { key: "north", label: "North" },
        { key: "south", label: "South" },
        { key: "west", label: "West" },
      ],
      title: "Stacked Regional Sales",
      stacked: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Donut chart with a center hole. */
export const Donut: Story = {
  args: {
    spec: {
      type: "pie",
      data: pieData,
      x: "channel",
      series: [{ key: "visits", label: "Visits" }],
      title: "Traffic by Channel",
      donut: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Scatter chart with numeric x (ad spend vs conversions). */
export const Scatter: Story = {
  args: {
    spec: {
      type: "scatter",
      data: scatterData,
      x: "spend",
      xType: "number",
      series: [{ key: "conversions", label: "Conversions" }],
      title: "Ad Spend vs Conversions",
      legend: false,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    // RM-127 (a-4): the rows are NOT sorted by spend, so tick rows chosen in
    // data order used to land two labels ~27 px apart and print through each
    // other. Ticks are picked by painted x now — no two label boxes may touch.
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="x-axis"] span').length).toBeGreaterThan(1),
    );
    const boxes = [...canvasElement.querySelectorAll('[data-slot="x-axis"] span')]
      .map((node) => node.getBoundingClientRect())
      .sort((a, b) => a.left - b.left);
    for (let i = 1; i < boxes.length; i++) {
      const previous = boxes[i - 1];
      const current = boxes[i];
      if (!previous || !current) continue;
      expect(current.left).toBeGreaterThan(previous.right);
    }
  },
};

/** Radar chart comparing two teams across five metrics. */
export const Radar: Story = {
  args: {
    spec: {
      type: "radar",
      data: radarData,
      x: "metric",
      series: [
        { key: "teamA", label: "Team A" },
        { key: "teamB", label: "Team B" },
      ],
      title: "Team Performance Radar",
      description: "Five performance metrics across two teams.",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Funnel chart showing a conversion pipeline. */
export const Funnel: Story = {
  args: {
    spec: {
      type: "funnel",
      data: funnelData,
      x: "stage",
      series: [{ key: "users", label: "Users" }],
      title: "Conversion Funnel",
      orientation: "horizontal",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Currency-formatted y-axis via the `valueFormat` hint (line chart). */
export const CurrencyFormatted: Story = {
  args: {
    spec: {
      type: "line",
      data: temporalData,
      x: "date",
      series: [
        { key: "revenue", label: "Revenue" },
        { key: "expenses", label: "Expenses" },
      ],
      title: "Revenue vs Expenses (USD)",
      valueFormat: "currency",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/**
 * `valueFormat` and the series label reach the hover readout and the spoken name of
 * each point, not only the axis: a churn of 0.0346 reads "Logo churn 3.5%".
 */
export const PercentReadout: Story = {
  args: {
    spec: {
      type: "line",
      data: [
        { week: "2026-06-19", churn: 0.0412 },
        { week: "2026-06-26", churn: 0.0361 },
        { week: "2026-07-03", churn: 0.0299 },
        { week: "2026-07-10", churn: 0.0346 },
      ],
      x: "week",
      series: [{ key: "churn", label: "Logo churn" }],
      title: "Weekly logo churn",
      valueFormat: "percent",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const point = await within(canvasElement).findByRole("button", {
      name: "Logo churn, Jul 10, 2026: 3.5%",
    });
    point.focus();
    // The chart answers focus only once its entrance has played, which outlasts the
    // default one-second wait.
    await waitFor(
      () =>
        expect(canvasElement.querySelector('[data-slot="chart-tooltip-box"]')).toHaveTextContent(
          "Logo churn3.5%",
        ),
      { timeout: 5000 },
    );
  },
};

/**
 * Values are compacted on the axis and in the tooltip, so the exact figure has
 * to stay reachable: `AutoChart` defaults `copyValueOnActivate` to `true`, which
 * mounts the keyboard datapoint layer (real buttons OUTSIDE the aria-hidden
 * `<svg>`) and a persistent polite live region for the "copied" announcement.
 * Clicking or pressing Enter on a point copies its exact value.
 */
export const CopyExactValue: Story = {
  args: {
    spec: {
      type: "bar",
      data: [
        { region: "North", revenue: 50012102.632741 },
        { region: "South", revenue: 31448901.11 },
        { region: "West", revenue: 27004512.5 },
      ],
      x: "region",
      series: [{ key: "revenue", label: "Revenue" }],
      title: "Revenue by region",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // One tab stop for the whole chart, named per point — not 3 buttons in the
    // tab order, and not a focusable node inside the aria-hidden <svg>.
    const point = await canvas.findByRole("button", { name: /North.*50,012,102\.632741/ });
    point.focus();
    await expect(point).toHaveFocus();
    // The live region is mounted from first paint (ARIA22), empty until a copy.
    const status = canvasElement.querySelector('[role="status"][aria-live="polite"]');
    await expect(status).not.toBeNull();
  },
};

/**
 * `copyValueOnActivate={false}` opts the tile out entirely — no datapoint layer,
 * no live region, and the chart's DOM is what it was before the feature existed.
 */
export const CopyExactValueDisabled: Story = {
  args: {
    spec: {
      type: "bar",
      data: [
        { region: "North", revenue: 50012102.632741 },
        { region: "South", revenue: 31448901.11 },
      ],
      x: "region",
      series: [{ key: "revenue", label: "Revenue" }],
      title: "Revenue by region",
    } satisfies ChartSpec,
    plotHeight: 280,
    copyValueOnActivate: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: /North/ })).toBeNull();
  },
};

/**
 * A type outside the `ChartType` union renders a `ChartFallback`. `sankey` is
 * one of the four shapes AutoChart deliberately never infers or renders — a
 * flat spec cannot express a node/link graph unambiguously, so it stays
 * explicit-container-only.
 *
 * The panel speaks to the reader (“This chart can’t be displayed.”) and is a
 * settled result, not a live region; the type name goes to a dev console
 * warning instead (#304).
 */
export const UnsupportedFallback: Story = {
  args: {
    spec: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- deliberately out-of-catalogue type so the story exercises ChartFallback
      type: "chord" as any,
      data: categoricalData,
      x: "quarter",
      series: [{ key: "north", label: "North" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const fallback = canvasElement.querySelector('[data-slot="chart-fallback"]');
    await expect(fallback).toHaveAttribute("data-kind", "unsupported");
    await expect(fallback).toHaveTextContent("This chart can’t be displayed.");
    await expect(fallback).not.toHaveAttribute("aria-live");
    await expect(fallback?.textContent ?? "").not.toMatch(/chord|supported/i);
  },
};

/** Empty data array renders a "No data to display" fallback. */
export const EmptyData: Story = {
  args: {
    spec: {
      data: [],
      x: "date",
      series: [{ key: "revenue", label: "Revenue" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/** Loading vs ready (#268) — a layout-shaped skeleton at the chart's normal height. */
export const Loading: Story = {
  args: {
    spec: {
      data: temporalData,
      x: "date",
      series: [{ key: "revenue", label: "Revenue" }],
    } satisfies ChartSpec,
    plotHeight: 280,
    loading: true,
  },
};

/**
 * InChatConversation — shows AutoChart embedded inside an AI tool-call output.
 *
 * Uses a minimal token-styled mock shell (plain divs) instead of the full
 * `@elabs-ai/components-ai` Conversation/Message/Tool stack, keeping this story self-contained
 * within the `@elabs-ai/components-charts` package (which does NOT depend on `@elabs-ai/components-ai`).
 *
 * The REAL composition with `@elabs-ai/components-ai`'s Conversation/Message/Tool/ToolOutput
 * components lives in the copy-owned `ai-chart` registry block
 * (`registry/blocks/ai-chart/`) — a registry block may import both siblings,
 * whereas a package (and therefore a package's story) may not. See
 * `research/ai-charts/01-ai-chart-integration-plan.md`.
 */
export const InChatConversation: Story = {
  render: () => {
    const chartSpec: ChartSpec = {
      type: "bar",
      data: [
        { month: "Jan", revenue: 42000 },
        { month: "Feb", revenue: 51000 },
        { month: "Mar", revenue: 47000 },
        { month: "Apr", revenue: 63000 },
      ],
      x: "month",
      series: [{ key: "revenue", label: "Revenue" }],
      title: "Monthly Revenue",
      legend: false,
    };

    return (
      <div className="mx-auto max-w-2xl space-y-3 rounded-lg border border-border bg-card p-4">
        {/* Simulated user message */}
        <div className="flex justify-end">
          <div className="max-w-xs rounded-lg bg-primary px-3 py-2 text-body text-primary-foreground">
            Show me the revenue trend for Q1 2024
          </div>
        </div>
        {/* Simulated assistant message with tool output */}
        <div className="space-y-2">
          <div className="rounded-lg border border-border bg-surface-muted px-3 py-2">
            <div className="mb-1 text-meta font-medium text-muted-foreground">
              Tool: generate_chart
            </div>
            <AutoChart spec={chartSpec} plotHeight={240} />
          </div>
          <div className="max-w-prose text-body text-foreground">
            Here is the monthly revenue for Q1 2024. Revenue grew steadily from $42K in January to
            $63K in April.
          </div>
        </div>
      </div>
    );
  },
  // No args needed — fully self-contained render
  args: {
    spec: {
      data: [],
      x: "month",
      series: [],
    },
  },
};

// ── RM-038: the thirteen new families, chosen by data shape ──────────────────
//
// Every story below omits `type`. The caption under each chart is the real
// `explainChartType(spec).reason` string, so the page shows WHY a picture was
// chosen, and the play function asserts the choice against the rendered DOM.

const inferenceCaptionId = "auto-chart-inference";

/**
 * One inference story: render the spec with no `type`, print the reason, and
 * assert in `play` that the shape really chose `expected` — and that the
 * rendered result is a chart rather than the fallback panel.
 */
function inferenceStory(spec: ChartSpec, expected: ChartType, rule: string): Story {
  return {
    args: { spec, plotHeight: 280 },
    render: (args) => {
      const explained = explainChartType(args.spec);
      return (
        <div className="flex flex-col gap-2">
          <AutoChart {...args} />
          <p className="text-meta text-muted-foreground" data-testid={inferenceCaptionId}>
            {explained.reason}
          </p>
        </div>
      );
    },
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      const explained = explainChartType(args.spec);
      await expect(explained.type).toBe(expected);
      await expect(explained.rule).toBe(rule);
      // …and the page really says so, so a reason that never reached the DOM
      // cannot pass this story.
      const caption = await canvas.findByTestId(inferenceCaptionId);
      await expect(caption).toHaveTextContent(explained.reason);
      await expect(caption).toHaveTextContent(expected);
      // A type with no render branch would show the fallback message instead.
      await expect(canvasElement.querySelector('[data-slot="chart-fallback"]')).toBeNull();
    },
  };
}

/** Daily rows for the calendar story — a full year of one measure. */
const dailyCommits = Array.from({ length: 366 }, (_, i) => ({
  date: new Date(Date.UTC(2024, 0, 1) + i * 86_400_000).toISOString().slice(0, 10),
  commits: (i * 7) % 11,
}));

/** OHLC columns on a date axis are candles, never a line. */
export const CandlestickInferred: Story = inferenceStory(
  {
    data: [
      { date: "2024-01-31", open: 112, high: 119, low: 110, close: 118 },
      { date: "2024-02-29", open: 118, high: 124, low: 116, close: 121 },
      { date: "2024-03-28", open: 121, high: 126, low: 118, close: 119 },
      { date: "2024-04-30", open: 119, high: 122, low: 114, close: 115 },
      { date: "2024-05-31", open: 115, high: 128, low: 113, close: 127 },
    ],
    x: "date",
    series: ["open", "high", "low", "close"],
    title: "ACME, monthly candles",
  },
  "candlestick",
  "ohlc",
);

/** A nested hierarchy is the one shape only a treemap can read. */
export const TreemapInferred: Story = inferenceStory(
  {
    data: [],
    x: "name",
    series: [],
    hierarchy: {
      name: "Cloud spend",
      children: [
        {
          name: "Compute",
          children: [
            { name: "EC2", value: 420 },
            { name: "Lambda", value: 90 },
          ],
        },
        {
          name: "Storage",
          children: [
            { name: "S3", value: 260 },
            { name: "Glacier", value: 40 },
          ],
        },
      ],
    },
    title: "Cloud spend by service",
  },
  "treemap",
  "hierarchy",
);

/**
 * `palette` on a treemap spec (#306): colour is a DATA encoding here —
 * `"categorical"` encodes the top-level group, `"sequential"` the leaf value,
 * `"mono"` (the default) nothing. Everything else about the spec is unchanged.
 */
export const TreemapPalette: Story = {
  args: {
    plotHeight: 280,
    spec: {
      type: "treemap",
      data: [],
      x: "name",
      series: [],
      palette: "categorical",
      hierarchy: {
        name: "Cloud spend",
        children: [
          {
            name: "Compute",
            children: [
              { name: "EC2", value: 420 },
              { name: "Lambda", value: 90 },
            ],
          },
          {
            name: "Storage",
            children: [
              { name: "S3", value: 260 },
              { name: "Glacier", value: 40 },
            ],
          },
        ],
      },
      title: "Cloud spend by service",
    },
  },
  play: async ({ canvasElement }) => {
    const leaves = await waitFor(() => {
      const found = canvasElement.querySelectorAll("[data-treemap-leaf-id]");
      if (found.length !== 4) {
        throw new Error("treemap leaves not laid out yet");
      }
      return Array.from(found);
    });
    // Categorical: one fill per top-level group, never the mono single shade.
    await expect(new Set(leaves.map((leaf) => leaf.getAttribute("fill"))).size).toBe(2);
  },
};

/**
 * Long `(period, entity, rank)` rows DECLARED as a ranking. Without the
 * declaration the identical shape reads as a heatmap — the two cannot be told
 * apart structurally, which is why the ranking rule runs first and asks for a
 * signal.
 */
export const BumpInferred: Story = inferenceStory(
  {
    data: [
      { quarter: "Q1", team: "Alpha", rank: 1 },
      { quarter: "Q1", team: "Beta", rank: 2 },
      { quarter: "Q1", team: "Gamma", rank: 3 },
      { quarter: "Q2", team: "Alpha", rank: 3 },
      { quarter: "Q2", team: "Beta", rank: 1 },
      { quarter: "Q2", team: "Gamma", rank: 2 },
      { quarter: "Q3", team: "Alpha", rank: 2 },
      { quarter: "Q3", team: "Beta", rank: 3 },
      { quarter: "Q3", team: "Gamma", rank: 1 },
    ],
    x: "quarter",
    series: ["rank"],
    title: "Team standings by quarter",
  },
  "bump",
  "ranking",
);

/** A year of dated rows is more days than a line can resolve. */
export const CalendarInferred: Story = inferenceStory(
  { data: dailyCommits, x: "date", series: ["commits"], title: "Commits, 2024" },
  "calendar",
  "calendar",
);

/** Stacked bands over time read as a streamgraph, not as lines. */
export const StreamInferred: Story = inferenceStory(
  {
    data: [
      { date: "2024-01-01", mobile: 12, desktop: 20, tablet: 6 },
      { date: "2024-02-01", mobile: 18, desktop: 19, tablet: 7 },
      { date: "2024-03-01", mobile: 24, desktop: 17, tablet: 5 },
      { date: "2024-04-01", mobile: 30, desktop: 16, tablet: 4 },
      { date: "2024-05-01", mobile: 34, desktop: 15, tablet: 6 },
    ],
    x: "date",
    series: ["mobile", "desktop", "tablet"],
    stacked: true,
    title: "Sessions by device",
  },
  "stream",
  "stream",
);

/** Two categorical keys and one measure make a matrix, whatever the row count. */
export const HeatmapInferred: Story = inferenceStory(
  {
    data: [
      { day: "Mon", hour: "09", visits: 12 },
      { day: "Mon", hour: "12", visits: 30 },
      { day: "Mon", hour: "17", visits: 22 },
      { day: "Tue", hour: "09", visits: 9 },
      { day: "Tue", hour: "12", visits: 34 },
      { day: "Tue", hour: "17", visits: 26 },
      { day: "Wed", hour: "09", visits: 15 },
      { day: "Wed", hour: "12", visits: 28 },
      { day: "Wed", hour: "17", visits: 31 },
    ],
    x: "day",
    series: ["visits"],
    title: "Visits by weekday and hour",
  },
  "heatmap",
  "matrix",
);

/** Two measures whose names read as before/after are one measure twice. */
export const DumbbellInferred: Story = inferenceStory(
  {
    data: [
      { region: "North", before: 42, after: 61 },
      { region: "South", before: 31, after: 46 },
      { region: "West", before: 27, after: 42 },
      { region: "East", before: 38, after: 35 },
    ],
    x: "region",
    series: [
      { key: "before", label: "before" },
      { key: "after", label: "after" },
    ],
    title: "Coverage before and after rollout",
  },
  "dumbbell",
  "before-after",
);

/** A bare column of observations has no category to plot against. */
export const HistogramInferred: Story = inferenceStory(
  {
    data: Array.from({ length: 120 }, (_, i) => ({ ms: 80 + ((i * 37) % 420) })),
    x: "ms",
    series: ["ms"],
    title: "Response time",
  },
  "histogram",
  "distribution-histogram",
);

/** Few enough records per group and every one can still be drawn. */
export const StripInferred: Story = inferenceStory(
  {
    data: Array.from({ length: 60 }, (_, i) => ({
      cohort: ["A", "B", "C"][i % 3] as string,
      ms: 90 + ((i * 53) % 380),
    })),
    x: "cohort",
    series: ["ms"],
    group: "cohort",
    title: "Response time by cohort",
  },
  "strip",
  "distribution-strip",
);

/** Past ~200 records a group, the summary reads better than the records. */
export const BoxInferred: Story = inferenceStory(
  {
    data: Array.from({ length: 900 }, (_, i) => ({
      cohort: ["A", "B", "C"][i % 3] as string,
      ms: 90 + ((i * 53) % 380),
    })),
    x: "cohort",
    series: ["ms"],
    group: "cohort",
    title: "Response time by cohort",
  },
  "box",
  "distribution-box",
);

/**
 * A total/net/gross checkpoint row makes these deltas rather than categories —
 * and it outranks the diverging rule, which this same data also satisfies.
 */
export const WaterfallInferred: Story = inferenceStory(
  {
    data: [
      { stage: "Gross revenue", value: 480 },
      { stage: "Discounts", value: -60 },
      { stage: "Refunds", value: -25 },
      { stage: "Net total", value: 395 },
    ],
    x: "stage",
    series: ["value"],
    title: "Gross to net",
  },
  "waterfall",
  "steps",
);

/** A single measure that crosses zero: the baseline is the story. */
export const DivergingBarInferred: Story = inferenceStory(
  {
    data: [
      { region: "North", change: 12 },
      { region: "South", change: -8 },
      { region: "West", change: 4 },
      { region: "East", change: -3 },
      { region: "Central", change: 9 },
    ],
    x: "region",
    series: [{ key: "change", label: "Change" }],
    title: "Year-on-year change",
  },
  "diverging-bar",
  "signed",
);

/**
 * The same shares that would draw a pie draw countable marks instead once the
 * spec asks for the editorial register — `emphasis: "editorial"` is the only
 * difference between this story and a pie.
 */
export const UnitInferred: Story = inferenceStory(
  {
    data: [
      { mode: "Cycled", share: 41 },
      { mode: "Walked", share: 35 },
      { mode: "Drove", share: 12 },
      { mode: "Bus", share: 12 },
    ],
    x: "mode",
    series: ["share"],
    emphasis: "editorial",
    title: "How people got to work",
  },
  "unit",
  "waffle",
);

/**
 * `AutoChart`'s own `plotHeight` prop, forwarded straight to `UnitChart`'s
 * `plotHeight` (not the deprecated `height` alias) — a regression lock for G1
 * (RM-183 review round 2): a `ChartPlotBox` bug erased every resolved plot
 * height on `layout="waffle"`/`"field"`, collapsing this to the 100px content
 * floor regardless of the 400px asked for here.
 */
export const UnitPlotHeight: Story = {
  name: "Unit plotHeight forwarding (400px)",
  render: () => (
    <div className="w-full max-w-[600px]">
      <AutoChart
        plotHeight={400}
        spec={{
          data: [
            { mode: "Cycled", share: 41 },
            { mode: "Walked", share: 35 },
            { mode: "Drove", share: 12 },
            { mode: "Bus", share: 12 },
          ],
          x: "mode",
          series: ["share"],
          emphasis: "editorial",
          title: "How people got to work",
        }}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const plot = canvasElement.querySelector('[data-slot="unit-chart-plot"]');
    if (!(plot instanceof HTMLElement)) throw new Error('[data-slot="unit-chart-plot"] not found');
    const height = plot.getBoundingClientRect().height;
    await expect(height).toBeGreaterThanOrEqual(399);
    await expect(height).toBeLessThanOrEqual(401);
  },
};

/**
 * A series known only by its column key (no `label`) is NOT end-labelled
 * (RM-110), so the legend engine's default shows a legend — forwarded
 * through `spec.legend` into `LineChart`'s own `legend` prop
 * (`LEGEND_ENGINE_TYPES`), never a second, `AutoChart`-owned implementation.
 * The rendered `.legend-container` is byte-identical to an explicit
 * `<LineChart legend>` built from the same normalized series (see
 * `auto-chart.test.tsx`'s "renders the identical legend DOM…" test, and
 * `LineChart`'s own `LegendToggle` story for the equivalent explicit call).
 */
export const LineLegendFromColumnKeys: Story = {
  args: {
    spec: {
      type: "line",
      data: [
        { date: "2024-01-01", ebikes: 10, cargo: 4 },
        { date: "2024-02-01", ebikes: 14, cargo: 6 },
        { date: "2024-03-01", ebikes: 19, cargo: 9 },
      ],
      x: "date",
      series: [{ key: "ebikes" }, { key: "cargo" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

/**
 * `ChartSpec.facet` (RM-120) splits one line spec into a grid, one panel per
 * `region` — and `legend: true` (RM-118) shows ONE shared `Chart legend`
 * above the whole grid, not one per panel and not the old per-chart
 * `AutoLegend` a faceted spec briefly lost across the wave-2 branch merge.
 */
export const LineFacetedLegend: Story = {
  args: {
    spec: {
      type: "line",
      data: [
        { date: "2024-01-01", region: "North", revenue: 12000, expenses: 8500 },
        { date: "2024-02-01", region: "North", revenue: 15200, expenses: 9100 },
        { date: "2024-03-01", region: "North", revenue: 14100, expenses: 8800 },
        { date: "2024-01-01", region: "South", revenue: 9000, expenses: 6200 },
        { date: "2024-02-01", region: "South", revenue: 10400, expenses: 6800 },
        { date: "2024-03-01", region: "South", revenue: 9700, expenses: 6500 },
      ],
      x: "date",
      series: [{ key: "revenue" }, { key: "expenses" }],
      facet: { by: "region" },
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await waitFor(() => canvas.getAllByRole("group", { name: "Chart legend" }));
    await expect(groups).toHaveLength(1);
    const legend = groups[0];
    await expect(within(legend).getByText("revenue")).toBeInTheDocument();
    await expect(within(legend).getByText("expenses")).toBeInTheDocument();

    // Browser proof (RM-118 x RM-120 regression fix): the legend box sits
    // above the grid box, not beside or inside it.
    const grid = canvasElement.querySelector('[data-slot="chart-multiples"]');
    if (!grid) throw new Error("expected the ChartMultiples grid to be present");
    const legendBox = legend.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    console.log(
      "[RM-118 facet legend proof]",
      JSON.stringify({
        legendRootCount: groups.length,
        itemTexts: Array.from(legend.querySelectorAll(":scope > *")).map((el) => el.textContent),
        legendBox: { top: legendBox.top, bottom: legendBox.bottom, height: legendBox.height },
        gridBox: { top: gridBox.top, bottom: gridBox.bottom, height: gridBox.height },
      }),
    );
    await expect(legendBox.bottom).toBeLessThanOrEqual(gridBox.top);
  },
};

/**
 * RM-118 Part B × RM-120, sitting 2: `bar` joined `LEGEND_ENGINE_TYPES` this
 * wave, so a faceted bar spec gets the same fix as `LineFacetedLegend` above —
 * ONE shared `Chart legend` over the whole grid, never one per panel.
 */
export const BarFacetedLegend: Story = {
  args: {
    spec: {
      type: "bar",
      data: [
        { quarter: "Q1", region: "North", revenue: 40, profit: 12 },
        { quarter: "Q2", region: "North", revenue: 44, profit: 14 },
        { quarter: "Q3", region: "North", revenue: 47, profit: 15 },
        { quarter: "Q1", region: "South", revenue: 30, profit: 9 },
        { quarter: "Q2", region: "South", revenue: 33, profit: 10 },
        { quarter: "Q3", region: "South", revenue: 35, profit: 11 },
      ],
      x: "quarter",
      series: [{ key: "revenue" }, { key: "profit" }],
      facet: { by: "region" },
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await waitFor(() => canvas.getAllByRole("group", { name: "Chart legend" }));
    await expect(groups).toHaveLength(1);
    const legend = groups[0];
    await expect(within(legend).getByText("revenue")).toBeInTheDocument();
    await expect(within(legend).getByText("profit")).toBeInTheDocument();

    // Browser proof: the legend box sits above the grid box, not beside,
    // inside, or duplicated per panel.
    const grid = canvasElement.querySelector('[data-slot="chart-multiples"]');
    if (!grid) throw new Error("expected the ChartMultiples grid to be present");
    const legendBox = legend.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    console.log(
      "[RM-118 Part B facet legend proof]",
      JSON.stringify({
        legendRootCount: groups.length,
        itemTexts: Array.from(legend.querySelectorAll(":scope > *")).map((el) => el.textContent),
        legendBox: { top: legendBox.top, bottom: legendBox.bottom, height: legendBox.height },
        gridBox: { top: gridBox.top, bottom: gridBox.bottom, height: gridBox.height },
      }),
    );
    await expect(legendBox.bottom).toBeLessThanOrEqual(gridBox.top);
    await expect(grid.querySelectorAll('[role="group"][aria-label="Chart legend"]')).toHaveLength(
      0,
    );
  },
};

/**
 * RM-118 Part B × RM-120, sitting 2 (fix round 1, item 3): the pie half of
 * `BarFacetedLegend` above — same ONE-shared-`Chart legend`-over-the-grid
 * treatment, but the items must be the slice CATEGORIES (deduped across
 * panels via `pieRows`, the same source the retired `<AutoLegend>` used),
 * never the value column and never one legend per panel. This is the exact
 * regression class the sitting-2 `legendItems`-not-`series` fix in
 * `auto-chart.tsx` guards — see the matching unit tests in
 * `auto-chart.test.tsx`'s "AutoChart faceted pie legend" block.
 */
export const PieFacetedLegend: Story = {
  args: {
    spec: {
      type: "pie",
      data: [
        { region: "North", channel: "Direct", share: 42 },
        { region: "North", channel: "Organic", share: 33 },
        { region: "North", channel: "Referral", share: 25 },
        { region: "South", channel: "Direct", share: 38 },
        { region: "South", channel: "Organic", share: 36 },
        { region: "South", channel: "Referral", share: 26 },
      ],
      x: "channel",
      series: ["share"],
      facet: { by: "region" },
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await waitFor(() => canvas.getAllByRole("group", { name: "Chart legend" }));
    await expect(groups).toHaveLength(1);
    const legend = groups[0];
    await expect(within(legend).getByText("Direct")).toBeInTheDocument();
    await expect(within(legend).getByText("Organic")).toBeInTheDocument();
    await expect(within(legend).getByText("Referral")).toBeInTheDocument();
    // Never the value column, and never one row per panel (would be 6, not 3).
    await expect(within(legend).queryByText("share")).not.toBeInTheDocument();
    await expect(legend.querySelectorAll(":scope > *")).toHaveLength(3);

    // Browser proof: the legend box sits above the grid box, not beside,
    // inside, or duplicated per panel.
    const grid = canvasElement.querySelector('[data-slot="chart-multiples"]');
    if (!grid) throw new Error("expected the ChartMultiples grid to be present");
    const legendBox = legend.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    console.log(
      "[RM-118 Part B pie facet legend proof]",
      JSON.stringify({
        legendRootCount: groups.length,
        itemTexts: Array.from(legend.querySelectorAll(":scope > *")).map((el) => el.textContent),
        legendBox: { top: legendBox.top, bottom: legendBox.bottom, height: legendBox.height },
        gridBox: { top: gridBox.top, bottom: gridBox.bottom, height: gridBox.height },
      }),
    );
    await expect(legendBox.bottom).toBeLessThanOrEqual(gridBox.top);
    await expect(grid.querySelectorAll('[role="group"][aria-label="Chart legend"]')).toHaveLength(
      0,
    );
  },
};

// Dual-axis — RM-121
const dualAxisSpecData = [
  { month: "2024-01-01", orders: 182, conversion: 2.4 },
  { month: "2024-02-01", orders: 236, conversion: 3.1 },
  { month: "2024-03-01", orders: 311, conversion: 3.6 },
  { month: "2024-04-01", orders: 287, conversion: 4.2 },
  { month: "2024-05-01", orders: 402, conversion: 5.3 },
  { month: "2024-06-01", orders: 468, conversion: 6.1 },
];

/** Tick label rows (px, from each tick's own `top`) of the value axis on `side`. */
function dualAxisTickRows(root: HTMLElement, side: "left" | "right"): number[] {
  const axis = Array.from(root.querySelectorAll<HTMLElement>('[data-slot="y-axis"]')).find((el) => {
    const column = el.firstElementChild as HTMLElement | null;
    return side === "left" ? column?.style.left === "0px" : column?.style.right === "0px";
  });
  return Array.from(axis?.querySelectorAll<HTMLElement>(":scope > div > div") ?? []).map((tick) =>
    Math.round(Number.parseFloat(tick.style.top)),
  );
}

/**
 * `type: "dual-axis"`: order counts as columns on the left scale, the
 * conversion rate as a line on the right. `axes.y2.align: "ticks"` puts both
 * scales on the same gridlines; the legend splits by side and the tooltip is
 * a table with a header per axis.
 */
export const DualAxisSpec: Story = {
  args: {
    spec: {
      type: "dual-axis",
      data: dualAxisSpecData,
      x: "month",
      series: [
        { key: "orders", label: "Orders", mark: "column" },
        { key: "conversion", label: "Conversion", axis: "right" },
      ],
      axes: { y2: { align: "ticks", title: "Conversion rate, %" } },
      title: "Orders and conversion rate",
      description:
        "Monthly orders (left scale) and conversion rate in percent (right scale), January to June 2024.",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const left = dualAxisTickRows(canvasElement, "left");
      expect(left.length).toBeGreaterThanOrEqual(3);
      expect(dualAxisTickRows(canvasElement, "right")).toEqual(left);
    });
    const rows = canvasElement.querySelectorAll('[data-slot="chart-legend-split-row"]');
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveTextContent("Left scale");
    await expect(rows[1]).toHaveTextContent("Right scale");
    // a-3: a column is a band, not a point. Centred on a point scale the first
    // and last bar hung 29.3 px outside the plot at 900 px, which also gave
    // the page a 23 px horizontal scrollbar and printed the axis ticks over
    // the bar fill. No bar may leave the plot's own box.
    const plot = canvasElement.querySelector("svg")?.getBoundingClientRect();
    await expect(plot).toBeDefined();
    const bars = [...canvasElement.querySelectorAll(".series-bar rect")];
    await expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      const box = bar.getBoundingClientRect();
      await expect(box.left).toBeGreaterThanOrEqual((plot?.left ?? 0) - 0.5);
      await expect(box.right).toBeLessThanOrEqual((plot?.right ?? 0) + 0.5);
    }
    // #515: the right axis' top tick sits on the plot's top edge, under its title.
    await waitFor(() =>
      expect(measureTitleVsTopTick(canvasElement)).toEqual([
        { side: "right", overlap: 0, aboveChart: 0 },
      ]),
    );
  },
};

/** A dual-axis spec with no line series cannot be drawn honestly: `ChartFallback` says so. */
export const DualAxisSpecWithoutLine: Story = {
  args: {
    spec: {
      type: "dual-axis",
      data: dualAxisSpecData,
      x: "month",
      series: [
        { key: "orders", label: "Orders", mark: "column" },
        { key: "conversion", label: "Conversion", mark: "area", axis: "right" },
      ],
      title: "Orders and conversion rate",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-kind="unsupported"]')).not.toBeNull();
  },
};

// Locale — #676
const localeSpec: ChartSpec = {
  type: "line",
  data: [
    { date: "2024-01-01", revenue: 1234.5 },
    { date: "2024-03-01", revenue: 1875.25 },
    { date: "2024-05-01", revenue: 1650.75 },
    { date: "2024-07-01", revenue: 2310.5 },
    { date: "2024-10-01", revenue: 2788.25 },
    { date: "2024-12-01", revenue: 3120.75 },
  ],
  x: "date",
  series: [{ key: "revenue", label: "Revenue" }],
  valueFormat: "number",
  dateFormat: "month",
};

/**
 * `spec.locale` sets the locale of ONE chart: the same rows read `Mai 24` and `2.000` on
 * the left, `May 24` and `2,000` on the right, whatever the app around them uses. The third chart
 * passes `Intl.DateTimeFormat` options as `dateFormat`, so the locale also decides the
 * order of day, month and year.
 */
export const LocalePerChart: Story = {
  args: { spec: localeSpec },
  render: () => (
    <div className="grid gap-8 lg:grid-cols-2">
      <div data-testid="german">
        <AutoChart
          plotHeight={220}
          spec={{ ...localeSpec, title: "Umsatz (de-DE)", locale: "de-DE" }}
        />
      </div>
      <div data-testid="english">
        <AutoChart
          plotHeight={220}
          spec={{ ...localeSpec, title: "Revenue (en-US)", locale: "en-US" }}
        />
      </div>
      <div data-testid="options">
        <AutoChart
          plotHeight={220}
          spec={{
            ...localeSpec,
            title: "Umsatz, volles Datum (de-DE)",
            locale: "de-DE",
            dateFormat: { day: "2-digit", month: "2-digit", year: "2-digit" },
          }}
        />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByTestId("german")).toHaveTextContent("2.000"));
    await expect(canvas.getByTestId("german")).not.toHaveTextContent("2,000");
    await expect(canvas.getByTestId("english")).toHaveTextContent("2,000");
    await expect(canvas.getByTestId("options").textContent).toMatch(/\d\d\.\d\d\.24/);
  },
};

/**
 * `type: "choropleth"`: the rows join the bundled US-states map, a schematic one (a square
 * per state, not its borders), on their
 * postal code, and a stepped quantile scale gives every class the same number
 * of states. The map is fetched only when a spec names one, so a bar-chart
 * spec never pays for it. At the narrow tier the colour key moves below the
 * map and the place names step aside.
 */
export const ChoroplethSpec: Story = {
  args: {
    spec: {
      type: "choropleth",
      geo: "us-states-schematic",
      match: { row: "state", feature: "id" },
      data: choroplethSpecData,
      x: "state",
      series: [{ key: "cooling", label: "Cooling degree days" }],
      scale: { type: "stepped", method: "quantile", steps: 4 },
      labels: { places: { key: "name", max: 8 } },
      title: "Cooling demand by state",
      description: "Cooling degree days in a normal year, eight states, four quantile classes.",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    // The fixture is a dynamic import: the first paint is the status region.
    // The wait is for that chunk's network fetch, not for the chart: in a
    // full-suite run the request queues behind the runner's own module loads
    // and was measured at 3.7–4.2 s before the map painted, so `waitFor`'s 1 s
    // default expired first. The budget covers that fetch plus headroom.
    await waitFor(
      () =>
        expect(canvasElement.querySelectorAll(".choropleth-features path").length).toBeGreaterThan(
          10,
        ),
      { timeout: 10_000 },
    );
    const plot = canvasElement.querySelector("[data-chart-breakpoint]");
    const tier = plot?.getAttribute("data-chart-breakpoint");
    const legend = canvasElement.querySelector("[data-legend-position]");
    await expect(legend).not.toBeNull();
    if (tier === "narrow") {
      // Narrow: the key sits below the map, and no name is painted over it.
      await expect(legend).toHaveAttribute("data-legend-position", "below");
      await expect(
        canvasElement.querySelectorAll('[data-slot="choropleth-place-label"]'),
      ).toHaveLength(0);
    } else {
      await expect(legend?.getAttribute("data-legend-position")).not.toBe("below");
      await expect(
        canvasElement.querySelectorAll('[data-slot="choropleth-place-label"]').length,
      ).toBeGreaterThan(0);
    }
  },
};

// Region sets — #682: a real cut-out of the bundled world map, keyed by the two-letter
// country code the way an app would key its own file.
const ALPINE_CODES: Record<string, string> = {
  "040": "AT",
  "276": "DE",
  "380": "IT",
  "705": "SI",
  "756": "CH",
};
const loadAlpineCountries = () =>
  import("../charts/choropleth/world-fixture").then(({ worldFeatureCollection }) => ({
    type: "FeatureCollection",
    features: worldFeatureCollection()
      .features.filter((feature) => String(feature.id) in ALPINE_CODES)
      .map((feature) => ({
        ...feature,
        properties: { iso: ALPINE_CODES[String(feature.id)], name: feature.properties?.name },
      })),
  }));

const registeredSetSpec: ChartSpec = {
  type: "choropleth",
  geo: "alpine-countries",
  data: [
    { country: "AT", nights: 114 },
    { country: "CH", nights: 42 },
    { country: "DE", nights: 436 },
    { country: "IT", nights: 447 },
    { country: "SLO", nights: 16 },
  ],
  x: "country",
  series: [{ key: "nights", label: "Overnight stays (millions)" }],
  scale: { type: "stepped", method: "quantile", steps: 2 },
  title: "Overnight stays by country",
  description: "Illustrative figures for four Alpine countries; Slovenia has no matching row.",
};

/**
 * A region set the app registers by name: `ChartConfigProvider value={{ geo: { "alpine-countries":
 * { load, key: "iso" } } }}`. The spec stays small, and its rows match on the set's own `key`.
 * The map is framed on the countries that have data.
 * One row says `SLO` where the map says `SI`, so `onUnmatchedRows` reports it and Slovenia
 * keeps the no-data fill.
 */
export const ChoroplethRegisteredSet: Story = {
  args: { spec: registeredSetSpec, plotHeight: 320, onUnmatchedRows: fn() },
  render: (args) => (
    <ChartConfigProvider
      value={{ geo: { "alpine-countries": { load: loadAlpineCountries, key: "iso" } } }}
    >
      <AutoChart {...args} />
    </ChartConfigProvider>
  ),
  play: async ({ args, canvasElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll(".choropleth-features path")).toHaveLength(5),
      { timeout: 10_000 },
    );
    await waitFor(() =>
      expect(args.onUnmatchedRows).toHaveBeenCalledWith(
        expect.objectContaining({ values: ["SLO"], row: "country", feature: "iso" }),
      ),
    );
  },
};

/** A choropleth spec with no map cannot be drawn: `ChartFallback` says so. */
export const ChoroplethSpecWithoutMap: Story = {
  args: {
    spec: {
      type: "choropleth",
      match: { row: "state", feature: "id" },
      data: choroplethSpecData,
      x: "state",
      series: [{ key: "cooling", label: "Cooling degree days" }],
      title: "Cooling demand by state",
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-kind="unsupported"]')).not.toBeNull();
  },
};

// Series tones — #675

const DASHED_KEY = '[data-slot="chart-legend-dashed-marker"]';

/**
 * A series names a theme role, never a colour. `positive` and `negative` share one lightness,
 * so the negative series is hatched as well, and its legend swatch is hollow.
 */
export const SeriesTones: Story = {
  args: {
    spec: {
      type: "bar",
      title: "Seats gained and lost",
      description: "Seats won and lost per region.",
      x: "region",
      series: [
        { key: "won", label: "Won", tone: "positive" },
        { key: "lost", label: "Lost", tone: "negative" },
        { key: "held", label: "Unchanged", tone: "neutral" },
      ],
      data: [
        { region: "North", won: 14, lost: 6, held: 21 },
        { region: "East", won: 9, lost: 11, held: 17 },
        { region: "South", won: 17, lost: 4, held: 12 },
        { region: "West", won: 7, lost: 8, held: 24 },
      ],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('pattern[id^="bp-hatch-"]')).toHaveLength(1),
    );
    await expect(canvasElement.querySelectorAll('[data-marker="hollow"]')).toHaveLength(1);
  },
};

/** On a line, `negative` is dashed: hue is never the only cue. */
export const SeriesTonesLine: Story = {
  args: {
    spec: {
      type: "line",
      title: "Joined and left",
      description: "Members who joined and who left per month.",
      x: "date",
      series: [
        { key: "revenue", label: "Joined", tone: "positive" },
        { key: "expenses", label: "Left", tone: "negative" },
      ],
      data: temporalData,
      // Two lines name themselves at their ends; the key shows here because the spec asks.
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('path[stroke-dasharray="6,4"]')).toHaveLength(1),
    );
    await expect(canvasElement.querySelectorAll(DASHED_KEY)).toHaveLength(1);
  },
};

/** An area takes the same dashed edge, and the same dashed key. */
export const SeriesTonesArea: Story = {
  args: {
    spec: { ...(SeriesTonesLine.args?.spec as ChartSpec), type: "area" },
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(DASHED_KEY)).toHaveLength(1));
  },
};

/** On two axes each key matches its mark: hollow for the hatched columns, dashed for the line. */
export const SeriesTonesDualAxis: Story = {
  args: {
    spec: {
      type: "dual-axis",
      title: "Joined, left and refunds",
      description: "Members who joined and left per month, with the refund rate.",
      x: "date",
      series: [
        { key: "revenue", label: "Joined", tone: "positive", mark: "column" },
        { key: "expenses", label: "Left", tone: "negative", mark: "column" },
        { key: "refunds", label: "Refund rate", tone: "negative", mark: "line", axis: "right" },
      ],
      data: temporalData.map((row, i) => ({ ...row, refunds: 2 + ((i * 3) % 5) })),
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(DASHED_KEY)).toHaveLength(1));
    await expect(canvasElement.querySelectorAll('[data-marker="hollow"]')).toHaveLength(1);
  },
};

/** Points have no line to dash: `negative` is a diamond, in the plot and in the key. */
export const SeriesTonesScatter: Story = {
  args: {
    spec: {
      type: "scatter",
      title: "Gains and losses by deal size",
      description: "Change in margin against deal size, gains and losses apart.",
      x: "size",
      xType: "number",
      series: [
        { key: "gain", label: "Gain", tone: "positive" },
        { key: "loss", label: "Loss", tone: "negative" },
      ],
      data: [
        { size: 10, gain: 12, loss: 5 },
        { size: 18, gain: 19, loss: 9 },
        { size: 27, gain: 15, loss: 14 },
        { size: 35, gain: 26, loss: 8 },
        { size: 44, gain: 31, loss: 17 },
        { size: 52, gain: 24, loss: 11 },
      ],
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="scatter-point"] polygon')).toHaveLength(6),
    );
  },
};

/** A radar outline is dashed for `negative`. */
export const SeriesTonesRadar: Story = {
  args: {
    spec: {
      type: "radar",
      title: "Praise and complaints",
      description: "Share of praise and of complaints per topic.",
      x: "topic",
      series: [
        { key: "praise", label: "Praise", tone: "positive" },
        { key: "complaints", label: "Complaints", tone: "negative" },
      ],
      data: [
        { topic: "Price", praise: 42, complaints: 71 },
        { topic: "Speed", praise: 78, complaints: 35 },
        { topic: "Support", praise: 64, complaints: 48 },
        { topic: "Design", praise: 83, complaints: 22 },
        { topic: "Docs", praise: 51, complaints: 60 },
      ],
      legend: true,
    } satisfies ChartSpec,
    plotHeight: 320,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('path[stroke-dasharray="4 3"]')).toHaveLength(1),
    );
    await expect(canvasElement.querySelectorAll(DASHED_KEY)).toHaveLength(1);
  },
};

// Marks — #674

const quarterlyPlan = [
  { quarter: "Q1", actual: 42, plan: 38 },
  { quarter: "Q2", actual: 48, plan: 45 },
  { quarter: "Q3", actual: 67, plan: 52 },
  { quarter: "Q4", actual: 55, plan: 58 },
];

/** `highlight.categories` sets one bar apart; `labels.values` prints the number it is about. */
export const BarHighlight: Story = {
  args: {
    spec: {
      type: "bar",
      title: "Q3 was the best quarter",
      description: "Revenue per quarter in million euros. Q3 is highest at 67.",
      x: "quarter",
      series: [{ key: "actual", label: "Revenue" }],
      data: quarterlyPlan,
      highlight: { categories: ["Q3"] },
      labels: { values: { placement: "all" } },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    // The labels appear once the bars have finished growing (1.1 s).
    await waitFor(
      () => {
        const labels = [...canvasElement.querySelectorAll('[class^="bar-series-"] text')];
        expect(labels.map((label) => label.textContent)).toEqual(["42", "48", "67", "55"]);
      },
      { timeout: 5000 },
    );
    await expect(
      canvasElement.querySelectorAll('[class^="bar-series-"] rect[opacity="0.35"]'),
    ).toHaveLength(3);
  },
};

/** `highlight.series` sets one line apart: the others stay readable as context. */
export const LineHighlight: Story = {
  args: {
    spec: {
      type: "line",
      title: "Expenses barely moved",
      description: "Revenue and expenses per month. Expenses rise from 8,500 to 10,900.",
      x: "date",
      series: [
        { key: "revenue", label: "Revenue" },
        { key: "expenses", label: "Expenses" },
      ],
      data: temporalData,
      highlight: { series: ["expenses"] },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-dimmed="true"]')).toHaveLength(1),
    );
  },
};

/** `fillStyle: "hatch"` marks numbers of another kind — here a plan beside the actuals. */
export const BarHatchedPlan: Story = {
  args: {
    spec: {
      type: "bar",
      title: "Actual against plan",
      description: "Actual and planned revenue per quarter in million euros.",
      x: "quarter",
      series: [
        { key: "actual", label: "Actual" },
        { key: "plan", label: "Plan", fillStyle: "hatch" },
      ],
      data: quarterlyPlan,
      labels: { values: { placement: "peaks" } },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('pattern[id^="bp-hatch-"]')).toHaveLength(1),
    );
  },
};

// View — #678

const walkthroughSpec = {
  type: "line",
  title: "Orders per channel, 2024",
  description: "Weekly orders in the shop, online and from partners during 2024.",
  x: "week",
  series: [
    { key: "shop", label: "Shop" },
    { key: "online", label: "Online" },
    { key: "partners", label: "Partners" },
  ],
  data: Array.from({ length: 52 }, (_, i) => ({
    week: new Date(Date.UTC(2024, 0, 1 + i * 7)).toISOString().slice(0, 10),
    shop: Math.round(420 - i * 2 + 18 * Math.sin(i / 2)),
    online: Math.round(180 + i * 9 + (i > 20 && i < 31 ? 130 : 0) + 22 * Math.sin(i / 3)),
    partners: Math.round(120 + i + 12 * Math.cos(i / 2)),
  })),
} satisfies ChartSpec;

const WALKTHROUGH_STEPS: { label: string; view: ChartSpecView }[] = [
  { label: "Online", view: { highlight: { series: ["online"] } } },
  {
    label: "The summer sale",
    view: {
      window: { kind: "time", from: "2024-05-01", to: "2024-08-31" },
      highlight: { series: ["online"] },
    },
  },
  { label: "All of it", view: {} },
];

function Walkthrough() {
  const [view, setView] = useState<ChartSpecView>({});
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Steps" className="flex flex-wrap gap-2">
        {WALKTHROUGH_STEPS.map((step, i) => (
          <Button
            key={step.label}
            variant={view === step.view ? "default" : "outline"}
            aria-pressed={view === step.view}
            onClick={() => setView(step.view)}
          >
            {i + 1}. {step.label}
          </Button>
        ))}
      </div>
      <AutoChart spec={{ ...walkthroughSpec, view }} onViewChange={setView} plotHeight={320} />
      <code data-testid="stored-view" className="text-code text-muted-foreground">
        {JSON.stringify(view)}
      </code>
    </div>
  );
}

/**
 * One chart told in three steps: a series, a time range, back to everything. Each step is a
 * `spec.view`; the host keeps the view, so what you zoom to by hand (`+` and `-` on the focused
 * chart, or a pinch) is stored the same way, as the JSON under the chart.
 */
export const ViewWalkthrough: Story = {
  args: { spec: walkthroughSpec },
  parameters: { controls: { disable: true } },
  render: () => <Walkthrough />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const figure = () => canvas.getByRole("figure");
    const status = () =>
      canvasElement.querySelector('[data-slot="auto-chart-view-status"]')?.textContent;
    const stored = () => canvas.getByTestId("stored-view").textContent ?? "";
    await waitFor(() => expect(figure().querySelector("svg")).not.toBeNull());
    const svg = figure().querySelector("svg");

    await userEvent.click(canvas.getByRole("button", { name: "1. Online" }));
    await waitFor(() => expect(status()).toBe("Showing all data. Highlighted: Online."));
    await expect(canvasElement.querySelectorAll('[data-dimmed="true"]')).toHaveLength(2);

    await userEvent.click(canvas.getByRole("button", { name: "2. The summer sale" }));
    await waitFor(() =>
      expect(status()).toBe("Showing May 1, 2024 to Aug 31, 2024. Highlighted: Online."),
    );

    // The reader zooms in; the host stores what it is told.
    figure().focus();
    await userEvent.keyboard("+");
    await waitFor(() => expect(stored()).toMatch(/"from":"2024-05-\d\d","to":"2024-08-\d\d"/));
    await expect(stored()).toContain('"highlight":{"series":["online"]}');

    await userEvent.click(canvas.getByRole("button", { name: "3. All of it" }));
    await waitFor(() => expect(status()).toBe("Showing all data."));
    await expect(stored()).toBe("{}");
    await expect(figure().querySelector("svg")).toBe(svg);
  },
};

// Waterfall, heatmap and facet options — #679

const cashBridge = [
  { item: "Opening", amount: 120, role: "total" },
  { item: "Sales", amount: 48, role: "step" },
  { item: "Wages", amount: -36, role: "step" },
  { item: "Rent", amount: -14, role: "step" },
  { item: "Closing", amount: 118, role: "total" },
];

/** `kindKey` marks the totals, whatever they are called; `highlight` sets one step apart. */
export const WaterfallTotalsByColumn: Story = {
  args: {
    spec: {
      type: "waterfall",
      title: "Wages took most of what sales brought in",
      description: "Cash from 120 to 118 thousand euros. Sales add 48, wages take 36, rent 14.",
      x: "item",
      series: ["amount"],
      data: cashBridge,
      kindKey: "role",
      highlight: { categories: ["Wages"] },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="waterfall-chart-context"]')).toHaveLength(
        4,
      ),
    );
  },
};

/** One dumbbell row set apart: the other rows dim, their names stay readable. */
export const DumbbellHighlight: Story = {
  args: {
    spec: {
      type: "dumbbell",
      title: "Only the South shrank",
      description: "Revenue per region before and after. South falls from 18 to 12.",
      x: "region",
      series: [
        { key: "before", label: "2025" },
        { key: "after", label: "2026" },
      ],
      data: [
        { region: "North", before: 40, after: 52 },
        { region: "South", before: 18, after: 12 },
        { region: "West", before: 33, after: 41 },
        { region: "East", before: 27, after: 30 },
      ],
      highlight: { categories: ["South"] },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="dumbbell-chart-context"]')).toHaveLength(
        3,
      ),
    );
  },
};

const visitsByHour = ["Mon", "Tue", "Wed", "Thu", "Fri"].flatMap((day, d) =>
  ["08", "10", "12", "14", "16", "18"].map((hour, h) => ({
    day,
    hour,
    visits: 20 + ((d * 7 + h * 11) % 23) + (day === "Thu" && hour === "12" ? 40 : 0),
  })),
);

/** `rows` and `categories` together outline the cell where they cross. */
export const HeatmapHighlight: Story = {
  args: {
    spec: {
      type: "heatmap",
      title: "Thursday noon is the rush",
      description: "Visits per weekday and hour. Thursday at 12 is highest.",
      x: "hour",
      y2: "day",
      series: ["visits"],
      data: visitsByHour,
      highlight: { rows: ["Thu"], categories: ["12"] },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot="heatmap-cell-highlight"] rect'),
      ).toHaveLength(1),
    );
  },
};

const quarterlyByRegion = ["North", "South", "West"].flatMap((region, r) =>
  ["Q1", "Q2", "Q3", "Q4"].map((quarter, q) => ({
    region,
    quarter,
    revenue: 30 + r * 6 + (region === "West" ? q * 9 : (q % 2) * 4),
  })),
);

/** `highlight.panels` sets one facet panel apart from the others. */
export const FacetPanelHighlight: Story = {
  args: {
    spec: {
      type: "bar",
      title: "Only the West grew every quarter",
      description: "Revenue per quarter in three regions. West rises from 42 to 69.",
      x: "quarter",
      series: [{ key: "revenue", label: "Revenue" }],
      data: quarterlyByRegion,
      facet: { by: "region" },
      highlight: { panels: ["West"] },
    } satisfies ChartSpec,
  },
  play: async ({ canvasElement }) => {
    // The dimmed bars stand once the entrance has finished.
    await waitFor(
      () => expect(canvasElement.querySelectorAll('rect[opacity="0.35"]')).toHaveLength(8),
      { timeout: 5000 },
    );
  },
};

const chipPrices = [
  { chip: "DRAM", values: [2.1, 2.6, 3.4, 5.9] },
  { chip: "NAND", values: [38, 41, 44, 52] },
  { chip: "HDD", values: [310, 305, 298, 281] },
  { chip: "SRAM", values: [0.42, 0.43, 0.46, 0.5] },
].flatMap(({ chip, values }) =>
  values.map((price, i) => ({ chip, month: `2024-0${i * 2 + 1}-01`, price })),
);

/** The change of each panel in its title, largest first; the SRAM panel is left out on a phone. */
export const FacetTitleAndVisibility: Story = {
  args: {
    spec: {
      type: "line",
      title: "Memory got dearer, disks did not",
      description:
        "Prices of four kinds of memory from January to July 2024, each on its own scale.",
      x: "month",
      xType: "time",
      series: [{ key: "price", label: "Price" }],
      data: chipPrices,
      axes: { y: { position: "right" } },
      facet: {
        by: "chip",
        columns: { base: 2, narrow: 1 },
        scales: { y: "independent", rangeRounding: true },
        sort: "deltaPercent",
        panelTitle: { value: "deltaPercent" },
        showAt: { SRAM: { base: true, narrow: false } },
      },
    } satisfies ChartSpec,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot="chart-multiples-panel-value"]')?.textContent,
      ).toBe("+181%"),
    );
  },
};

/** A dumbbell per year, on one shared scale and under one legend. */
export const FacetDumbbell: Story = {
  args: {
    spec: {
      type: "dumbbell",
      title: "The pay gap closed in Sales, not in Legal",
      description: "Hourly pay of women and men in two teams, in 2022 and 2024.",
      x: "team",
      series: [
        { key: "women", label: "Women" },
        { key: "men", label: "Men" },
      ],
      data: [
        { team: "Sales", year: "2022", women: 38, men: 47 },
        { team: "Legal", year: "2022", women: 61, men: 70 },
        { team: "Sales", year: "2024", women: 49, men: 50 },
        { team: "Legal", year: "2024", women: 64, men: 75 },
      ],
      facet: { by: "year" },
    } satisfies ChartSpec,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="dumbbell-chart"]')).toHaveLength(2),
    );
  },
};

/** One row per shop: North is small and cheap, South large and dear, with a few shops alike. */
const facetShops = [
  { region: "North", format: "City", price: 12, rating: 3.6, staff: 6 },
  { region: "North", format: "Retail park", price: 18, rating: 3.9, staff: 14 },
  { region: "North", format: "City", price: 24, rating: 4.1, staff: 9 },
  { region: "North", format: "Station", price: 30, rating: 3.2, staff: 4 },
  { region: "North", format: "Retail park", price: 36, rating: 4.4, staff: 22 },
  { region: "South", format: "Station", price: 30, rating: 3.2, staff: 4 },
  { region: "South", format: "City", price: 52, rating: 4.3, staff: 18 },
  { region: "South", format: "Retail park", price: 64, rating: 4.6, staff: 48 },
  { region: "South", format: "City", price: 78, rating: 4.0, staff: 25 },
  { region: "South", format: "Station", price: 88, rating: 2.7, staff: 11 },
  { region: "West", format: "City", price: 41, rating: 3.8, staff: 12 },
];

const facetScatterSpec = {
  type: "scatter",
  title: "Dearer shops rate higher, except at stations",
  description: "Price and rating of eleven shops in three regions, sized by staff.",
  x: "price",
  xType: "number",
  series: [{ key: "rating", label: "Rating" }],
  data: facetShops,
  size: { key: "staff", range: [4, 16] },
  colorBy: { key: "format" },
  axes: { x: { title: "Price per item (€)" } },
  facet: { by: "region" },
} satisfies ChartSpec;

/** One scatter per region: one range on both axes, one size scale and one colour key for all. */
export const FacetScatter: Story = {
  args: { spec: facetScatterSpec },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="scatter-point"]')).toHaveLength(11),
    );
    expect(canvasElement.querySelectorAll('[data-slot="chart-legend"]')).toHaveLength(1);
  },
};

/** `scales.x: "independent"`: each panel keeps its own price range and prints its own labels. */
export const FacetScatterOwnRange: Story = {
  args: {
    spec: {
      ...facetScatterSpec,
      title: "Each region on its own price range",
      facet: { by: "region", scales: { x: "independent" } },
      highlight: { panels: ["South"] },
    } satisfies ChartSpec,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="scatter-point"]')).toHaveLength(11),
    );
  },
};

/** Two sites, of which the second opens later and is closed on Wednesday. */
const facetVisits = [
  ...["Mon", "Tue", "Wed", "Thu"].flatMap((day, d) =>
    ["09", "12", "15", "18"].map((hour, h) => ({
      site: "Museum",
      day,
      hour,
      visits: 12 + d * 6 + h * 9,
    })),
  ),
  ...["Mon", "Tue", "Thu"].flatMap((day, d) =>
    ["12", "15", "18", "21"].map((hour, h) => ({
      site: "Cinema",
      day,
      hour,
      visits: 12 + d * 15 + h * 31,
    })),
  ),
];

const facetHeatmapSpec = {
  type: "heatmap",
  title: "The cinema fills up when the museum closes",
  description: "Visits by weekday and hour at two sites.",
  x: "hour",
  series: [{ key: "visits", label: "Visits" }],
  data: facetVisits,
  xOrder: ["09", "12", "15", "18", "21"],
  facet: { by: "site" },
} satisfies ChartSpec;

/** One heatmap per site: one ramp, one key, and every weekday and hour in the same place. */
export const FacetHeatmap: Story = {
  args: { spec: facetHeatmapSpec },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="heatmap-cell"]')).toHaveLength(40),
    );
    expect(canvasElement.querySelectorAll('[data-slot="heatmap-legend"]')).toHaveLength(1);
  },
};

/** A highlighted heatmap panel is outlined: a faded shade would read as a lower value. */
export const FacetHeatmapHighlight: Story = {
  args: {
    spec: {
      ...facetHeatmapSpec,
      title: "The cinema is the one to staff for the evening",
      highlight: { panels: ["Cinema"] },
    } satisfies ChartSpec,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot="auto-chart-highlighted-panel"]'),
      ).toHaveLength(1),
    );
  },
};

/** `stepTones` paints the steps in theme roles: a negative tone is hatched too, never hue alone. */
export const WaterfallStepOptions: Story = {
  args: {
    spec: {
      type: "waterfall",
      title: "Cash barely moved this month",
      description: "Cash from 120 to 118 thousand euros, with each step as a share of the total.",
      x: "item",
      series: ["amount"],
      data: cashBridge,
      kindKey: "role",
      stepTones: { increase: "positive", decrease: "negative" },
      start: { label: "1 January" },
      end: { label: "31 January" },
      connectors: "thick",
      labels: { steps: { totals: "all", differences: "percent" } },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot="waterfall-chart-step"][stroke]'),
      ).toHaveLength(2),
    );
  },
};

/** `callouts` ties a short note to the step that explains the result, by its name in the data. */
export const WaterfallCallouts: Story = {
  args: {
    spec: {
      type: "waterfall",
      title: "Sales paid for the month",
      description: "Cash from 120 to 118 thousand euros. Sales brought in 48.",
      x: "item",
      series: ["amount"],
      data: cashBridge,
      kindKey: "role",
      callouts: [{ label: "Sales", note: "The main driver" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot="waterfall-chart-callout-note"]'),
      ).toHaveTextContent("The main driver"),
    );
    await expect(
      within(canvasElement).getByRole("figure", { name: "Sales paid for the month" }),
    ).toHaveAccessibleDescription(
      "Cash from 120 to 118 thousand euros. Sales brought in 48. Sales: The main driver",
    );
  },
};

/** `xOrder` / `yOrder` put the grid in its own order; `labels.values` prints every cell. */
export const HeatmapOrderAndValues: Story = {
  args: {
    spec: {
      type: "heatmap",
      title: "Visits per weekday, latest hour first",
      description: "Visits per weekday and hour, with every value printed.",
      x: "hour",
      y2: "day",
      series: ["visits"],
      data: visitsByHour,
      xOrder: ["18", "16", "14", "12", "10", "08"],
      yOrder: ["Fri", "Thu", "Wed", "Tue", "Mon"],
      labels: { values: { placement: "all" } },
    } satisfies ChartSpec,
    plotHeight: 280,
  },
};

const salesAgainstPlan = [
  { month: "2026-01-01", sales: 82, plan: 90 },
  { month: "2026-02-01", sales: 95, plan: 94 },
  { month: "2026-03-01", sales: 121, plan: 98 },
  { month: "2026-04-01", sales: 108, plan: 104 },
  { month: "2026-05-01", sales: 91, plan: 108 },
  { month: "2026-06-01", sales: 97, plan: 112 },
  { month: "2026-07-01", sales: 126, plan: 116 },
];

/** `fillBetween` shades a line against a fixed value; `label` names it on the plot. */
export const FillBetweenTarget: Story = {
  args: {
    spec: {
      type: "line",
      title: "Sales fell below budget in spring",
      description: "Sales per month in thousand euros, January to July 2026.",
      x: "month",
      series: [{ key: "sales", label: "Sales" }],
      data: salesAgainstPlan,
      fillBetween: [{ series: "sales", to: 100, label: "Budget" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot^="area-band-"] > path.visx-area'),
      ).toHaveLength(2),
    );
    await expect(
      canvasElement.querySelector('[data-slot="chart-reference-line"]')?.textContent,
    ).toBe("Budget");
  },
};

/** `to: { series }` shades between two lines, in tones that carry no judgement. */
export const FillBetweenSeries: Story = {
  args: {
    spec: {
      type: "line",
      title: "Sales against plan",
      description: "Sales and plan per month in thousand euros, January to July 2026.",
      x: "month",
      series: [
        { key: "sales", label: "Sales" },
        { key: "plan", label: "Plan" },
      ],
      data: salesAgainstPlan,
      fillBetween: [
        { series: "sales", to: { series: "plan" }, above: "series-6", below: "series-8" },
      ],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot^="area-band-"] > path.visx-area'),
      ).toHaveLength(2),
    );
  },
};

/** On an area chart the shading takes the place of the wash; below zero is the loss. */
export const FillBetweenArea: Story = {
  args: {
    spec: {
      type: "area",
      title: "Cash flow turned negative twice",
      description: "Net cash flow per month in thousand euros, January to July 2026.",
      x: "month",
      series: [{ key: "net", label: "Net cash flow" }],
      data: salesAgainstPlan.map(({ month, sales }) => ({ month, net: sales - 100 })),
      fillBetween: [{ series: "net", to: 0, label: "Break-even" }],
    } satisfies ChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot^="area-band-"] > path.visx-area'),
      ).toHaveLength(2),
    );
  },
};

// Structured specs — #681

/**
 * `type: "sankey"`: a quantity moving one way. The nodes have ids, the links
 * refer to them. For plain relationships use a network; for one path through
 * fixed stages a funnel.
 */
export const SankeySpec: Story = {
  args: {
    spec: {
      type: "sankey",
      nodes: [
        { id: "search", label: "Search" },
        { id: "email", label: "Email" },
        { id: "ads", label: "Paid ads" },
        { id: "product", label: "Product page" },
        { id: "pricing", label: "Pricing page" },
        { id: "trial", label: "Trial started" },
        { id: "left", label: "Left the site" },
      ],
      links: [
        { source: "search", target: "product", value: 4200 },
        { source: "search", target: "pricing", value: 1600 },
        { source: "email", target: "product", value: 1900 },
        { source: "ads", target: "pricing", value: 2400 },
        { source: "product", target: "trial", value: 2300 },
        { source: "product", target: "left", value: 3800 },
        { source: "pricing", target: "trial", value: 1700 },
        { source: "pricing", target: "left", value: 2300 },
      ],
      valueFormat: "number",
      title: "Where visits go",
      description: "Visits from three sources, through two pages, to a trial or an exit.",
    } satisfies SankeyChartSpec,
    plotHeight: 340,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Narrow, the name is there twice: drawn, and as text for screen readers.
    await expect((await canvas.findAllByText("Trial started"))[0]).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-slot="chart-fallback"]')).toBeNull();
  },
};

/**
 * `type: "network"`: who is connected to whom, loops allowed. `group` colours
 * the nodes; a node with no `value` is sized by how many links it has.
 */
export const NetworkSpec: Story = {
  args: {
    spec: {
      type: "network",
      nodes: [
        { id: "web", label: "Web app", group: "Front" },
        { id: "mobile", label: "Mobile app", group: "Front" },
        { id: "gateway", label: "Gateway", group: "Core" },
        { id: "orders", label: "Orders", group: "Core" },
        { id: "billing", label: "Billing", group: "Core" },
        { id: "events", label: "Events", group: "Data" },
        { id: "warehouse", label: "Warehouse", group: "Data" },
      ],
      links: [
        { source: "web", target: "gateway" },
        { source: "mobile", target: "gateway" },
        { source: "gateway", target: "orders" },
        { source: "gateway", target: "billing" },
        { source: "orders", target: "billing" },
        { source: "billing", target: "events" },
        { source: "orders", target: "events" },
        { source: "events", target: "warehouse" },
        { source: "events", target: "orders" },
      ],
      layout: "force",
      title: "Which services call each other",
    } satisfies NetworkChartSpec,
    plotHeight: 340,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('[data-slot="chart-datapoint-layer"] button').length,
      ).toBe(7),
    );
    await expect(canvasElement.querySelector('[data-slot="chart-fallback"]')).toBeNull();
  },
};

/**
 * `type: "tree"`: flat rows, one per node, each naming its parent. It shows
 * membership only; when every branch has a size worth comparing use a treemap.
 */
export const TreeSpec: Story = {
  args: {
    spec: {
      type: "tree",
      data: [
        { id: 1, parent: null, team: "Company" },
        { id: 2, parent: 1, team: "Product" },
        { id: 3, parent: 1, team: "Operations" },
        { id: 4, parent: 2, team: "Design" },
        { id: 5, parent: 2, team: "Engineering" },
        { id: 6, parent: 3, team: "Finance" },
        { id: 7, parent: 3, team: "Support" },
      ],
      idKey: "id",
      parentKey: "parent",
      labelKey: "team",
      title: "How the teams are organised",
    } satisfies TreeChartSpec,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByRole("treeitem").length).toBeGreaterThan(2));
    await expect(canvasElement.querySelector('[data-slot="chart-fallback"]')).toBeNull();
  },
};

/**
 * `type: "parallel"`: each series is an axis and each row a line across them.
 * Use it to compare entities over three to six measures in different units.
 * The rows alone would read as grouped bars, so the type has to be named.
 */
export const ParallelSpec: Story = {
  args: {
    spec: {
      type: "parallel",
      data: [
        { laptop: "Air 13", price: 1199, weight: 1.24, battery: 18, score: 8.1 },
        { laptop: "Pro 14", price: 1999, weight: 1.55, battery: 22, score: 9.2 },
        { laptop: "Studio 15", price: 1749, weight: 1.98, battery: 14, score: 8.6 },
        { laptop: "Basic 14", price: 649, weight: 1.62, battery: 9, score: 6.4 },
        { laptop: "Flex 13", price: 899, weight: 1.31, battery: 12, score: 7.3 },
      ],
      x: "laptop",
      series: [
        { key: "price", label: "Price" },
        { key: "weight", label: "Weight" },
        { key: "battery", label: "Battery hours" },
        { key: "score", label: "Review score" },
      ],
      valueFormat: "number",
      title: "Five laptops, four measures",
    } satisfies ChartSpec,
    plotHeight: 320,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Battery hours")).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-slot="chart-fallback"]')).toBeNull();
  },
};

/**
 * A row with no number on an axis keeps its line, broken at the gap; a number
 * between two gaps is a dot. Its name and hover box say “no value”.
 */
export const ParallelSpecWithGaps: Story = {
  args: {
    spec: {
      type: "parallel",
      data: [
        { site: "Lyon", cost: 42, staff: 18, output: 310, defects: 2.1 },
        { site: "Porto", cost: 35, staff: null, output: 260, defects: 3.4 },
        { site: "Graz", cost: 51, staff: 24, output: null, defects: 1.2 },
        { site: "Turin", cost: null, staff: 21, output: null, defects: 2.8 },
      ],
      x: "site",
      series: [
        { key: "cost", label: "Cost" },
        { key: "staff", label: "Staff" },
        { key: "output", label: "Output" },
        { key: "defects", label: "Defects" },
      ],
      valueFormat: "number",
      title: "Four sites, some figures missing",
    } satisfies ChartSpec,
    plotHeight: 320,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", {
        name: "Porto, Cost 35, Staff no value, Output 260, Defects 3.4",
      }),
    ).toBeInTheDocument();
    // Porto's cost, Graz's defects, and both of Turin's numbers stand alone.
    await expect(
      canvasElement.querySelectorAll('[data-slot="parallel-coordinates-point"]'),
    ).toHaveLength(4);
  },
};

/** Past `STRUCTURED_SPEC_LIMITS` the chart says so instead of freezing the page. */
export const NetworkSpecTooLarge: Story = {
  args: {
    spec: {
      type: "network",
      nodes: Array.from({ length: 5000 }, (_, i) => ({ id: `n${i}` })),
      links: [],
      title: "Every device",
    } satisfies NetworkChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Too many items to draw as a chart."),
    ).toBeInTheDocument();
  },
};

/** A flow that loops back has no left and right: `ChartFallback`, and `validateChartSpec` names the loop. */
export const SankeySpecWithLoop: Story = {
  args: {
    spec: {
      type: "sankey",
      nodes: [{ id: "draft" }, { id: "review" }],
      links: [
        { source: "draft", target: "review", value: 12 },
        { source: "review", target: "draft", value: 5 },
      ],
      title: "Review rounds",
    } satisfies SankeyChartSpec,
    plotHeight: 280,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-kind="unsupported"]')).not.toBeNull();
  },
};
