import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { Bar } from "../bar";
import { BarXAxis } from "../bar-x-axis";
import { BarChart } from "../bar-chart";
import { SELECTION_EXCLUDED_OPACITY } from "../chart-selection";
import { CustomShapes } from "../custom-shapes";
import { Grid } from "../grid";
import { Line } from "../line";
import { LineChart } from "../line-chart";
import { Scatter } from "../scatter";
import { ScatterChart } from "../scatter-chart";
import { XAxis } from "../x-axis";
import { YAxis } from "../y-axis";

/**
 * The label engine (RM-110, #485): series end labels with a key fallback,
 * automatic value labels, scatter point labels culled by width, and the Bar
 * `labels` object. Every label the collision solver drops is restated in
 * one `sr-only` span beside the chart's svg.
 */
const meta = {
  title: "Charts/Labels",
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Series and value labels on a chart: end labels, key labels and the collision layout that keeps every label readable or restates it for assistive technology.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Indexed sales, 2017 = 0 %. Local-time dates keep the year ticks exact.
const bikes = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((year, i) => ({
  date: new Date(year, 0, 1),
  ebikes: [0, 20, 45, 110, 160, 190, 214, 200, 205][i],
  cargo: [0, 10, 30, 80, 120, 171, 150, 140, 145][i],
  city: [0, 5, 8, 12, 18, 25, 30, 32, 35][i],
  road: [0, -5, -8, -10, -12, -15, -18, -20, -22][i],
}));

const percent = { decimals: 0, sign: "always", suffix: " %", abbreviate: false } as const;
const endOrKey = { base: "end", narrow: "key" } as const;

function BikesChart() {
  return (
    <LineChart accessibleLabel="Bike sales since 2017, indexed" animationDuration={0} data={bikes}>
      <Grid horizontal />
      <Line
        dataKey="ebikes"
        name="E-bikes"
        seriesLabel={endOrKey}
        stroke="var(--chart-1)"
        valueLabels={{ placement: "peaks", count: 1, format: percent }}
      />
      <Line
        dataKey="cargo"
        name="Cargo bikes"
        seriesLabel={endOrKey}
        stroke="var(--chart-2)"
        valueLabels={{ placement: "peaks", count: 1, format: percent }}
      />
      <Line dataKey="city" name="City bikes" seriesLabel={endOrKey} stroke="var(--chart-3)" />
      <Line dataKey="road" name="Road bikes" seriesLabel={endOrKey} stroke="var(--chart-4)" />
      <XAxis />
      <YAxis valueFormat={percent} />
    </LineChart>
  );
}

/**
 * Wide: each series is named at its line end, and the two peaks carry their
 * value. Below 480 px the names move into a key row above the plot.
 */
export const EndLabelsWithKeyFallback: Story = {
  render: () => (
    <div className="w-full max-w-[900px]">
      <BikesChart />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const ends = canvasElement.querySelectorAll('[data-slot="series-end-label"]').length;
      const keys = canvasElement.querySelectorAll('[data-slot="series-key-item"]').length;
      const dropped = Number(
        canvasElement
          .querySelector('[data-slot="chart-labels-unpainted"]')
          ?.getAttribute("data-count") ?? 0,
      );
      expect(ends + keys + dropped).toBe(4);
      const peaks = [...canvasElement.querySelectorAll('[data-slot="line-value-labels"] text')];
      expect(peaks.map((t) => t.textContent)).toEqual(["+214 %", "+171 %"]);
    });
  },
};

/** The same chart in a 380 px column: the names sit in a key row above the plot. */
export const KeyRowWhenNarrow: Story = {
  render: () => (
    <div className="w-full max-w-[380px]">
      <BikesChart />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelectorAll('[data-slot="series-end-label"]')).toHaveLength(0);
      expect(canvasElement.querySelectorAll('[data-slot="series-key-item"]')).toHaveLength(4);
    });
  },
};

const revenue = [
  { month: new Date(2024, 0, 1), revenue: 812, costs: 540 },
  { month: new Date(2024, 1, 1), revenue: 940, costs: 610 },
  { month: new Date(2024, 2, 1), revenue: 1284, costs: 700 },
  { month: new Date(2024, 3, 1), revenue: 1102, costs: 690 },
  { month: new Date(2024, 4, 1), revenue: 1450, costs: 720 },
  { month: new Date(2024, 5, 1), revenue: 1620, costs: 760 },
];

/**
 * No label props at all: with two or more named series, each series names
 * itself at the line end by default. The second chart opts out with
 * `seriesLabel="none"`.
 */
