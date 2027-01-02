import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AutoChart } from "../auto-chart/auto-chart";
import { ChartFrame } from "../chart-frame/chart-frame";
import { measureTitleVsTopTick } from "./axis-title.story-measure";
import { Bar } from "./bar";
import { BarChart } from "./bar-chart";
import { BarXAxis } from "./bar-x-axis";
import { BarYAxis } from "./bar-y-axis";
import { ChartConfigProvider } from "./chart-config-context";
import { ComposedChart } from "./composed-chart";
import { Grid } from "./grid";
import { Line } from "./line";
import { LineChart } from "./line-chart";
import { Scatter } from "./scatter";
import { ScatterChart } from "./scatter-chart";
import { SeriesBar } from "./series-bar";
import { XAxis } from "./x-axis";
import { YAxis } from "./y-axis";

/**
 * The axis engine (RM-108, #477): width-derived tick targets, pinned domains,
 * log/sqrt value scales, axis titles inside or outside the plot, grid modes,
 * top/bottom x axes and the two-line `wrap` rung of the bar category axis.
 *
 * Every story is fluid (`w-full`) so the viewport width drives the tick target
 * — resize the canvas to watch the x axis thin out.
 *
 * A bare chart has no name and no Tab stop, so each story adds them (#517):
 * `accessibleLabel` names the figure, and `copyValueOnActivate` puts every
 * datapoint in the keyboard path. `ScatterChart` has no datapoint targets, so
 * its stories sit in a `ChartFrame` whose table view holds the values.
 */
const meta = {
  title: "Charts/Axes",
  component: YAxis,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "The x and y axes every chart composes: tick placement, number and date formats, units, gridlines and the compact narrow-width form.",
      },
    },
  },
  argTypes: {
    numTicks: {
      description:
        "Deprecated (removed in 7.0.0): use `tickCount` — the same value. Until then `numTicks` still " +
        "works and logs one development warning; when both are set, `numTicks` wins (XAxis, BarValueAxis and LiveXAxis too).",
      table: { category: "Deprecated" },
      control: false,
    },
    orientation: {
      description:
        "Deprecated (removed in 7.0.0): use `position` — the same value. Until then `orientation` still " +
        "works and logs one development warning; when both are set, `position` wins (XAxis too).",
      table: { category: "Deprecated" },
      control: false,
    },
  },
} satisfies Meta<typeof YAxis>;

export default meta;
type Story = StoryObj<typeof meta>;

const riders = Array.from({ length: 24 }, (_, i) => ({
  date: new Date(2023, i, 1),
  riders: Math.round(1200 + 400 * Math.sin(i / 2.5) + i * 35),
}));

const loans = [
  { date: new Date(2024, 0, 1), repaid: 62 },
  { date: new Date(2024, 1, 1), repaid: 140 },
  { date: new Date(2024, 2, 1), repaid: 95 },
  { date: new Date(2024, 3, 1), repaid: 410 },
  { date: new Date(2024, 4, 1), repaid: 780 },
  { date: new Date(2024, 5, 1), repaid: 1900 },
];

const loansWithZero = [...loans.slice(0, 5), { date: new Date(2024, 5, 1), repaid: 0 }];

/** The values and their range, for a reader who cannot see the axis (hidden below 480 px). */
const riderCounts = riders.map((row) => row.riders);
const ridersSummary =
  "Monthly figures, January 2023 to December 2024. Riders per day run from " +
  `${Math.min(...riderCounts).toLocaleString("en-US")} to ` +
  `${Math.max(...riderCounts).toLocaleString("en-US")}.`;

/** The table view of a framed chart: the same rows, with the month written out. */
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const loanColumns = [
  { key: "month", header: "Month" },
  { key: "repaid", header: "Loans repaid" },
];
const loanTable = (rows: typeof loans) =>
  rows.map((row) => ({ month: monthYear.format(row.date), repaid: row.repaid }));

const regions = [
  { region: "Northern Territory", visitors: 42 },
  { region: "Western Australias", visitors: 58 },
  { region: "South Australia SA", visitors: 35 },
  { region: "New South Wales NS", visitors: 71 },
  { region: "Victoria Mainland", visitors: 64 },
  { region: "Queensland Coastal", visitors: 49 },
  { region: "Tasmania Highlands", visitors: 22 },
  { region: "Australian Capital", visitors: 18 },
];

