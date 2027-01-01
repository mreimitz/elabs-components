/**
 * contract.test.tsx — the locking test for issue #364 ("Test to add").
 *
 * Three assertions, matching the issue verbatim:
 *   1. every doubled component renders under jsdom without throwing, given a
 *      valid props fixture.
 *   2. omitting a required prop, and passing data whose x values are not
 *      coercible to a valid Date, EACH throw `ChartContractError` — the
 *      assertion that proves the double is not a no-op stub.
 *   3. the received props round-trip out of the DOM via `readChartDoubleProps`.
 *
 * Plus a compile-time assignability check per family (a double that stops
 * accepting a prop the real component accepts fails `pnpm typecheck`, not this
 * file at runtime) and a CONSUMER-SHAPED regression: a component that renders
 * `<LineChart data={[{turn:"A"}]} xDataKey="turn">` under the module mock must
 * FAIL — the same input that passed green against a no-op stub while crashing
 * in production (the item-8 `RangeError: Invalid time value`).
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import {
  AreaChart,
  AutoChart,
  BarChart,
  CandlestickChart,
  ChartCard,
  // RM-177: derived from the registry, never hand-kept twice.
  CHART_CONTRACT_SPECS,
  ChartFrame,
  ChoroplethChart,
  ComposedChart,
  FunnelChart,
  Gantt,
  LineChart,
  LiveLineChart,
  MetricCard,
  MetricGrid,
  PieChart,
  RadarChart,
  RingChart,
  SankeyChart,
  ScatterChart,
  Sparkline,
  TreeChart,
} from "./doubles";
import { Bar as BarPart, XAxis as XAxisPart, YAxis as YAxisPart } from "./primitives";
import {
  assertChartContract,
  assertChartSpecContract,
  buildChartDoublePayload,
  ChartContractError,
  configureChartTestDouble,
  readChartDoubleProps,
  resetChartTestDoubleConfig,
  resolveChartDoubleProps,
} from "./contract";
import { resetWarnOnce } from "@elabs-ai/components-ui/definition";
import { CHART_DEFINITIONS } from "../definitions/registry";
import {
  CHART_SPEC_PALETTES,
  CHART_TYPES,
  STRUCTURED_CHART_TYPES,
} from "../auto-chart/infer-chart-type";
import { validateChartSpec } from "../auto-chart/validate-chart-spec";
import type {
  AreaChartProps,
  AutoChartProps,
  BarChartProps,
  CandlestickChartProps,
  ChartCardProps,
  ChartFrameProps,
  ChoroplethChartProps,
  ComposedChartProps,
  FunnelChartProps,
  GanttProps,
  LineChartProps,
  LiveLineChartProps,
  MetricCardProps,
  MetricGridProps,
  PieChartProps,
  RadarChartProps,
  RingChartProps,
  SankeyChartProps,
  ScatterChartProps,
  SparklineProps,
  TreeChartProps,
} from "./index";

afterEach(() => {
  cleanup();
  resetChartTestDoubleConfig();
  resetWarnOnce();
});

/** A minimal series marker — created via JSX (a REAL React element, `isValidElement`
 *  returns true), never mounted by the container double (only inspected). */
function FakeSeries(_props: { dataKey: string }) {
  return null;
}

// ── (1) valid-props fixtures render under jsdom without throwing ────────────

