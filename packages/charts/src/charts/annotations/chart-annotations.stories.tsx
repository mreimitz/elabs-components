import { type ComponentProps, useState } from "react";
import { Button } from "@elabs-ai/components-ui";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { Area } from "../area";
import { AreaChart } from "../area-chart";
import { AutoChart } from "../../auto-chart";
import type { ChartSpec } from "../../auto-chart/chart-spec";
import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import { BarYAxis } from "../bar-y-axis";
import { ChartConfigProvider } from "../chart-config-context";
import { DumbbellChart } from "../dumbbell-chart";
import { Grid } from "../grid";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { WaterfallChart } from "../waterfall-chart";
import { XAxis } from "../x-axis";
import { YAxis } from "../y-axis";
import { type ChartAnnotation, withAnnotationDescription } from "./annotation-types";
import {
  BIKES_ANNOTATIONS,
  BIKES_DATA,
  BIKES_SERIES,
  BIKES_SPEC_ANNOTATIONS,
} from "./bikes-fixture";
import { ChartAnnotations } from "./chart-annotations";

const meta = {
  title: "Charts/Annotations",
  component: ChartAnnotations,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Declarative annotations (RM-111): text notes, ranges, reference lines and row notes in data units. At the narrow tier every note becomes a numbered marker listed by `AnnotationKey` under the plot; the figure description restates every note at every tier.",
      },
    },
  },
} satisfies Meta<typeof ChartAnnotations>;

export default meta;
type Story = StoryObj<typeof meta>;

const BIKES_DESCRIPTION =
  "Monthly cycle traffic in Paris, Berlin, London and New York, as the change against the same month of 2019.";

function BikesChart({ annotations }: { annotations: ChartAnnotation[] }) {
  return (
    <LineChart
      accessibleDescription={BIKES_DESCRIPTION}
      accessibleLabel="Cycle traffic against 2019"
      annotations={annotations}
      data={BIKES_DATA}
      xDataKey="date"
    >
      <Grid horizontal />
      {BIKES_SERIES.map((s) => (
        <Line dataKey={s.key} key={s.key} name={s.label} stroke={s.color} />
      ))}
      <XAxis />
      <YAxis valueFormat={{ sign: true, suffix: "%" }} />
    </LineChart>
  );
}

/**
 * The recipe: four series-coloured notes, the Covid-19 range and the ±0 line.
 * Wide: every note painted in place. Under 480 px: markers ①–④ and a key.
 */
export const BikesRecipe: Story = {
  args: { annotations: BIKES_ANNOTATIONS },
  render: (args) => <BikesChart annotations={[...args.annotations]} />,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="chart-annotations-line"]')).not.toBeNull(),
    );
    const figure = canvasElement.querySelector('[role="figure"]');
    const description = canvasElement.querySelector(
      `[id="${figure?.getAttribute("aria-describedby")}"]`,
    );
    await expect(description?.textContent).toContain("Paris opens 50 km");
    await expect(description?.textContent).toContain("New York slips back below 2019.");
  },
};

const localIsoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const BIKES_SPEC: ChartSpec = {
  type: "line",
  title: "Cycle traffic against 2019",
  description: BIKES_DESCRIPTION,
  x: "date",
  data: BIKES_DATA.map((row) => ({
    ...row,
    // The local calendar day, not `toISOString()` (UTC), so no row shifts a day east of UTC.
    date: localIsoDay(row.date as Date),
  })),
  series: BIKES_SERIES.map((s) => ({ key: s.key, label: s.label, color: s.color })),
  annotations: BIKES_SPEC_ANNOTATIONS,
};

/** The same recipe from `ChartSpec.annotations`, rendered by `AutoChart`. */
export const BikesRecipeFromSpec: Story = {
  args: { annotations: BIKES_ANNOTATIONS },
  render: () => <AutoChart spec={BIKES_SPEC} />,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="chart-annotations-range"]')).not.toBeNull(),
    );
  },
};

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