/**
 * Below 480 px a chart is `narrow` and takes the `sm` density, which hides the
 * value axis and caps the x axis at 4 ticks by default (ADR 0039). A story
 * whose point IS a value-axis feature or a pinned tick count opts back in
 * through the documented escape hatch — a density with an explicit `narrow`
 * entry — so it still shows that feature on a phone.
 */
const keepMdDensityAtNarrow: Decorator = (Story) => (
  <ChartConfigProvider value={{ density: { base: "md", narrow: "md" } }}>
    <Story />
  </ChartConfigProvider>
);

function tickCount(canvasElement: HTMLElement, slot: "x-axis" | "y-axis"): number {
  return Number(
    canvasElement.querySelector(`[data-slot="${slot}"]`)?.getAttribute("data-tick-count") ?? 0,
  );
}

/** Presses Tab until `target` has focus: proof it is in the page's Tab order. */
async function tabTo(target: HTMLElement) {
  for (let i = 0; i < 20 && target.ownerDocument.activeElement !== target; i++) {
    await userEvent.tab();
  }
  await expect(target).toHaveFocus();
}

/**
 * Tab reaches the named chart, the next Tab its datapoints, and End the last
 * one. `lastPoint` matches that datapoint's spoken name, value included.
 */
async function expectKeyboardPath(canvasElement: HTMLElement, name: string, lastPoint: RegExp) {
  const figure = await within(canvasElement).findByRole("figure", { name });
  await expect(figure).toHaveAccessibleDescription(/\d/);
  await waitFor(() => expect(figure.querySelector("button")).not.toBeNull());
  await tabTo(figure);
  await userEvent.tab();
  await expect(figure.querySelector("button")).toHaveFocus();
  await userEvent.keyboard("{End}");
  await waitFor(() => expect(figure.ownerDocument.activeElement).toHaveAccessibleName(lastPoint));
  await expect(figure).toContainElement(figure.ownerDocument.activeElement as HTMLElement);
  (figure.ownerDocument.activeElement as HTMLElement).blur();
}

/** The "table" half of a framed chart: the toggle takes Tab and Enter, and the rows hold the values. */
async function expectTablePath(canvasElement: HTMLElement, lastValue: string) {
  const toggle = within(canvasElement).getByRole("button", { name: "Flip to table view" });
  await tabTo(toggle);
  await userEvent.keyboard("{Enter}");
  await waitFor(() =>
    expect(canvasElement.querySelector("tbody tr:last-child td:last-child")?.textContent).toBe(
      lastValue,
    ),
  );
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(canvasElement.querySelector("table")).toBeNull());
  toggle.blur();
}

const lastRiders = new RegExp(`: ${riderCounts.at(-1)?.toLocaleString("en-US")}$`);

/** x ticks follow the plot width: ~9 at 900 px, ~3 at 380 px. */
export const WidthDerivedTicks: Story = {
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleDescription={ridersSummary}
        accessibleLabel="Riders per day by month"
        copyValueOnActivate
        data={riders}
      >
        <Grid />
        <Line dataKey="riders" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis title="Riders per day" />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tickCount(canvasElement, "x-axis")).toBeGreaterThanOrEqual(2));
    await expectKeyboardPath(canvasElement, "Riders per day by month", lastRiders);
  },
};

/** `tickCount` pins the count at every width (the `sm` density would still cap it at 4). */
export const PinnedTickCount: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleDescription={ridersSummary}
        accessibleLabel="Riders per day by month, five date ticks"
        copyValueOnActivate
        data={riders}
      >
        <Grid />
        <Line dataKey="riders" stroke="var(--chart-1)" />
        <XAxis tickCount={5} />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(tickCount(canvasElement, "x-axis")).toBe(5));
    await expectKeyboardPath(canvasElement, "Riders per day by month, five date ticks", lastRiders);
  },
};