describe("chart test doubles — render under jsdom", () => {
  it("LineChart renders and stamps data-chart", () => {
    const { container } = render(
      <LineChart
        data={[
          { date: new Date("2024-01-01"), revenue: 10 },
          { date: new Date("2024-02-01"), revenue: 20 },
        ]}
      >
        {null}
      </LineChart>,
    );
    expect(container.querySelector('[data-chart="LineChart"]')).toBeInTheDocument();
  });

  it("AreaChart / BarChart / ComposedChart / ScatterChart / CandlestickChart render", () => {
    const rows = [
      { date: new Date("2024-01-01"), revenue: 10 },
      { date: new Date("2024-02-01"), revenue: 20 },
    ];
    let result = render(<AreaChart data={rows}>{null}</AreaChart>);
    expect(result.container.querySelector('[data-chart="AreaChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<BarChart data={[{ name: "Jan", revenue: 10 }]}>{null}</BarChart>);
    expect(result.container.querySelector('[data-chart="BarChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<ComposedChart data={rows}>{null}</ComposedChart>);
    expect(result.container.querySelector('[data-chart="ComposedChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<ScatterChart data={rows}>{null}</ScatterChart>);
    expect(result.container.querySelector('[data-chart="ScatterChart"]')).toBeInTheDocument();
    cleanup();
    result = render(
      <CandlestickChart
        data={[{ date: new Date("2024-01-01"), open: 10, high: 12, low: 9, close: 11 }]}
      >
        {null}
      </CandlestickChart>,
    );
    expect(result.container.querySelector('[data-chart="CandlestickChart"]')).toBeInTheDocument();
  });

  it("LiveLineChart renders", () => {
    const { container } = render(
      <LiveLineChart data={[{ time: 1, value: 1 }]} value={1}>
        {null}
      </LiveLineChart>,
    );
    expect(container.querySelector('[data-chart="LiveLineChart"]')).toBeInTheDocument();
  });

  it("PieChart / RingChart / FunnelChart / RadarChart render", () => {
    let result = render(<PieChart data={[{ label: "A", value: 1 }]}>{null}</PieChart>);
    expect(result.container.querySelector('[data-chart="PieChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<RingChart data={[{ label: "A", value: 1, maxValue: 10 }]}>{null}</RingChart>);
    expect(result.container.querySelector('[data-chart="RingChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<FunnelChart data={[{ label: "A", value: 1 }]} />);
    expect(result.container.querySelector('[data-chart="FunnelChart"]')).toBeInTheDocument();
    cleanup();
    result = render(
      <RadarChart
        data={[{ label: "A", values: { speed: 1 } }]}
        metrics={[{ key: "speed", label: "Speed" }]}
      >
        {null}
      </RadarChart>,
    );
    expect(result.container.querySelector('[data-chart="RadarChart"]')).toBeInTheDocument();
  });

  it("ChoroplethChart / SankeyChart render", () => {
    let result = render(
      <ChoroplethChart data={{ type: "FeatureCollection", features: [] }}>{null}</ChoroplethChart>,
    );
    expect(result.container.querySelector('[data-chart="ChoroplethChart"]')).toBeInTheDocument();
    cleanup();
    result = render(<SankeyChart data={{ nodes: [], links: [] }}>{null}</SankeyChart>);
    expect(result.container.querySelector('[data-chart="SankeyChart"]')).toBeInTheDocument();
  });

  it("Gantt renders", () => {
    const { container } = render(
      <Gantt
        tasks={[
          { id: "1", name: "Task 1", start: new Date("2024-01-01"), end: new Date("2024-01-05") },
        ]}
      />,
    );
    expect(container.querySelector('[data-chart="Gantt"]')).toBeInTheDocument();
  });

  it("AutoChart renders", () => {
    const { container } = render(
      <AutoChart spec={{ type: "line", data: [{ x: "a", y: 1 }], x: "x", series: ["y"] }} />,
    );
    expect(container.querySelector('[data-chart="AutoChart"]')).toBeInTheDocument();
  });

  it("MetricCard / MetricGrid / ChartCard / ChartFrame / Sparkline (real, jsdom-safe already) render", () => {
    render(<MetricCard label="Revenue" value="$10k" />);
    render(<Sparkline values={[1, 2, 3]} />);
    render(
      <ChartCard title="Revenue">
        <div />
      </ChartCard>,
    );
    render(
      <ChartFrame title="Revenue">
        <div />
      </ChartFrame>,
    );
    render(
      <MetricGrid>
        <MetricCard label="Revenue" value="$10k" />
      </MetricGrid>,
    );
  });
});

// ── (2) missing required prop / invalid Date each throw ChartContractError ──

describe("chart test doubles — contract violations throw", () => {
  it("LineChart throws ChartContractError when `data` is missing", () => {
    expect(() =>
      render(
        // @ts-expect-error — intentionally omitting the required `data` prop
        <LineChart>{null}</LineChart>,
      ),
    ).toThrow(ChartContractError);
  });

  it("LineChart throws ChartContractError when a row's x value is not a valid Date", () => {
    expect(() =>
      render(<LineChart data={[{ date: "not-a-date", revenue: 10 }]}>{null}</LineChart>),
    ).toThrow(/not coercible to a valid Date/);
  });

  // #352 ⨯ #364 — the two wave-2 charts changes only collide here. `xScale="band"`
  // makes a non-Date x FIRST-CLASS on Line/Area/Composed, so a double that still
  // demanded a parseable Date would be STRICTER than the component it stands in
  // for and fail a test whose real chart renders fine.
  //
  // The x values below MUST be strings `new Date()` rejects. V8 parses far more
  // than ISO — `new Date("turn 1")` is 2001-01-01 and `new Date("run-7")` is
  // 2001-07-01 — so the obvious "turn 1" fixture sails through the Date branch
  // and the test passes whether or not the fix is present. `"turn A"` does not
  // parse; verified by mutation (delete the `xScale` guard in `contract.ts` and
  // these three go red, while the sibling default-scale case above stays red for
  // the opposite reason).
  it.each(["band", "linear"] as const)(
    "LineChart does NOT require a Date x value on xScale=%s",
    (xScale) => {
      expect(new Date("turn A").getTime()).toBeNaN(); // the fixture is genuinely unparseable
      expect(() =>
        render(
          <LineChart data={[{ date: "turn A", revenue: 10 }]} xScale={xScale}>
            {null}
          </LineChart>,
        ),
      ).not.toThrow();
    },
  );

  it("AreaChart does NOT require a Date x value on a band scale", () => {
    expect(new Date("step one").getTime()).toBeNaN();
    expect(() =>
      render(
        <AreaChart data={[{ date: "step one", revenue: 10 }]} xScale="band">
          {null}
        </AreaChart>,
      ),
    ).not.toThrow();
  });

  it("LineChart still requires a Date x value on the DEFAULT (time) scale", () => {
    expect(() =>
      render(<LineChart data={[{ date: "turn A", revenue: 10 }]}>{null}</LineChart>),
    ).toThrow(/not coercible to a valid Date/);
  });

  it("Gantt throws when a task's start/end is not a valid Date", () => {
    expect(() =>
      render(<Gantt tasks={[{ id: "1", name: "Task 1", start: "nope", end: "nope" }]} />),
    ).toThrow(ChartContractError);
  });

  it("BarChart throws when `data` is not an array", () => {
    expect(() =>
      render(
        // @ts-expect-error — `data` must be an array
        <BarChart data={{}}>{null}</BarChart>,
      ),
    ).toThrow(/must be an array/);
  });

  it("PieChart throws when a row is missing a required key", () => {
    expect(() =>
      render(
        // @ts-expect-error — rows must carry `value`
        <PieChart data={[{ label: "A" }]}>{null}</PieChart>,
      ),
    ).toThrow(/missing required key "value"/);
  });

  it("LineChart throws when a series declared INSIDE A FRAGMENT is absent from the rows", () => {
    // The real `extractLineConfigs` (packages/charts/src/charts/line-chart.tsx)
    // recurses into a child's own children, so it registers this series and then
    // reads a key the rows don't have. A one-level `Children.forEach` in the
    // double would silently miss it — under-validating exactly where a consumer
    // composes (`<>…</>`, a wrapper component, a mapped list in a wrapper).
    expect(() =>
      render(
        <LineChart data={[{ date: new Date("2024-01-01") }]}>
          <>
            <FakeSeries dataKey="revenue" />
          </>
        </LineChart>,
      ),
    ).toThrow(/missing declared series key "revenue"/);
  });

  it("configureChartTestDouble({ onViolation: 'warn' }) downgrades to console.error, no throw", () => {
    configureChartTestDouble({ onViolation: "warn" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(<LineChart data={[{ date: "not-a-date", revenue: 10 }]}>{null}</LineChart>),
    ).not.toThrow();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  // RM-192 fix round 1: `assertAxisPropsContract` validated `orientation` but not
  // `position`, so an invalid `position` slipped through unchecked.
  it("LineChart throws when a YAxis child has an invalid `position` (RM-192)", () => {
    expect(() =>
      render(
        <LineChart data={[{ date: new Date("2024-01-01"), revenue: 10 }]}>
          {/* The inert double's props are untyped (`[key: string]: unknown`); the real
              `YAxisProps["position"]` union is what rejects "middle" at the type level. */}
          <YAxisPart position="middle" />
        </LineChart>,
      ),
    ).toThrow(ChartContractError);
  });

  // RM-192 fix round 2: the violation named `"position"` no matter which prop the caller
  // actually set, so a caller still on the deprecated `orientation` was told to fix a prop
  // they never wrote.
  it("names `orientation`, not `position`, when a YAxis child sets only the deprecated `orientation` (RM-192)", () => {
    let error: unknown;
    try {
      render(
        <LineChart data={[{ date: new Date("2024-01-01"), revenue: 10 }]}>
          <YAxisPart orientation="middle" />
        </LineChart>,
      );
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(ChartContractError);
    expect((error as InstanceType<typeof ChartContractError>).prop).toBe("orientation");
  });

  // RM-193 review P2-4: same lesson as the YAxis fix above, for `assertLabelChildrenContract`'s
  // Bar check — resolving `showValues` → `labels` before validating named every violation
  // "labels.placement", even for a caller who never wrote `labels`.
  it("names `showValues.placement`, not `labels.placement`, when a nested Bar sets only the deprecated `showValues` (RM-193)", () => {
    let error: unknown;
    try {
      render(
        <BarChart data={[{ name: "Alpha", v: 30 }]}>
          <BarPart dataKey="v" showValues={{ placement: "bogus" }} />
        </BarChart>,
      );
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(ChartContractError);
    expect((error as InstanceType<typeof ChartContractError>).prop).toBe("showValues.placement");
  });

  it("still names `labels.placement` when a nested Bar sets the new `labels` name (RM-193)", () => {
    let error: unknown;
    try {
      render(
        <BarChart data={[{ name: "Alpha", v: 30 }]}>
          <BarPart dataKey="v" labels={{ placement: "bogus" }} />
        </BarChart>,
      );
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(ChartContractError);
    expect((error as InstanceType<typeof ChartContractError>).prop).toBe("labels.placement");
  });
});

// ── (3) props round-trip out of the DOM ──────────────────────────────────────

// ── (2b) AutoChart's spec contract (RM-038) ─────────────────────────────────
//
// AutoChart is the one container that never throws — it renders ChartFallback.
// That is right in production and wrong in a test, so the double is stricter
// than the component exactly where the component's leniency hides a mistake.

describe("TreeChart double — a membership tree, no values", () => {
  const org = {
    name: "Engineering",
    id: "eng",
    data: { owner: "Ada" },
    children: [{ name: "Platform", children: [{ name: "CI" }] }, { name: "Product" }],
  };

  it("renders valueless leaves, ids and payloads, and records the branch count", () => {
    const { container } = render(<TreeChart data={org} defaultExpandedDepth={1} nodeWidth={180} />);
    const root = container.firstElementChild as HTMLElement;
    expect(readChartDoubleProps(root)).toMatchObject({ component: "TreeChart", dataLength: 2 });
  });

  it("throws on a nameless node, a non-string id, or non-array children", () => {
    expect(() => render(<TreeChart data={{ name: "Root", children: [{ name: "" }] }} />)).toThrow(
      /non-empty "name"/,
    );
    expect(() =>
      render(
        // @ts-expect-error — intentionally a numeric id
        <TreeChart data={{ name: "Root", id: 7 }} />,
      ),
    ).toThrow(/"id" must be a string/);
    expect(() =>
      render(
        // @ts-expect-error — intentionally children that are not an array
        <TreeChart data={{ name: "Root", children: { name: "A" } }} />,
      ),
    ).toThrow(/"children" must be an array/);
  });

  it("throws on a non-finite box size", () => {
    expect(() => render(<TreeChart data={org} nodeWidth={Number.NaN} />)).toThrow(
      /"nodeWidth" must be a finite number/,
    );
  });
});

describe("AutoChart's spec contract", () => {
  it("throws for a `type` outside the ChartType union", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the whole point
    const outsideTheUnion = "chord" as any;
    expect(() =>
      render(
        <AutoChart
          spec={{ type: outsideTheUnion, data: [{ a: "x", b: 1 }], x: "a", series: ["b"] }}
        />,
      ),
    ).toThrow(/"type" must be one of/);
  });

  it("takes a sound structured spec and names the field of a broken one (#681)", () => {
    const sankey = (target: string) => ({
      type: "sankey" as const,
      nodes: [{ id: "a" }, { id: "b" }],
      links: [{ source: "a", target, value: 1 }],
    });
    expect(() => render(<AutoChart spec={sankey("b")} />)).not.toThrow();
    expect(() => render(<AutoChart spec={sankey("c")} />)).toThrow(
      /prop "spec\.links\[0\]\.target".*received: "c"/,
    );
  });

  it("throws when a declared series names a column no row has", () => {
    expect(() =>
      render(
        <AutoChart
          spec={{ data: [{ month: "Jan", revenue: 10 }], x: "month", series: ["profit"] }}
        />,
      ),
    ).toThrow(/names a column that no row has/);
  });

  it("throws for a treemap with no hierarchy", () => {
    expect(() =>
      render(
        <AutoChart spec={{ type: "treemap", data: [{ a: "x", b: 1 }], x: "a", series: ["b"] }} />,
      ),
    ).toThrow(/carries its nodes in "hierarchy"/);
  });

  it("throws for an explicit heatmap with no second categorical column", () => {
    expect(() =>
      render(
        <AutoChart
          spec={{
            type: "heatmap",
            data: [{ day: "Mon", visits: 3 }],
            x: "day",
            series: ["visits"],
          }}
        />,
      ),
    ).toThrow(/needs a SECOND categorical column/);
  });

  it("throws for a palette outside the ChartSpecPalette union (#306)", () => {
    expect(() =>
      render(
        <AutoChart
          spec={{
            type: "treemap",
            data: [],
            x: "name",
            series: [],
            hierarchy: { name: "Spend", children: [{ name: "Cloud", value: 40 }] },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the whole point
            palette: "rainbow" as any,
          }}
        />,
      ),
    ).toThrow(/"palette" must be one of mono \| sequential \| categorical/);
  });

  it("throws for a palette on a non-treemap spec, which would ignore it (#306)", () => {
    expect(() =>
      render(
        <AutoChart
          spec={{
            type: "bar",
            data: [{ a: "x", b: 1 }],
            x: "a",
            series: ["b"],
            palette: "categorical",
          }}
        />,
      ),
    ).toThrow(/honoured by a "treemap" spec only/);
  });

  it("accepts a treemap spec with a valid palette, explicit or inferred type (#306)", () => {
    for (const type of ["treemap", undefined] as const) {
      const { container, unmount } = render(
        <AutoChart
          spec={{
            type,
            data: [],
            x: "name",
            series: [],
            hierarchy: { name: "Spend", children: [{ name: "Cloud", value: 40 }] },
            palette: "sequential",
          }}
        />,
      );
      expect(container.querySelector('[data-chart="AutoChart"]')).toBeInTheDocument();
      unmount();
    }
  });

  it("accepts a treemap whose rows live in `hierarchy`", () => {
    const { container } = render(
      <AutoChart
        spec={{
          type: "treemap",
          data: [],
          x: "name",
          series: [],
          hierarchy: { name: "Spend", children: [{ name: "Cloud", value: 40 }] },
        }}
      />,
    );
    expect(container.querySelector('[data-chart="AutoChart"]')).toBeInTheDocument();
  });
});

// ── `assertChartSpecContract`'s prop/received/message, pinned against ──────
// base (e5f37e50) so the "throw on the first violation" shape it had BEFORE
// it became a thin wrapper around `validateChartSpec` never silently drifts.
// `expectedMessage` is a substring (not a regex) matched with `.toContain`;
// two entries (`type`/`palette`) build their enumerated list off the live
// `CHART_TYPES`/`CHART_SPEC_PALETTES` — the wording around the list is
// pinned, the list's OWN membership is allowed to legitimately grow.
describe("assertChartSpecContract — message/prop/received (pinned against base e5f37e50)", () => {
  const typeList = [...CHART_TYPES, ...STRUCTURED_CHART_TYPES].join(" | ");
  const paletteList = CHART_SPEC_PALETTES.join(" | ");

  const cases: Array<{
    name: string;
    spec: unknown;
    prop: string;
    received: unknown;
    message: string;
  }> = [
    {
      name: "spec is not an object",
      spec: null,
      prop: "spec",
      received: null,
      message: `"spec" must be a ChartSpec object`,
    },
    {
      name: "type outside the ChartType union",
      spec: { type: "sankey-invented", data: [{ a: "x", b: 1 }], x: "a", series: ["b"] },
      prop: "spec.type",
      received: "sankey-invented",
      message: `"type" must be one of ${typeList} (an unlisted type renders ChartFallback)`,
    },
    {
      name: "data is not an array",
      spec: { data: "nope", x: "a", series: ["b"] },
      prop: "spec.data",
      received: "nope",
      message: `"data" must be an array of rows`,
    },
    {
      name: "series is not an array",
      spec: { data: [{ a: 1 }], x: "a", series: "nope" },
      prop: "spec.series",
      received: "nope",
      message: `"series" must be an array`,
    },
    {
      name: "x is not a string",
      spec: { data: [{ a: 1 }], x: 42, series: ["a"] },
      prop: "spec.x",
      received: 42,
      message: `"x" must name a column in every row`,
    },
    {
      name: "series entry has an empty string key",
      spec: { data: [{ a: 1 }], x: "a", series: [{ key: "" }] },
      prop: "spec.series",
      received: "",
      message: `every series needs a string "key"`,
    },
    {
      name: "series entry has no key at all",
      spec: { data: [{ a: 1 }], x: "a", series: [42] },
      prop: "spec.series",
      received: undefined,
      message: `every series needs a string "key"`,
    },
    {
      name: "series names a column no row has",
      spec: { data: [{ month: "Jan", revenue: 10 }], x: "month", series: ["profit"] },
      prop: "spec.series",
      received: "profit",
      message: `series "profit" names a column that no row has — the real chart would plot nothing`,
    },
    {
      name: "x names a column no row has",
      spec: { data: [{ a: 1 }], x: "missing", series: ["a"] },
      prop: "spec.x",
      received: "missing",
      message: `"x" names a column that no row has`,
    },
    {
      name: "palette outside the ChartSpecPalette union",
      spec: {
        type: "treemap",
        data: [],
        x: "name",
        series: [],
        hierarchy: { name: "Spend", children: [{ name: "Cloud", value: 40 }] },
        palette: "rainbow",
      },
      prop: "spec.palette",
      received: "rainbow",
      message: `"palette" must be one of ${paletteList} (anything else renders mono)`,
    },
    {
      name: "palette on a non-treemap type",
      spec: {
        type: "bar",
        data: [{ a: "x", b: 1 }],
        x: "a",
        series: ["b"],
        palette: "categorical",
      },
      prop: "spec.palette",
      received: "categorical",
      message: `"palette" is honoured by a "treemap" spec only — a "bar" ignores it`,
    },
    {
      name: "treemap with no hierarchy",
      spec: { type: "treemap", data: [{ a: "x", b: 1 }], x: "a", series: ["b"] },
      prop: "spec.hierarchy",
      received: undefined,
      message: `a "treemap" spec carries its nodes in "hierarchy", not in "data"`,
    },
    {
      name: "heatmap with no second categorical column",
      spec: { type: "heatmap", data: [{ day: "Mon", visits: 3 }], x: "day", series: ["visits"] },
      prop: "spec.y2",
      received: undefined,
      message:
        `a "heatmap" needs a SECOND categorical column (the heatmap row / the ranked entity) — ` +
        `name it with "y2", or leave exactly one unused label column in the rows`,
    },
    {
      name: "bump with no second categorical column",
      spec: { type: "bump", data: [{ day: "Mon", visits: 3 }], x: "day", series: ["visits"] },
      prop: "spec.y2",
      received: undefined,
      message:
        `a "bump" needs a SECOND categorical column (the heatmap row / the ranked entity) — ` +
        `name it with "y2", or leave exactly one unused label column in the rows`,
    },
    {
      name: "candlestick missing the close series",
      spec: {
        type: "candlestick",
        data: [{ date: "Jan", open: 1, high: 2, low: 0.5, close: 1.5 }],
        x: "date",
        series: ["open", "high", "low"],
      },
      prop: "spec.series",
      received: ["open", "high", "low"],
      message: `a "candlestick" needs open/high/low/close series — "close" is missing`,
    },
    {
      name: "candlestick missing the open series",
      spec: {
        type: "candlestick",
        data: [{ date: "Jan", open: 1, high: 2, low: 0.5, close: 1.5 }],
        x: "date",
        series: ["high", "low", "close"],
      },
      prop: "spec.series",
      received: ["high", "low", "close"],
      message: `a "candlestick" needs open/high/low/close series — "open" is missing`,
    },
    {
      name: "distribution group names a column no row has",
      spec: {
        type: "histogram",
        data: [{ value: 1 }],
        x: "value",
        series: ["value"],
        group: "missing-col",
      },
      prop: "spec.group",
      received: "missing-col",
      message: `"group" names a column that no row has — the distribution would collapse to one group`,
    },
  ];

  it.each(cases)("$name", ({ spec, prop, received, message }) => {
    let caught: unknown;
    try {
      assertChartSpecContract(spec);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ChartContractError);
    const error = caught as InstanceType<typeof ChartContractError>;
    expect(error.prop).toBe(prop);
    expect(error.received).toEqual(received);
    expect(error.message).toContain(message);
  });

  it("does not throw for a spec with none of the above defects", () => {
    expect(() =>
      assertChartSpecContract({
        type: "line",
        data: [{ month: "Jan", revenue: 10 }],
        x: "month",
        series: ["revenue"],
      }),
    ).not.toThrow();
  });
});

// base (e5f37e50) threw on an unknown `group` even when `series` was ALSO
// too short for the type — the more specific defect (the column literally
// does not exist) outranks the structural "not enough of them" one. That
// ordering depends on `validateChartSpec` running the too-few-series check
// AFTER the group check: `assertChartSpecContract` exempts `too-few-series`
// from throwing (see the "checks added after the pin" block below), so
// running the too-few-series check first would let a `series: []` spec with
// a bogus `group` slip through unthrown, and the double would never see the
// `group` defect at all. With the group check running first, the double
// throws on the `group` defect, same message/prop/received as any other
// unknown-`group` spec (the message/prop/received table above already pins
// the non-empty-series case; this exercises the same check with an EMPTY
// `series`).
describe("assertChartSpecContract — group unknown-column outranks too-few-series", () => {
  const message = `"group" names a column that no row has — the distribution would collapse to one group`;

  it.each(["box", "histogram", "strip"] as const)(
    'throws for a "%s" spec with series: [] and an unknown group, with base\'s exact message/prop/received',
    (type) => {
      const spec = {
        type,
        data: [{ group: "A", value: 1 }],
        x: "group",
        series: [],
        group: "zz",
      };
      let caught: unknown;
      try {
        assertChartSpecContract(spec);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ChartContractError);
      const error = caught as InstanceType<typeof ChartContractError>;
      expect(error.prop).toBe("spec.group");
      expect(error.received).toBe("zz");
      expect(error.message).toContain(message);
    },
  );
});

// `validateChartSpec` checks added after the table above was pinned —
// too-few-series and the group/y2 field-applicability warnings — must not
// turn into a NEW throw from this double: base e5f37e50 never
// checked either, so a consumer's existing double-backed test rendering a
// spec with an empty/short `series` or an unread `group`/`y2` kept passing,
// and must keep doing so. Each one still shows up on `validateChartSpec`
// itself — only the wrapper's throw is suppressed.
describe("assertChartSpecContract — checks added after the pin stay non-throwing", () => {
  it("does not throw for series: [] (below the type's derived minimum)", () => {
    const spec = { type: "line", data: [{ month: "Jan", revenue: 10 }], x: "month", series: [] };
    expect(() => assertChartSpecContract(spec)).not.toThrow();
    // ...but `validateChartSpec` itself still flags it — this is a
    // non-throwing exemption in the double, not a validator change.
    const result = validateChartSpec(spec);
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "too-few-series")).toBe(true);
  });

  it("does not throw for a spec below its type's series minimum, non-empty case", () => {
    // `bar` needs 1 measure series; `stream` needs 2 — pick one genuinely short.
    const spec = {
      type: "scatter",
      data: [{ x: 1, y: 2, z: 3 }],
      x: "x",
      series: ["y"],
    };
    expect(() => assertChartSpecContract(spec)).not.toThrow();
  });

  it("does not throw when group is set on a type that never reads it", () => {
    const spec = {
      type: "line",
      data: [{ month: "Jan", revenue: 10 }],
      x: "month",
      series: ["revenue"],
      group: "revenue",
    };
    expect(() => assertChartSpecContract(spec)).not.toThrow();
    const result = validateChartSpec(spec);
    expect(result.issues.some((i) => i.code === "not-applicable" && i.path === "group")).toBe(true);
  });

  it("does not throw when y2 is set on a type that never reads it", () => {
    const spec = {
      type: "line",
      data: [{ month: "Jan", revenue: 10 }],
      x: "month",
      series: ["revenue"],
      y2: "revenue",
    };
    expect(() => assertChartSpecContract(spec)).not.toThrow();
    const result = validateChartSpec(spec);
    expect(result.issues.some((i) => i.code === "not-applicable" && i.path === "y2")).toBe(true);
  });
});

describe("readChartDoubleProps — round trip", () => {
  it("recovers xDataKey, series and dataLength from the rendered double", () => {
    const rows = [
      { date: new Date("2024-01-01"), revenue: 10 },
      { date: new Date("2024-02-01"), revenue: 20 },
      { date: new Date("2024-03-01"), revenue: 30 },
    ];
    const { container } = render(
      <LineChart data={rows} xDataKey="date" status="ready">
        <FakeSeries dataKey="revenue" />
      </LineChart>,
    );
    const el = container.querySelector('[data-chart="LineChart"]');
    const payload = readChartDoubleProps(el);
    expect(payload.component).toBe("LineChart");
    expect(payload.xDataKey).toBe("date");
    expect(payload.dataLength).toBe(3);
    expect(payload.status).toBe("ready");
    expect(payload.series).toEqual(["revenue"]);
  });
});

// ── CONSUMER-SHAPED regression: the exact input that used to pass a no-op mock

describe("consumer-shaped regression (the bug a no-op mock hid)", () => {
  function Dashboard() {
    return (
      <LineChart data={[{ turn: "A" }, { turn: "B" }]} xDataKey="turn">
        {null}
      </LineChart>
    );
  }

  it("fails loudly instead of silently passing (turn is not a valid Date)", () => {
    expect(() => render(<Dashboard />)).toThrow(ChartContractError);
  });
});

// ── Compile-time assignability (no `!`/`as` — a real structural check) ──────
// A double that stops accepting a prop the real component accepts fails
// `pnpm typecheck`, not this assertion — `expectAssignable<T>(value)` only
// compiles when `value`'s type is assignable to the explicit `T`, so a
// narrowed double breaks the BUILD, not a silent runtime pass.
function expectAssignable<T>(_value: T): void {
  /* compile-time-only — the call itself is the assertion */
}

describe("compile-time assignability", () => {
  it("every double is assignable to React.ComponentType<RealProps>", () => {
    expectAssignable<ComponentType<LineChartProps>>(LineChart);
    expectAssignable<ComponentType<AreaChartProps>>(AreaChart);
    expectAssignable<ComponentType<BarChartProps>>(BarChart);
    expectAssignable<ComponentType<ComposedChartProps>>(ComposedChart);
    expectAssignable<ComponentType<ScatterChartProps>>(ScatterChart);
    expectAssignable<ComponentType<CandlestickChartProps>>(CandlestickChart);
    expectAssignable<ComponentType<LiveLineChartProps>>(LiveLineChart);
    expectAssignable<ComponentType<PieChartProps>>(PieChart);
    expectAssignable<ComponentType<RingChartProps>>(RingChart);
    expectAssignable<ComponentType<FunnelChartProps>>(FunnelChart);
    expectAssignable<ComponentType<RadarChartProps>>(RadarChart);
    expectAssignable<ComponentType<ChoroplethChartProps>>(ChoroplethChart);
    expectAssignable<ComponentType<SankeyChartProps>>(SankeyChart);
    expectAssignable<ComponentType<GanttProps>>(Gantt);
    expectAssignable<ComponentType<AutoChartProps>>(AutoChart);
    expectAssignable<ComponentType<MetricCardProps>>(MetricCard);
    expectAssignable<ComponentType<MetricGridProps>>(MetricGrid);
    expectAssignable<ComponentType<ChartCardProps>>(ChartCard);
    expectAssignable<ComponentType<ChartFrameProps>>(ChartFrame);
    expectAssignable<ComponentType<SparklineProps>>(Sparkline);
    expectAssignable<ComponentType<TreeChartProps>>(TreeChart);
    expect(true).toBe(true);
  });
});

// Selection/Hover inputs — RM-073
describe("selection + hover-link inputs (RM-073)", () => {
  const rows = [{ name: "EMEA", sales: 1 }];

  it("throws ChartContractError on a non-function selectionStates", () => {
    expect(() =>
      assertChartContract("BarChart", { data: rows, selectionStates: "yes" }, { dataKind: "none" }),
    ).toThrow(ChartContractError);
  });

  it("rejects a non-function onHoverCategory and an object hoverCategory", () => {
    expect(() =>
      assertChartContract("LineChart", { onHoverCategory: 1 }, { dataKind: "none" }),
    ).toThrow(/onHoverCategory/);
    expect(() =>
      assertChartContract("LineChart", { hoverCategory: {} }, { dataKind: "none" }),
    ).toThrow(/hoverCategory/);
  });

  it("accepts well-formed inputs", () => {
    expect(() =>
      assertChartContract(
        "LineChart",
        {
          dimExcluded: false,
          hoverCategory: null,
          onHoverCategory: () => {},
          selectionStates: () => "selected",
        },
        { dataKind: "none" },
      ),
    ).not.toThrow();
  });
});

// Selection chrome — RM-145
describe("selection gesture inputs (RM-142 / RM-145)", () => {
  it("accepts the gesture props a real chart takes", () => {
    expect(() =>
      assertChartContract(
        "BarChart",
        {
          selectionGestures: ["range", "lasso"],
          onSelectionIntent: () => {},
          selectionConfirm: "explicit",
          selectionToolbar: "none",
          selectionHitRule: "contain",
          selectionField: "region",
        },
        { dataKind: "none" },
      ),
    ).not.toThrow();
  });

  it("throws on an onSelectionIntent without selectionGestures — the handler could never fire", () => {
    expect(() =>
      assertChartContract("BarChart", { onSelectionIntent: () => {} }, { dataKind: "none" }),
    ).toThrow(/can never fire/);
    expect(() =>
      assertChartContract(
        "BarChart",
        { onSelectionIntent: () => {}, selectionGestures: [] },
        { dataKind: "none" },
      ),
    ).toThrow(ChartContractError);
  });

  it("throws on an unknown gesture, confirm mode or toolbar value", () => {
    expect(() =>
      assertChartContract("LineChart", { selectionGestures: ["brush"] }, { dataKind: "none" }),
    ).toThrow(/selectionGestures/);
    expect(() =>
      assertChartContract("LineChart", { selectionConfirm: "later" }, { dataKind: "none" }),
    ).toThrow(/selectionConfirm/);
    expect(() =>
      assertChartContract("LineChart", { selectionToolbar: "top" }, { dataKind: "none" }),
    ).toThrow(/selectionToolbar/);
  });

  it("the BarChart double throws on the same miswiring", () => {
    expect(() =>
      render(
        <BarChart
          data={[{ region: "North", revenue: 1 }]}
          onSelectionIntent={() => {}}
          xDataKey="region"
        >
          {null}
        </BarChart>,
      ),
    ).toThrow(/can never fire/);
  });
});

// ── CHART_CONTRACT_SPECS is derived from the registry (RM-177) ──────────────

describe("CHART_CONTRACT_SPECS (RM-177)", () => {
  it("has the exact same key set as CHART_DEFINITIONS, and every value is that definition's own contract", () => {
    const definitionIds = Object.keys(CHART_DEFINITIONS).sort();
    const specIds = Object.keys(CHART_CONTRACT_SPECS).sort();
    expect(specIds).toStrictEqual(definitionIds);
    for (const id of definitionIds) {
      expect(CHART_CONTRACT_SPECS[id as keyof typeof CHART_CONTRACT_SPECS]).toBe(
        CHART_DEFINITIONS[id as keyof typeof CHART_DEFINITIONS].contract,
      );
    }
  });
});

// ── propNamedKeys' `aliasOf` names the violation after whichever of an aliased
// pair the caller actually wrote (RM-196 review F6) ─────────────────────────

describe("assertChartContract: propNamedKeys' aliasOf error naming", () => {
  const heatmapSpec = CHART_CONTRACT_SPECS.HeatmapChart;

  function violation(fn: () => void): ChartContractError {
    try {
      fn();
    } catch (error) {
      if (error instanceof ChartContractError) return error;
      throw error;
    }
    throw new Error("expected assertChartContract to throw a ChartContractError");
  }

  it('a caller on the OLD name (x) gets the violation named "x", not "xDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "A", row: "R", val: 1 }],
          xDataKey: "missing",
          yDataKey: "row",
          valueKey: "val",
          variant: "matrix",
        },
        heatmapSpec,
        { x: "missing", yDataKey: "row", valueKey: "val", variant: "matrix" },
      ),
    );
    expect(error.prop).toBe("x");
    expect(error.message).toMatch(/missing the key "missing"/);
  });

  it('an uncoercible calendar date under the OLD name (x) also names "x"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "banana", row: "R", val: 1 }],
          xDataKey: "col",
          yDataKey: "row",
          valueKey: "val",
          variant: "calendar",
        },
        heatmapSpec,
        { x: "col", yDataKey: "row", valueKey: "val", variant: "calendar" },
      ),
    );
    expect(error.prop).toBe("x");
    expect(error.message).toMatch(/RangeError: Invalid time value/);
  });

  it('a caller already on the NEW name (xDataKey) gets the violation named "xDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "A", row: "R", val: 1 }],
          xDataKey: "missing",
          yDataKey: "row",
          valueKey: "val",
          variant: "matrix",
        },
        heatmapSpec,
        { xDataKey: "missing", yDataKey: "row", valueKey: "val", variant: "matrix" },
      ),
    );
    expect(error.prop).toBe("xDataKey");
    expect(error.message).toMatch(/missing the key "missing"/);
  });
});

// ── RM-196 F2 (owner decision, 2026-09-27 — DEPRECATION.md §2): omitting BOTH
// spellings of a pair is no longer a compile error until 6.0. The real component
// only warns (see "HeatmapChart neither xDataKey/x nor yDataKey/y" below); the
// `./test` double keeps failing loudly, naming the NEW name `xDataKey` — a test
// author who forgets the prop entirely still gets a clear, immediate failure. ──

describe("assertChartContract: omitting both spellings of a required pair (RM-196 F2)", () => {
  const heatmapSpec = CHART_CONTRACT_SPECS.HeatmapChart;

  function violation(fn: () => void): ChartContractError {
    try {
      fn();
    } catch (error) {
      if (error instanceof ChartContractError) return error;
      throw error;
    }
    throw new Error("expected assertChartContract to throw a ChartContractError");
  }

  it('neither `xDataKey` nor `x` given: the double throws, naming "xDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "A", row: "R", val: 1 }],
          // xDataKey/x both intentionally omitted.
          yDataKey: "row",
          valueKey: "val",
          variant: "matrix",
        },
        heatmapSpec,
      ),
    );
    expect(error.prop).toBe("xDataKey");
    expect(error.message).toMatch(/required prop "xDataKey" is missing/);
  });

  // review R2-2: `yDataKey` is required only on `variant="matrix"` — the real
  // component ignores it on `variant="calendar"` (its own TSDoc says so), so the
  // double must not demand it there either.
  it('`variant="calendar"` with no `yDataKey`/`y`: does NOT throw', () => {
    expect(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ day: "2026-01-05", val: 1 }],
          xDataKey: "day",
          // yDataKey/y both intentionally omitted — ignored on the calendar variant.
          valueKey: "val",
          variant: "calendar",
        },
        heatmapSpec,
      ),
    ).not.toThrow();
  });

  it('`variant="matrix"` (the default) with no `yDataKey`/`y`: throws, naming "yDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "A", val: 1 }],
          xDataKey: "col",
          // yDataKey/y both intentionally omitted.
          valueKey: "val",
          variant: "matrix",
        },
        heatmapSpec,
      ),
    );
    expect(error.prop).toBe("yDataKey");
    expect(error.message).toMatch(/required prop "yDataKey" is missing/);
  });

  // review R2: `variant` unset (the common case — every existing test above and below
  // pins it explicitly) must be judged as its real default, `"matrix"` — not treated as
  // "no match" for every `onlyWhen` gate keyed on it, which used to silently exempt the
  // common no-`variant` caller from both the required-prop and the named-key checks.
  it('`variant` unset (no default given) with no `yDataKey`/`y`: throws, naming "yDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          data: [{ col: "A", val: 1 }],
          xDataKey: "col",
          // yDataKey/y both intentionally omitted, variant intentionally omitted too.
          valueKey: "val",
        },
        heatmapSpec,
      ),
    );
    expect(error.prop).toBe("yDataKey");
    expect(error.message).toMatch(/required prop "yDataKey" is missing/);
  });

  it('`variant` unset with `yDataKey` naming a column absent from a row: throws, naming "yDataKey"', () => {
    const error = violation(() =>
      assertChartContract(
        "HeatmapChart",
        {
          // `yDataKey` is SET (passes the required-prop check above); the row just
          // doesn't have the column it names — the propNamedKeys check, not
          // requiredPropsWhen, must be the one that catches this.
          data: [{ col: "A", val: 1 }],
          xDataKey: "col",
          yDataKey: "row",
          valueKey: "val",
        },
        heatmapSpec,
      ),
    );
    expect(error.prop).toBe("yDataKey");
    expect(error.message).toMatch(/missing the key "row" named by prop "yDataKey"/);
  });
});