export const DefaultAndOptOut: Story = {
  render: () => (
    <div className="grid w-full max-w-[900px] gap-6 md:grid-cols-2">
      <LineChart animationDuration={0} data={revenue} xDataKey="month">
        <Grid horizontal />
        <Line dataKey="revenue" name="Revenue" stroke="var(--chart-1)" />
        <Line dataKey="costs" name="Costs" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis />
      </LineChart>
      <LineChart animationDuration={0} data={revenue} xDataKey="month">
        <Grid horizontal />
        <Line dataKey="revenue" seriesLabel="none" stroke="var(--chart-1)" />
        <Line dataKey="costs" seriesLabel="none" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const labels = [...canvasElement.querySelectorAll('[data-slot="series-end-label"]')];
      expect(labels.map((l) => l.textContent)).toEqual(["Revenue", "Costs"]);
    });
  },
};

/**
 * One series, no label props: the chart title already names it, so the default
 * paints no end label. `seriesLabel="end"` on the Line would paint one.
 */
export const SingleSeriesNoEndLabel: Story = {
  render: () => (
    <div className="w-full max-w-[900px]">
      <LineChart
        accessibleLabel="Monthly revenue"
        animationDuration={0}
        data={revenue}
        xDataKey="month"
      >
        <Grid horizontal />
        <Line dataKey="revenue" name="Revenue" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelector("svg path")).not.toBeNull();
      expect(canvasElement.querySelectorAll('[data-slot="series-end-label"]')).toHaveLength(0);
      expect(canvasElement.querySelector('[data-slot="series-key"]')).toBeNull();
    });
  },
};

// Median student debt against the share of borrowers who default, per school.
const SCHOOLS = [
  "Alder",
  "Birch",
  "Cedar",
  "Dogwood",
  "Elm",
  "Fir",
  "Ginkgo",
  "Hawthorn",
  "Iris",
  "Juniper",
  "Kauri",
  "Larch",
  "Maple",
  "Nutmeg",
  "Oak",
  "Pine",
  "Quince",
  "Rowan",
  "Spruce",
  "Teak",
  "Umber",
  "Violet",
  "Willow",
  "Xylo",
  "Yew",
  "Zelkova",
  "Aspen",
  "Beech",
  "Cypress",
  "Hazel",
];
const loans = SCHOOLS.map((name, i) => ({
  name: `${name} College`,
  debt: 9000 + ((i * 9973) % 23011),
  defaultRate: 2 + ((i * i * 31 + i * 7) % 170) / 10,
  borrowers: 400 + ((i * 131) % 5200),
}));

/**
 * Thirty labelled schools. `mode: "auto"` keeps one label per 6000 px² of
 * plot, largest borrower count first, so a narrow chart paints fewer names;
 * every dropped name is restated `sr-only`.
 */
export const LabelledScatter: Story = {
  render: () => (
    <div className="w-full max-w-[900px]">
      <ScatterChart
        accessibleLabel="Student debt against default rate, 30 schools"
        animationDuration={0}
        data={loans}
        xDataKey="debt"
        xScale="linear"
      >
        <Grid horizontal />
        <Scatter
          dataKey="defaultRate"
          fill="var(--chart-1)"
          labels={{ key: "name", priority: (d) => Number(d.borrowers) }}
        />
        <XAxis ticks={[10000, 15000, 20000, 25000, 30000]} />
        <YAxis />
      </ScatterChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const painted = canvasElement.querySelectorAll('[data-slot="scatter-point-label"]').length;
      const dropped = Number(
        canvasElement
          .querySelector('[data-slot="chart-labels-unpainted"]')
          ?.getAttribute("data-count") ?? 0,
      );
      expect(painted).toBeGreaterThan(0);
      expect(painted + dropped).toBe(30);
    });
  },
};

const regions = [
  { region: "North", sales: 1240 },
  { region: "South", sales: 980 },
  { region: "East", sales: 60 },
  { region: "West", sales: 1410 },
];

/**
 * `labels={{ placement: "auto" }}`: inside a bar long enough to hold the
 * label, outside a short one. The second chart prints only the hovered bar.
 */