const boxesOf = (root: ParentNode, selector: string): Box[] =>
  [...root.querySelectorAll(selector)].map((el) => el.getBoundingClientRect());

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * No numbered marker covers a line's or a range's own label. Measured on the
 * label TEXT: the line's group also holds the rule, whose box spans the plot.
 */
async function expectMarkersClearOfLabels(root: HTMLElement, markerCount: number) {
  await waitFor(() => {
    const markers = boxesOf(root, '[data-slot="chart-annotations-marker"]');
    const labels = boxesOf(
      root,
      '[data-slot="chart-annotations-line"] text, [data-slot="chart-annotations-range-label"] text',
    );
    expect(markers).toHaveLength(markerCount);
    expect(labels.length).toBeGreaterThan(0);
    for (const marker of markers) {
      for (const label of labels) expect(overlap(marker, label)).toBe(0);
    }
  });
}

/** The recipe in 380 px and 288 px columns: no marker covers the ±0 or the Covid-19 label. */
export const BikesRecipeNarrow: Story = {
  args: { annotations: BIKES_ANNOTATIONS },
  render: (args) => (
    <div className="flex flex-col gap-8">
      {[380, 288].map((width) => (
        <div
          data-testid={`column-${width}`}
          className="w-full"
          key={width}
          style={{ maxWidth: width }}
        >
          <BikesChart annotations={[...args.annotations]} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    await expectMarkersClearOfLabels(canvas.getByTestId("column-380"), 4);
    await expectMarkersClearOfLabels(canvas.getByTestId("column-288"), 4);
  },
};

/** A note anchored where the reference line prints its label: the marker steps off the label. */
export const MarkerBesideLineLabel: Story = {
  args: {
    annotations: [
      { kind: "line", y: 0, label: "±0", width: 2 },
      { kind: "text", x: "2023-11-01", y: 4, text: "The year closes level with 2019" },
    ],
  },
  render: (args) => (
    <div className="w-full max-w-[380px]">
      <BikesChart annotations={[...args.annotations]} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectMarkersClearOfLabels(canvasElement, 1);
  },
};

/** `showAt={{ base: true, narrow: false }}`: gone at narrow (no marker, no key row), still described. */
export const DesktopOnlyNote: Story = {
  args: {
    annotations: [
      ...BIKES_ANNOTATIONS.slice(0, 2),
      {
        kind: "text",
        x: "2022-03-01",
        y: 62,
        text: "Desktop-only: the spring 2022 peak",
        width: 22,
        showAt: { base: true, narrow: false },
      },
    ],
  },
  render: (args) => <BikesChart annotations={[...args.annotations]} />,
};

/** A striped x range, a dashed y line and a dotted x line — every range and line in the furniture ink. */
export const RangesAndLines: Story = {
  args: {
    annotations: [
      {
        kind: "range",
        x1: "2021-01-01",
        x2: "2021-12-01",
        label: "Pilot year",
        pattern: "stripes",
      },
      { kind: "range", y1: -10, y2: 10, label: "Normal band" },
      { kind: "line", y: 40, label: "Target: +40%", style: "dashed" },
      { kind: "line", x: "2023-01-01", label: "New counters", style: "dotted", width: 1 },
    ],
  },
  render: (args) => <BikesChart annotations={[...args.annotations]} />,
};

const TEAMS = [
  { team: "Lisbon", trips: 42 },
  { team: "Porto", trips: 67 },
  { team: "Braga", trips: 23 },
  { team: "Faro", trips: 51 },
];

const GOAL_TRIPS = 50;
const MOST_TRIPS = Math.max(...TEAMS.map((t) => t.trips));

/**
 * Row notes on a horizontal bar chart follow their category through a re-sort.
 * The value axis of a horizontal chart is `x`, so the Goal line takes `x`.
 */
export const RowNotes: Story = {
  args: {
    annotations: [
      { kind: "row", category: "Porto", text: "Record year" },
      { kind: "line", x: GOAL_TRIPS, label: "Goal", style: "dashed" },
    ],
  },
  play: async ({ canvasElement }) => {
    // The longest bar runs from x(0) to x(MOST_TRIPS) on the same linear
    // scale, so the Goal line belongs at left + width × GOAL / MOST. Retried
    // until the bars have finished growing in.
    await waitFor(
      () => {
        const line = canvasElement.querySelector('[data-slot="chart-annotations-line"] line');
        expect(line).not.toBeNull();
        const bars = [...canvasElement.querySelectorAll('g[class^="bar-series-"] rect')].map(
          (bar) => bar.getBoundingClientRect(),
        );
        expect(bars).toHaveLength(TEAMS.length);
        const longest = bars.reduce((a, b) => (b.width > a.width ? b : a));
        const goalX = longest.left + (longest.width * GOAL_TRIPS) / MOST_TRIPS;
        const lineX = line?.getBoundingClientRect().left ?? Number.NaN;
        expect(Math.abs(lineX - goalX)).toBeLessThanOrEqual(1);
      },
      { timeout: 5000 },
    );
  },
  render: (args) => (
    <BarChart
      accessibleDescription={withAnnotationDescription("Trips per city.", args.annotations)}
      accessibleLabel="Trips per city"
      data={[...TEAMS].sort((a, b) => b.trips - a.trips)}
      orientation="horizontal"
      xDataKey="team"
    >
      <Grid vertical horizontal={false} />
      <Bar dataKey="trips" />
      <BarYAxis />
      <ChartAnnotations annotations={args.annotations} />
    </BarChart>
  ),
};

const COMMUTE = [
  { city: "Lisbon", y2019: 14, y2024: 22 },
  { city: "Porto", y2019: 9, y2024: 31 },
  { city: "Braga", y2019: 6, y2024: 11 },
  { city: "Faro", y2019: 12, y2024: 15 },
  { city: "Coimbra", y2019: 8, y2024: 19 },
];

const COMMUTE_ANNOTATIONS: ChartAnnotation[] = [
  { kind: "range", x1: 20, x2: 25, label: "EU target" },
  { kind: "line", x: 15, label: "National average", style: "dashed" },
  { kind: "row", category: "Coimbra", text: "**More than doubled**" },
  {
    kind: "text",
    x: 27,
    y: "Faro",
    text: "Faro barely moved",
    anchor: "w",
    width: 20,
  },
];

/**
 * Row notes on a `DumbbellChart`: the Coimbra note follows its row through the
 * `delta` sort (Coimbra sorts second), the target band sits behind the
 * tracks and the dashed average line over them.
 */
export const DumbbellRowNotes: Story = {
  args: { annotations: COMMUTE_ANNOTATIONS },
  render: (args) => (
    <DumbbellChart
      accessibleDescription="Share of commutes by bike, 2019 and 2024, per city."
      accessibleLabel="Cycling share of commutes"
      annotations={args.annotations}
      category="city"
      data={COMMUTE}
      endKey="y2024"
      sortBy="delta"
      startKey="y2019"
      valueFormat={{ suffix: "%" }}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="chart-annotations-row"]')).not.toBeNull(),
    );
  },
};

const REGIONAL_COMMUTE = [
  { city: "Porto", region: "North", y2019: 8, y2024: 19 },
  { city: "Braga", region: "North", y2019: 6, y2024: 11 },
  { city: "Coimbra", region: "Centre", y2019: 7, y2024: 16 },
  { city: "Leiria", region: "Centre", y2019: 9, y2024: 7 },
  { city: "Lisbon", region: "South", y2019: 10, y2024: 24 },
  { city: "Faro", region: "South", y2019: 12, y2024: 13 },
];

/**
 * An arrow plot with `groupBy` and annotations together: each group header
 * takes a band of its own, and every row note still sits on its row.
 */
export const GroupedArrowRowNotes: Story = {
  args: {
    annotations: [
      { kind: "range", x1: 20, x2: 25, label: "Target" },
      { kind: "row", category: "Braga", text: "**First** bike lanes" },
      { kind: "row", category: "Leiria", text: "The only decline" },
      { kind: "row", category: "Faro", text: "Barely moved" },
    ],
  },
  render: (args) => (
    <DumbbellChart
      accessibleDescription="Share of commutes by bike, 2019 and 2024, per city and region."
      accessibleLabel="Cycling share of commutes by region"
      annotations={args.annotations}
      category="city"
      data={REGIONAL_COMMUTE}
      endKey="y2024"
      groupBy="region"
      startKey="y2019"
      valueFormat={{ suffix: "%" }}
      variant="arrow"
    />
  ),
  play: async ({ canvasElement }) => {
    const centreOf = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    await waitFor(() => {
      expect(
        canvasElement.querySelectorAll('[data-slot="dumbbell-chart-group-header"]'),
      ).toHaveLength(3);
      const heads = canvasElement.querySelectorAll('[data-slot="dumbbell-chart-arrow-head"]');
      expect(heads).toHaveLength(REGIONAL_COMMUTE.length);
      const notedRows = ["Braga", "Leiria", "Faro"].map((city) =>
        REGIONAL_COMMUTE.findIndex((row) => row.city === city),
      );
      // A narrow plot keys the notes under the chart instead of painting them.
      const notes = canvasElement.querySelectorAll('[data-slot="chart-annotations-row"]');
      expect([0, notedRows.length]).toContain(notes.length);
      notes.forEach((note, i) => {
        const head = heads[notedRows[i] as number] as Element;
        expect(Math.abs(centreOf(note) - centreOf(head))).toBeLessThanOrEqual(3);
      });
    });
  },
};

/** The same dumbbell from `ChartSpec.annotations`, rendered by `AutoChart`. */
export const DumbbellFromSpec: Story = {
  args: { annotations: COMMUTE_ANNOTATIONS },
  render: () => (
    <AutoChart
      spec={{
        type: "dumbbell",
        title: "Cycling share of commutes",
        description: "Share of commutes by bike, 2019 and 2024, per city.",
        x: "city",
        data: COMMUTE,
        series: [
          { key: "y2019", label: "2019" },
          { key: "y2024", label: "2024" },
        ],
        annotations: [
          { kind: "range", x1: 20, x2: 25, label: "EU target" },
          { kind: "line", x: 15, label: "National average", style: "dashed" },
          { kind: "row", category: "Coimbra", text: "**More than doubled**" },
          { kind: "text", x: 27, y: "Faro", text: "Faro barely moved", anchor: "w", width: 20 },
        ],
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="chart-annotations-range"]')).not.toBeNull(),
    );
  },
};

/** A `WaterfallChart` hands its annotations to the inner bar chart: a row note, a note, a line. */
export const WaterfallNotes: Story = {
  args: {
    annotations: [
      { kind: "row", category: "Churn", text: "Worst quarter" },
      { kind: "line", y: 150, label: "Target", style: "dotted" },
      {
        kind: "text",
        x: "New",
        y: 190,
        text: "New logos led the year",
        anchor: "s",
        width: 25,
      },
    ],
  },
  render: (args) => (
    <WaterfallChart
      accessibleDescription="Annual recurring revenue from opening to closing, in € millions."
      accessibleLabel="ARR bridge"
      annotations={args.annotations}
      data={[
        { label: "Opening", value: 100, kind: "total" },
        { label: "New", value: 45 },
        { label: "Upsell", value: 30 },
        { label: "Churn", value: -38 },
        { label: "FX", value: -7 },
        { label: "Closing", value: 130, kind: "total" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="chart-annotations-row"]')).not.toBeNull(),
    );
  },
};

const DAILY = [12, 18, 15, 22, 19, 26, 24].map((value, i) => ({
  date: new Date(2026, 0, i + 1),
  value,
}));

const DAILY_NOTE: ChartAnnotation[] = [
  { kind: "text", x: "2026-01-04", y: 22, text: "The spring campaign starts" },
];

const MEAN_LINE = [{ kind: "line", value: "mean" }] as const;

function DailyChart(props: Partial<ComponentProps<typeof AreaChart>>) {
  return (
    <AreaChart accessibleLabel="Daily revenue" animationDuration={0} data={DAILY} {...props}>
      <Area dataKey="value" />
      <XAxis />
    </AreaChart>
  );
}

/** The plot root of the chart in a box: the element whose height sizes the drawing. */
function plotOf(box: HTMLElement): HTMLElement {
  return box.querySelector<HTMLElement>("[data-chart-breakpoint]:not(ol)")!;
}

/** No drawn pixel and no key row below the box. */
function expectInside(box: HTMLElement) {
  const bottom = box.getBoundingClientRect().bottom;
  for (const el of box.querySelectorAll("svg, [data-slot=annotation-key]")) {
    expect(el.getBoundingClientRect().bottom).toBeLessThanOrEqual(bottom + 1);
  }
}

/**
 * A chart that takes its parent's height keeps taking it when annotations or
 * analytics wrap it, and the narrow-tier key shares that height. A chart sized
 * by its aspect ratio keeps that size.
 */
export const ParentSizedHeight: Story = {
  args: { annotations: DAILY_NOTE },
  render: (args) => (
    <div className="flex flex-col gap-8">
      <div data-testid="style-height" className="w-full" style={{ maxWidth: 600, height: 240 }}>
        <DailyChart analytics={MEAN_LINE} style={{ height: "100%" }} />
      </div>
      <div data-testid="class-height" className="w-full" style={{ maxWidth: 600, height: 240 }}>
        <DailyChart analytics={MEAN_LINE} className="h-full" />
      </div>
      <div data-testid="narrow-key" className="w-full" style={{ maxWidth: 380, height: 240 }}>
        <DailyChart annotations={args.annotations} style={{ height: "100%" }} />
      </div>
      <div data-testid="fill" className="w-full" style={{ maxWidth: 600, height: 240 }}>
        <ChartConfigProvider value={{ plotHeight: "fill" }}>
          <DailyChart analytics={MEAN_LINE} />
        </ChartConfigProvider>
      </div>
      {/* The controls: the same chart with no wrapper, at the same two widths. */}
      <div data-testid="bare" className="w-full" style={{ maxWidth: 600 }}>
        <DailyChart />
      </div>
      <div data-testid="bare-narrow" className="w-full" style={{ maxWidth: 380 }}>
        <DailyChart />
      </div>
      <div data-testid="ratio" className="w-full" style={{ maxWidth: 600 }}>
        <DailyChart analytics={MEAN_LINE} />
      </div>
      <div
        data-testid="ratio-in-tall-box"
        className="w-full"
        style={{ maxWidth: 600, height: 420 }}
      >
        <DailyChart analytics={MEAN_LINE} />
      </div>
      <div data-testid="half-height" className="w-full" style={{ maxWidth: 600, height: 480 }}>
        <DailyChart analytics={MEAN_LINE} style={{ height: "50%" }} />
      </div>
      <div data-testid="percent-without-parent-height" className="w-full" style={{ maxWidth: 600 }}>
        <DailyChart analytics={MEAN_LINE} style={{ height: "100%" }} />
      </div>
      <div data-testid="ratio-narrow-key" className="w-full" style={{ maxWidth: 380 }}>
        <DailyChart annotations={args.annotations} />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    const box = (id: string) => canvas.getByTestId(id);
    const height = (el: Element) => Math.round(el.getBoundingClientRect().height);
    await waitFor(() =>
      expect(box("narrow-key").querySelector("[data-slot=annotation-key-item]")).not.toBeNull(),
    );
    await waitFor(() => {
      for (const id of ["style-height", "class-height", "fill"]) {
        expect(height(plotOf(box(id)))).toBe(240);
        expectInside(box(id));
      }
      expectInside(box("narrow-key"));
      expect(height(plotOf(box("narrow-key")))).toBeGreaterThan(150);
      const bare = height(plotOf(box("bare")));
      expect(bare).toBeGreaterThan(0);
      expect(height(plotOf(box("ratio")))).toBe(bare);
      expect(height(plotOf(box("ratio-in-tall-box")))).toBe(bare);
      expect(height(plotOf(box("ratio-narrow-key")))).toBe(height(plotOf(box("bare-narrow"))));
      expect(height(plotOf(box("half-height")))).toBe(240);
      expect(height(plotOf(box("percent-without-parent-height")))).toBe(bare);
    });
  },
};

const SIGNUP_DAYS = Array.from({ length: 40 }, (_, i) => ({
  date: new Date(2024, 0, i + 1),
  signups: 40 + i * 2 + Math.round(12 * Math.sin(i / 2)),
}));

const ZOOM_WINDOW: [Date, Date] = [new Date(2024, 0, 10), new Date(2024, 0, 20)];

const ZOOM_ANNOTATIONS: ChartAnnotation[] = [
  { kind: "range", x1: "2024-01-18", x2: "2024-01-26", label: "Campaign" },
  { kind: "line", x: "2024-01-09", label: "Press day", style: "dashed" },
  { kind: "line", x: "2024-01-10", label: "Opens", style: "dashed" },
  { kind: "line", x: "2024-01-15", label: "Launch", style: "dashed" },
  { kind: "line", x: "2024-01-20", label: "Freeze", style: "dashed" },
  { kind: "line", x: "2024-01-21", label: "Right after", style: "dashed" },
  { kind: "text", x: "2024-01-07", y: 104, text: "Before the window", color: "var(--chart-1)" },
  { kind: "text", x: "2024-01-12", y: 104, text: "Ads start", color: "var(--chart-1)" },
  { kind: "text", x: "2024-01-19", y: 40, text: "Servers moved over the weekend" },
  { kind: "text", x: "2024-01-23", y: 60, text: "After the window" },
];

function ZoomedChart({ annotations }: { annotations: ChartAnnotation[] }) {
  const [zoomed, setZoomed] = useState(true);
  return (
    <div className="flex flex-col items-start gap-3">
      <Button onClick={() => setZoomed((on) => !on)} size="sm" variant="outline">
        {zoomed ? "Show all days" : "Show 10 to 20 January"}
      </Button>
      <LineChart
        accessibleLabel="Signups per day"
        animationDuration={0}
        annotations={annotations}
        data={SIGNUP_DAYS}
        xDomain={zoomed ? ZOOM_WINDOW : undefined}
      >
        <Grid horizontal />
        <Line dataKey="signups" name="Signups" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  );
}

/**
 * A chart zoomed to ten days paints only the lines and notes of those days: a
 * line on either edge stays, its label inside the plot, and a note near the
 * edge keeps its text inside. Showing all days brings the others back.
 */
export const ZoomedWindow: Story = {
  args: { annotations: ZOOM_ANNOTATIONS },
  render: (args) => <ZoomedChart annotations={[...args.annotations]} />,
  play: async ({ canvas, canvasElement }) => {
    const all = (name: string) => [...canvasElement.querySelectorAll(`[data-slot="${name}"]`)];
    const lines = () => all("chart-annotations-line").map((line) => line.textContent);
    await waitFor(() => expect(lines()).toEqual(["Opens", "Launch", "Freeze"]));
    // The band spans the plot's height and ends at its right edge.
    const plotRight = all("chart-annotations-range")[0]?.getBoundingClientRect().right ?? 0;
    // The first line stands on the left edge.
    const plotLeft =
      all("chart-annotations-line")[0]?.querySelector("line")?.getBoundingClientRect().left ?? 0;
    for (const label of [
      ...all("chart-annotations-line").flatMap((line) => [...line.querySelectorAll("text")]),
      ...all("marginalia-note"),
    ]) {
      const box = label.getBoundingClientRect();
      await expect(box.right).toBeLessThanOrEqual(plotRight + 2);
      await expect(box.left).toBeGreaterThanOrEqual(plotLeft - 2);
    }
    await userEvent.click(canvas.getByRole("button", { name: "Show all days" }));
    await waitFor(() => expect(lines()).toHaveLength(5));
    await userEvent.click(canvas.getByRole("button", { name: "Show 10 to 20 January" }));
    await waitFor(() => expect(lines()).toHaveLength(3));
  },
};