/** A log ruler from a pinned lower bound, titled inside the plot. */
export const LogScale: Story = {
  render: () => (
    <ChartFrame
      chrome="tile"
      columns={loanColumns}
      data={loanTable(loans)}
      density={{ base: "md", narrow: "md" }}
      features={["table"]}
      plotHeight={{ base: { aspect: 2 }, narrow: { aspect: 1.25 } }}
      title="Loans repaid by month"
    >
      {/* The frame clips what leaves the chart; 56 px holds the "2,000" tick. */}
      <ScatterChart
        accessibleLabel="Loans repaid by month, log scale"
        data={loans}
        margin={{ left: 56 }}
      >
        <Grid />
        <Scatter dataKey="repaid" />
        <XAxis />
        <YAxis domain={[50, "auto"]} scale="log" title="Repayment rate" titlePlacement="inside" />
      </ScatterChart>
    </ChartFrame>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot="axis-title"][data-placement="inside"]'),
      ).not.toBeNull(),
    );
    const figure = await within(canvasElement).findByRole("figure", {
      name: "Loans repaid by month, log scale",
    });
    await expect(figure).toHaveAccessibleDescription(/1,900|1\.9K/);
    await tabTo(figure);
    await expectTablePath(canvasElement, "1,900");
  },
};

/** Data containing 0: `scale="log"` warns once in development and draws linear. */
export const LogRefusedOnZero: Story = {
  render: () => (
    <ChartFrame
      chrome="tile"
      columns={loanColumns}
      data={loanTable(loansWithZero)}
      density={{ base: "md", narrow: "md" }}
      features={["table"]}
      plotHeight={{ base: { aspect: 2 }, narrow: { aspect: 1.25 } }}
      title="Loans repaid by month, one month at zero"
    >
      <ScatterChart accessibleLabel="Loans repaid by month, linear scale" data={loansWithZero}>
        <Grid />
        <Scatter dataKey="repaid" />
        <XAxis />
        <YAxis scale="log" title="Repayment rate" />
      </ScatterChart>
    </ChartFrame>
  ),
  play: async ({ canvasElement }) => {
    const figure = await within(canvasElement).findByRole("figure", {
      name: "Loans repaid by month, linear scale",
    });
    await expect(figure).toHaveAccessibleDescription(/780/);
    await tabTo(figure);
    await expectTablePath(canvasElement, "0");
  },
};

/** 18-character categories at a ~96 px band step break onto two lines, never tilted. */
export const WrappedCategoryLabels: Story = {
  render: () => (
    <div className="h-80 w-full">
      <BarChart
        accessibleLabel="Visitors by region"
        copyValueOnActivate
        data={regions}
        xDataKey="region"
      >
        <Grid />
        <Bar dataKey="visitors" fill="var(--chart-1)" />
        <BarXAxis />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(canvasElement, "Visitors by region", /Australian Capital: 18$/);
  },
};

/** `Grid mode="ticks"`: short hairlines at the axis edge only — no rule crosses the plot. */
export const GridTicksMode: Story = {
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleDescription={ridersSummary}
        accessibleLabel="Riders per day by month, short grid ticks"
        copyValueOnActivate
        data={riders}
      >
        <Grid mode="ticks" vertical />
        <Line dataKey="riders" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(
      canvasElement,
      "Riders per day by month, short grid ticks",
      lastRiders,
    );
  },
};

/** `Grid mode="off"`: no furniture at all. */
export const GridOff: Story = {
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleDescription={ridersSummary}
        accessibleLabel="Riders per day by month, no gridlines"
        copyValueOnActivate
        data={riders}
      >
        <Grid mode="off" />
        <Line dataKey="riders" stroke="var(--chart-1)" />
        <XAxis />
        <YAxis />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(canvasElement, "Riders per day by month, no gridlines", lastRiders);
  },
};

/** Labels inside the plot, a pinned domain, and the x axis on top. */
export const InsideLabelsTopAxis: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-72 w-full">
      <LineChart
        accessibleDescription={ridersSummary}
        accessibleLabel="Riders per day by month, dates on top"
        copyValueOnActivate
        data={riders}
      >
        <Grid />
        <Line dataKey="riders" stroke="var(--chart-1)" />
        <XAxis position="top" title="Month" />
        <YAxis domain={[0, 2500]} labelPlacement="inside" title="Riders" titlePlacement="inside" />
      </LineChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expectKeyboardPath(canvasElement, "Riders per day by month, dates on top", lastRiders);
  },
};