export const BarValuesAutoAndHover: Story = {
  render: () => (
    <div className="grid w-full max-w-[900px] gap-6 md:grid-cols-2">
      <BarChart data={regions} xDataKey="region">
        <Grid horizontal />
        <Bar animate={false} dataKey="sales" fill="var(--chart-1)" labels={{ placement: "auto" }} />
        <BarXAxis />
      </BarChart>
      <BarChart data={regions} xDataKey="region">
        <Grid horizontal />
        <Bar
          animate={false}
          dataKey="sales"
          fill="var(--chart-2)"
          labels={{ placement: "outside", visibility: "hover" }}
        />
        <BarXAxis />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelectorAll(".text-chart-value")).toHaveLength(4);
    });
  },
};

/**
 * `focusOnHover` with end labels: focusing one series dims the others' lines,
 * and every series keeps its name at the line's end.
 */
export const EndLabelsWithFocusOnHover: Story = {
  render: () => (
    <div className="h-80 w-full max-w-[720px]">
      <LineChart
        accessibleLabel="Bike sales since 2017, one series at a time"
        animationDuration={0}
        aspectRatio={undefined}
        data={bikes}
        focusOnHover
      >
        <Grid horizontal />
        <Line dataKey="ebikes" name="E-bikes" seriesLabel="end" stroke="var(--chart-1)" />
        <Line dataKey="cargo" name="Cargo bikes" seriesLabel="end" stroke="var(--chart-2)" />
        <Line dataKey="city" name="City bikes" seriesLabel="end" stroke="var(--chart-3)" />
        <XAxis />
        <YAxis valueFormat={percent} />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const names = ["E-bikes", "Cargo bikes", "City bikes"];
    const endLabels = () =>
      Array.from(canvasElement.querySelectorAll('[data-slot="series-end-label"]'), (el) =>
        el.textContent?.trim(),
      );
    const lineOpacity = (i: number) =>
      canvasElement
        .querySelectorAll("path.visx-linepath:not([aria-hidden])")
        [i]?.closest("g")
        ?.getAttribute("opacity");
    const targets = () =>
      canvasElement.querySelectorAll<HTMLButtonElement>('[data-slot="series-focus-target"]');
    await waitFor(() => {
      expect(endLabels()).toEqual(names);
      expect(targets()).toHaveLength(names.length);
    });
    targets()[1]?.focus();
    await waitFor(() => {
      expect(lineOpacity(1)).toBe("1");
      expect(lineOpacity(0)).toBe(String(SELECTION_EXCLUDED_OPACITY));
      expect(lineOpacity(2)).toBe(String(SELECTION_EXCLUDED_OPACITY));
    });
    expect(endLabels()).toEqual(names);
    targets()[1]?.blur();
    await waitFor(() => expect(lineOpacity(0)).toBe("1"));
  },
};

/** Bar value labels with annotations: a target line and a note over the labelled columns. */
export const BarValuesWithAnnotations: Story = {
  render: () => (
    <div className="h-80 w-full max-w-[560px]">
      <BarChart
        accessibleLabel="Sales by region against target"
        annotations={[
          { kind: "line", y: 1200, label: "Target", style: "dashed" },
          { kind: "text", x: "East", y: 700, text: "Opened in **March**", anchor: "s", width: 25 },
        ]}
        aspectRatio={undefined}
        data={regions}
        xDataKey="region"
      >
        <Grid horizontal />
        <Bar
          animate={false}
          dataKey="sales"
          fill="var(--chart-1)"
          labels={{ placement: "outside" }}
        />
        <BarXAxis />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelectorAll(".text-chart-value")).toHaveLength(regions.length);
      expect(canvasElement.querySelector('[data-slot="chart-annotations-line"]')).not.toBeNull();
    });
  },
};

const WEEK = 7 * 86_400_000;
const FIRST_WEEK = Date.UTC(2026, 0, 5);
// Weekly visits. The referral count misses week 18; the pilot stopped in week 14.
const visits = Array.from({ length: 30 }, (_, i) => ({
  date: new Date(FIRST_WEEK + i * WEEK),
  search: Math.round(620 + Math.sin(i / 1.7) * 150 + i * 9),
  ads: Math.round(430 + Math.cos(i / 2.1) * 120),
  referral: i === 18 ? null : Math.round(240 + Math.sin(i / 1.3) * 55),
  pilot: i > 14 ? null : Math.round(40 + i * 7),
}));

/**
 * A window that ends between two weeks. A line that goes on past the window is
 * named where it leaves the plot; one that has a gap or its end before that
 * keeps its name at its own last point. Value labels stay on real weeks.
 */