// ── deprecatedProps (RM-177, ADR 0042 §8) ────────────────────────────────────

describe("resolveChartDoubleProps / configureChartTestDouble({ deprecatedProps })", () => {
  const aliases = [
    {
      from: "oldName",
      to: "newName",
      transform: "identity" as const,
      since: "6.0.0",
      removeIn: "7.0.0",
    },
  ];

  it("is a no-op with no aliases, or when the caller never used the old name", () => {
    const untouched = { newName: "kept" };
    expect(resolveChartDoubleProps("LineChart", untouched, undefined)).toBe(untouched);
    expect(resolveChartDoubleProps("LineChart", untouched, aliases)).toBe(untouched);
  });

  it("keeps BOTH the old and the new name in the returned record", () => {
    const resolved = resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases);
    expect(resolved).toMatchObject({ oldName: "value", newName: "value" });
  });

  it('"ignore" (the default) stays silent on a deprecated prop', () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases)).not.toThrow();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('"warn" logs once via console.warn and does not throw', () => {
    configureChartTestDouble({ deprecatedProps: "warn" });
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases)).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toMatch(/"oldName" is deprecated/);
    spy.mockRestore();
  });

  it('"warn" reports EVERY flagged prop on one render, not only the first', () => {
    const twoAliases = [
      ...aliases,
      {
        from: "oldSecond",
        to: "newSecond",
        transform: "identity" as const,
        since: "6.0.0",
        removeIn: "7.0.0",
      },
    ];
    configureChartTestDouble({ deprecatedProps: "warn" });
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    resolveChartDoubleProps("LineChart", { oldName: "value", oldSecond: "value2" }, twoAliases);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0]?.[0]).toMatch(/"oldName" is deprecated/);
    expect(spy.mock.calls[1]?.[0]).toMatch(/"oldSecond" is deprecated/);
    spy.mockRestore();
  });

  it('"warn" warns once per (component, old-prop-name) pair — a second render with the same old name stays silent', () => {
    configureChartTestDouble({ deprecatedProps: "warn" });
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases);
    resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('"throw" fails with a ChartContractError naming the old prop', () => {
    configureChartTestDouble({ deprecatedProps: "throw" });
    expect(() => resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases)).toThrow(
      ChartContractError,
    );
    expect(() => resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases)).toThrow(
      /"oldName" is deprecated/,
    );
  });

  it('resetChartTestDoubleConfig restores the default, "ignore"', () => {
    configureChartTestDouble({ deprecatedProps: "throw" });
    resetChartTestDoubleConfig();
    expect(() => resolveChartDoubleProps("LineChart", { oldName: "value" }, aliases)).not.toThrow();
  });
});