function yLabels(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-slot="y-axis"] span')]
    .map((node) => node.textContent ?? "")
    .filter((text) => /\d/.test(text));
}

/** A pinned bar range: the value axis ends at exactly 100, not the data-derived 80. */
export const BarValueDomain: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-80 w-full">
      <BarChart
        accessibleLabel="Visitors by region, scale from 0 to 100"
        copyValueOnActivate
        data={regions}
        xDataKey="region"
      >
        <Grid />
        <Bar dataKey="visitors" fill="var(--chart-1)" />
        <BarXAxis />
        <YAxis domain={[0, 100]} title="Visitors (thousands)" />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(yLabels(canvasElement).at(-1)).toBe("100"));
    // #515: "100" sits on the plot's top edge, right under the title.
    await waitFor(() =>
      expect(measureTitleVsTopTick(canvasElement)).toEqual([
        { side: "left", overlap: 0, aboveChart: 0 },
      ]),
    );
    await expectKeyboardPath(
      canvasElement,
      "Visitors by region, scale from 0 to 100",
      /Australian Capital: 18$/,
    );
  },
};

/**
 * Bars encode length, so a raised floor is refused: `domain={[20, 100]}` keeps
 * the upper bound and draws from 0 (with a dev warning).
 */
export const BarDomainKeepsZero: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-80 w-full">
      <BarChart
        accessibleLabel="Visitors by region, scale kept at zero"
        copyValueOnActivate
        data={regions}
        xDataKey="region"
      >
        <Grid />
        <Bar dataKey="visitors" fill="var(--chart-1)" />
        <BarXAxis />
        <YAxis domain={[20, 100]} />
      </BarChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(yLabels(canvasElement)[0]).toBe("0"));
    await expectKeyboardPath(
      canvasElement,
      "Visitors by region, scale kept at zero",
      /Australian Capital: 18$/,
    );
  },
};

const revenue = Array.from({ length: 6 }, (_, i) => ({
  date: new Date(2024, i, 1),
  revenue: [4200, 4800, 5100, 4700, 5600, 6200][i],
  runRate: [4400, 4600, 4900, 5000, 5300, 5800][i],
}));

/** A composed chart with bars shares the bar rule: the floor stays at 0. */
export const ComposedDomainKeepsZero: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-72 w-full">
      <ComposedChart
        accessibleDescription="January to June 2024. Revenue runs from 4,200 to 6,200, the run rate from 4,400 to 5,800."
        accessibleLabel="Revenue and run rate by month"
        copyValueOnActivate
        data={revenue}
      >
        <Grid horizontal />
        <SeriesBar dataKey="revenue" fill="var(--chart-1)" />
        <Line dataKey="runRate" stroke="var(--chart-2)" />
        <XAxis />
        <YAxis domain={[4000, "auto"]} />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(yLabels(canvasElement)[0]).toBe("0"));
    await expectKeyboardPath(
      canvasElement,
      "Revenue and run rate by month",
      /Jun 1, 2024: (6,200|5,800)$/,
    );
  },
};

/** The same axis controls from a serialisable `ChartSpec.axes`. */
export const AutoChartAxes: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-72 w-full">
      <AutoChart
        spec={{
          type: "line",
          title: "Riders per day by month",
          description: ridersSummary,
          data: riders.map((row, i) => ({
            month: `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`,
            riders: row.riders,
          })),
          x: "month",
          series: ["riders"],
          axes: {
            x: { position: "top", title: "Month" },
            y: {
              domain: [0, 3000],
              ticks: [0, 1000, 2000, 3000],
              title: "Riders",
              gridMode: "ticks",
            },
          },
        }}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(yLabels(canvasElement)).toEqual(["0", "1K", "2K", "3K"]));
    expect(
      canvasElement.querySelector('[data-slot="x-axis"]')?.getAttribute("data-orientation"),
    ).toBe("top");
    await expectKeyboardPath(canvasElement, "Riders per day by month", lastRiders);
  },
};

const quarters = [
  { quarter: "Q1", revenue: 42 },
  { quarter: "Q2", revenue: 58 },
  { quarter: "Q3", revenue: 35 },
  { quarter: "Q4", revenue: 71 },
];