export const EndLabelsWhenZoomed: Story = {
  render: () => (
    <div className="w-full max-w-[900px]">
      <LineChart
        accessibleLabel="Weekly visits by channel"
        animationDuration={0}
        data={visits}
        defaultWindow={{
          kind: "time",
          start: new Date(FIRST_WEEK + 5.5 * WEEK),
          end: new Date(FIRST_WEEK + 17.6 * WEEK),
        }}
      >
        <Grid horizontal />
        <Line
          dataKey="search"
          name="Search"
          stroke="var(--chart-1)"
          valueLabels={{ placement: "last" }}
        />
        <Line curve="step" dataKey="ads" name="Ads" stroke="var(--chart-2)" />
        <Line dataKey="referral" name="Referral" stroke="var(--chart-3)" />
        <Line dataKey="pilot" name="Pilot" stroke="var(--chart-4)" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const label = (key: string) => {
      const group = canvasElement.querySelector(
        `[data-slot="series-end-labels"] [data-series="${key}"]`,
      );
      const leader = group?.querySelector("line");
      return {
        x: Number(leader?.getAttribute("x1")) - 1,
        y: Number(leader?.getAttribute("y1")),
        textX: Number(group?.querySelector("text")?.getAttribute("x")),
      };
    };
    // The browser's own geometry says how high a drawn line is at the plot's edge.
    const drawnY = (path: SVGPathElement, x: number) => {
      let lo = 0;
      let hi = path.getTotalLength();
      for (let step = 0; step < 30; step += 1) {
        const mid = (lo + hi) / 2;
        if (path.getPointAtLength(mid).x < x) lo = mid;
        else hi = mid;
      }
      return path.getPointAtLength(lo).y;
    };
    const readEdge = () => {
      const clip = canvasElement.querySelector("clipPath > rect");
      return Number(clip?.getAttribute("width")) + Number(clip?.getAttribute("x"));
    };
    await waitFor(() => {
      const edge = readEdge();
      const paths = canvasElement.querySelectorAll<SVGPathElement>("path.visx-linepath");
      for (const [i, key] of ["search", "ads"].entries()) {
        expect(Math.abs(label(key).x - edge)).toBeLessThan(0.01);
        expect(label(key).textX).toBeGreaterThan(edge);
        const atEdge = drawnY(paths[i] as SVGPathElement, edge);
        expect(Math.abs(label(key).y - atEdge)).toBeLessThan(0.5);
      }
    });
    const edge = readEdge();
    expect(label("referral").x).toBeLessThan(edge);
    expect(label("pilot").x).toBeLessThan(label("referral").x);
  },
};

const bubbles = Array.from({ length: 18 }, (_, i) => ({
  id: `City ${i + 1}`,
  income: 18 + i * 2.5,
  transit: 14 + i * 1.6 + ((i * 7) % 9),
  population: 40 + ((i * 53) % 17) * 45,
}));

/**
 * A bubble chart with everything on at once: labels ranked by `sizeKey`, a
 * trend line, and custom shapes behind the marks. A label that does not fit is
 * restated for assistive technology, never lost.
 */
export const BubbleLabelsWithTrendAndShapes: Story = {
  render: () => (
    <div className="h-96 w-full max-w-[720px]">
      <ScatterChart
        accessibleLabel="Transit use against income, by city"
        analytics={[{ kind: "trend", of: "transit", model: "linear" }]}
        animationDuration={0}
        aspectRatio={undefined}
        data={bubbles}
        xDataKey="income"
        xScale="linear"
      >
        <Grid horizontal />
        <CustomShapes
          shapes={[{ kind: "line", y: 30, label: "National average", style: { dashed: true } }]}
        />
        <Scatter
          dataKey="transit"
          fill="var(--chart-1)"
          labels={{ key: "id", mode: "auto" }}
          sizeKey="population"
          sizeRange={[4, 18]}
        />
        <XAxis />
        <YAxis />
      </ScatterChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const painted = Array.from(
        canvasElement.querySelectorAll('[data-slot="scatter-point-label"]'),
        (el) => el.textContent,
      );
      const dropped = Number(
        canvasElement
          .querySelector('[data-slot="chart-labels-unpainted"]')
          ?.getAttribute("data-count") ?? 0,
      );
      expect(painted.length + dropped).toBe(bubbles.length);
      const largest = bubbles.reduce((a, b) => (b.population > a.population ? b : a));
      expect(painted).toContain(largest.id);
      expect(canvasElement.querySelector('[data-slot="scatter-custom-shapes"]')).not.toBeNull();
      expect(canvasElement.querySelector('[data-slot="analytic-series-path"]')).not.toBeNull();
    });
  },
};