// ── deprecatedProps on a NESTED axis child (RM-192 fix round 2) ──────────────
//
// A container double never mounts its children (see `./doubles`' header), so an axis part's
// OWN alias check (`createInertAxisPart`, `./primitives.tsx`) never runs for one composed the
// normal way — `<LineChart><XAxis numTicks={5} /></LineChart>` — even though that is the
// shape almost every real usage takes. `assertAxisChildrenContract` now resolves (and, under
// `deprecatedProps: "warn" | "throw"`, flags) a recognised axis child's aliases itself.

describe("configureChartTestDouble({ deprecatedProps }) on a NESTED axis child", () => {
  const data = [{ date: new Date("2024-01-01"), revenue: 10 }];

  it('"throw": `numTicks` on a nested `<XAxis>` throws, even though LineChart never mounts it', () => {
    configureChartTestDouble({ deprecatedProps: "throw" });
    expect(() =>
      render(
        <LineChart data={data}>
          <XAxisPart numTicks={5} />
        </LineChart>,
      ),
    ).toThrow(/"numTicks" is deprecated/);
  });

  it('"warn": `numTicks` on a nested `<XAxis>` warns once', () => {
    configureChartTestDouble({ deprecatedProps: "warn" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <LineChart data={data}>
        <XAxisPart numTicks={5} />
      </LineChart>,
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"numTicks" is deprecated'));
    warn.mockRestore();
  });

  it('the default "ignore" mode stays silent on a nested `<XAxis>`\'s `numTicks`, and the container payload is unchanged', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const withOldName = render(
      <LineChart data={data}>
        <XAxisPart numTicks={5} />
      </LineChart>,
    );
    expect(warn).not.toHaveBeenCalled();
    // The payload lives on the double's own root (`data-chart-props`), not on RTL's
    // outer wrapper (`.container`) — reading `.container` itself has no such attribute,
    // so `readChartDoubleProps` silently falls back to `{ component: "" }` on both sides
    // and the comparison below passes no matter what `numTicks` did (RM-193 review P2-5).
    const payloadWithOldName = readChartDoubleProps(
      withOldName.container.querySelector("[data-chart-props]"),
    );
    expect(payloadWithOldName.component).not.toBe("");
    cleanup();
    const baseline = render(<LineChart data={data}>{null}</LineChart>);
    expect(payloadWithOldName).toEqual(
      readChartDoubleProps(baseline.container.querySelector("[data-chart-props]")),
    );
    warn.mockRestore();
  });
});

// ── deprecatedProps on a NESTED label part (RM-193) ──────────────────────────
//
// Same lesson as the axis block above, for `assertLabelChildrenContract`'s Bar check
// (ADR 0042 A.3 row 12): a Bar composed the normal way — `<BarChart><Bar showValues />
// </BarChart>` — never reaches `Bar`'s own alias check either, since a container double
// never mounts its children.

describe("configureChartTestDouble({ deprecatedProps }) on a NESTED Bar", () => {
  const data = [{ name: "Alpha", v: 30 }];

  it('"throw": `showValues` on a nested `<Bar>` throws, even though BarChart never mounts it', () => {
    configureChartTestDouble({ deprecatedProps: "throw" });
    expect(() =>
      render(
        <BarChart data={data}>
          <BarPart dataKey="v" showValues />
        </BarChart>,
      ),
    ).toThrow(/"showValues" is deprecated/);
  });

  it('"warn": `showValues` on a nested `<Bar>` warns once', () => {
    configureChartTestDouble({ deprecatedProps: "warn" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <BarChart data={data}>
        <BarPart dataKey="v" showValues />
      </BarChart>,
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"showValues" is deprecated'));
    warn.mockRestore();
  });

  it('the default "ignore" mode stays silent on a nested `<Bar>`\'s `showValues`, and the container payload is unchanged', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const withOldName = render(
      <BarChart data={data}>
        <BarPart dataKey="v" showValues />
      </BarChart>,
    );
    expect(warn).not.toHaveBeenCalled();
    // Same fix as the nested-axis block above (RM-193 review P2-5): read the double's own
    // root, not RTL's outer `.container` wrapper, or this compares `{ component: "" }` with
    // itself no matter what `showValues` did.
    const payloadWithOldName = readChartDoubleProps(
      withOldName.container.querySelector("[data-chart-props]"),
    );
    expect(payloadWithOldName.component).not.toBe("");
    cleanup();
    const baseline = render(
      <BarChart data={data}>
        <BarPart dataKey="v" />
      </BarChart>,
    );
    expect(payloadWithOldName).toEqual(
      readChartDoubleProps(baseline.container.querySelector("[data-chart-props]")),
    );
    warn.mockRestore();
  });
});

// ── Alias → payload round trip (RM-177 review) ───────────────────────────────
//
// `createChartContainerDouble` (private to `./doubles.tsx`) runs exactly two
// steps on every render: `record = resolveChartDoubleProps(name, raw, aliases)`,
// then `payload = buildChartDoublePayload(name, record, spec)`, JSON-stamped
// onto `data-chart-props`. Every alias list is `undefined` today (no rename
// item has landed yet), so nothing exercises that path end-to-end through an
// actual double. This drives the SAME two functions the factory calls, in the
// same order, then reads the payload back the way a consumer's test does —
// through `data-chart-props` / `readChartDoubleProps` — without waiting for a
// rename item or exporting the factory as new public API.
describe("alias → payload round trip (RM-177)", () => {
  it("an old boolean loading prop resolves to payload.status and survives the data-chart-props round trip", () => {
    const aliases = [
      {
        from: "loading",
        to: "status",
        transform: "loading-to-status" as const,
        since: "6.0.0",
        removeIn: "7.0.0",
      },
    ];
    const record = resolveChartDoubleProps("Gantt", { loading: true }, aliases);
    const payload = buildChartDoublePayload("Gantt", record, CHART_CONTRACT_SPECS.Gantt);
    expect(payload.status).toBe("loading");

    const el = document.createElement("div");
    el.setAttribute("data-chart-props", JSON.stringify(payload));
    expect(readChartDoubleProps(el)).toMatchObject({ status: "loading" });
  });
});