const barTitleCases = [
  { orientation: "vertical", placement: "outside", side: "bottom" },
  { orientation: "vertical", placement: "inside", side: "bottom" },
  { orientation: "horizontal", placement: "outside", side: "left" },
  { orientation: "horizontal", placement: "inside", side: "left" },
] as const;

/**
 * Bar category-axis titles: `BarXAxis title` names the columns of a vertical
 * chart, `BarYAxis title` the rows of a horizontal one — each `outside`
 * (default, in the margin) or `inside` (in the plot corner the matching
 * `XAxis`/`YAxis` uses; it does not step around bars, so it paints over the
 * last column or the first row, legible on its halo).
 */
export const BarAxisTitles: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="flex w-full flex-col gap-6">
      {barTitleCases.map(({ orientation, placement }) => (
        <div
          className="h-56 w-full"
          data-testid={`${orientation}-${placement}`}
          key={`${orientation}-${placement}`}
        >
          <BarChart
            accessibleLabel={`Revenue by quarter, ${orientation} bars, title ${placement}`}
            copyValueOnActivate
            data={quarters}
            orientation={orientation}
            plotHeight={224}
            xDataKey="quarter"
          >
            <Grid vertical={orientation === "horizontal"} />
            <Bar dataKey="revenue" fill="var(--chart-1)" />
            {orientation === "vertical" ? (
              <BarXAxis title="Quarter" titlePlacement={placement} />
            ) : (
              <BarYAxis title="Quarter" titlePlacement={placement} />
            )}
          </BarChart>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const { orientation, placement, side } of barTitleCases) {
      const host = canvasElement.querySelector<HTMLElement>(
        `[data-testid="${orientation}-${placement}"]`,
      )!;
      const title = await waitFor(() => {
        const el = host.querySelector(
          `[data-slot="axis-title"][data-side="${side}"][data-placement="${placement}"]`,
        );
        expect(el).not.toBeNull();
        return el!;
      });
      await expect(title).toHaveTextContent("Quarter");
      if (placement === "inside") {
        // The painted title is ink; its `sr-only` copy is what AT reads.
        await expect(title).toHaveAttribute("aria-hidden", "true");
        const copy = title.nextElementSibling;
        await expect(copy).toHaveClass("sr-only");
        await expect(copy).toHaveTextContent("Quarter");
      }
      await expectKeyboardPath(
        host,
        `Revenue by quarter, ${orientation} bars, title ${placement}`,
        /Q4: 71$/,
      );
    }
  },
};

const distances = riders.map((row, i) => ({
  date: row.date,
  kilometres: 700 - i * 12,
  revenue: 120_000 + i * 18_000,
}));

/** Value-axis labels that stick out of their chart, by more than a rounding error. */
function labelsOutsideChart(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="y-axis"]')].flatMap(
    (axis) => {
      const box = axis.getBoundingClientRect();
      return [...axis.querySelectorAll<HTMLElement>(":scope > div:first-child > div > span")]
        .filter((label) => {
          const { left, right } = label.getBoundingClientRect();
          return left < box.left - 0.5 || right > box.right + 0.5;
        })
        .map((label) => label.textContent ?? "");
    },
  );
}

/**
 * Labels wider than the margin get the room they need, on the side that needs it: up to
 * 112 px, and up to a third of the chart (#514). A chart whose labels fit keeps its margin,
 * and a `left` or `right` you set in `margin` is always kept.
 */
export const WideValueLabels: Story = {
  decorators: [keepMdDensityAtNarrow],
  render: () => (
    <div className="h-80 w-full">
      <ComposedChart
        accessibleLabel="Distance and revenue by month"
        copyValueOnActivate
        data={distances}
        xDataKey="date"
      >
        <Grid />
        <Line dataKey="kilometres" stroke="var(--chart-1)" />
        <Line dataKey="revenue" stroke="var(--chart-2)" yAxisId="right" />
        <XAxis />
        <YAxis unit="km" unitOn="all" />
        <YAxis
          position="right"
          valueFormat={{ style: "currency", currency: "USD", maximumFractionDigits: 0 }}
          yAxisId="right"
        />
      </ComposedChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(yLabels(canvasElement).join()).toMatch(/\d km/));
    await waitFor(() => expect(labelsOutsideChart(canvasElement)).toEqual([]));
  },
};
