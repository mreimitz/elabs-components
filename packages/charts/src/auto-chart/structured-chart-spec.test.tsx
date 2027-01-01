/**
 * structured-chart-spec.test.tsx (#681) — the specs made of connections
 * (`sankey`, `network`, `tree`) and the flat `parallel`: each draws what the
 * hand-composed chart draws, and a broken graph is a validation problem and a
 * fallback, never a crash.
 *
 * Same measurement mocks as `auto-chart.test.tsx`: jsdom lays nothing out.
 */
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => <div>{children({ width: 560, height: 288 })}</div>,
}));

const MEASURED_BOX = { width: 560, height: 288 };
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

beforeAll(() => {
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // jsdom has no SVG geometry; a sankey link measures its own path.
  if (!("getTotalLength" in Element.prototype)) {
    Object.assign(Element.prototype, { getTotalLength: () => 0 });
  }
});

import {
  NetworkChart,
  type NetworkLayout,
  ParallelCoordinatesChart,
  SankeyChart,
  SankeyLink,
  SankeyNode,
  SankeyTooltip,
  TreeChart,
} from "../charts";
import { AutoChart } from "./auto-chart";
import type {
  AnyChartSpec,
  ChartSpec,
  NetworkChartSpec,
  SankeyChartSpec,
  TreeChartSpec,
} from "./chart-spec";
import {
  CHART_TYPES,
  inferChartType,
  isChartType,
  isStructuredChartSpec,
  isStructuredChartType,
  STRUCTURED_CHART_TYPES,
} from "./infer-chart-type";
import { STRUCTURED_SPEC_LIMITS } from "./structured-spec";
import { validateChartSpec } from "./validate-chart-spec";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SANKEY: SankeyChartSpec = {
  type: "sankey",
  nodes: [{ id: "ads", label: "Paid ads" }, { id: "organic", label: "Organic" }, { id: "shop" }],
  links: [
    { source: "ads", target: "shop", value: 42 },
    { source: "organic", target: "shop", value: 31 },
  ],
  valueFormat: "number",
};

const NETWORK: NetworkChartSpec = {
  type: "network",
  nodes: [
    { id: "api", label: "API", group: "core" },
    { id: "db", label: "Database", group: "core", value: 9 },
    { id: "web", label: "Web", group: "edge" },
  ],
  links: [
    { source: "web", target: "api", value: 3 },
    { source: "api", target: "db" },
    { source: "db", target: "web" },
  ],
};

const TREE: TreeChartSpec = {
  type: "tree",
  data: [
    { code: 1, boss: null, who: "Ada" },
    { code: 3, boss: 2, who: "Cleo" },
    { code: 2, boss: 1, who: "Ben" },
    { code: 4, boss: 1, who: "Dev" },
  ],
  idKey: "code",
  parentKey: "boss",
  labelKey: "who",
};

const PARALLEL: ChartSpec = {
  type: "parallel",
  data: [
    { name: "Model A", price: 900, weight: 1.2, range: 14 },
    { name: "Model B", price: 1400, weight: 1.6, range: 18 },
    { name: "Model C", price: 700, weight: 2.1, range: 9 },
  ],
  x: "name",
  series: [{ key: "price", label: "Price" }, "weight", "range"],
};

/** Renders, and waits for the charts that are loaded on demand. */
async function renderLoaded(ui: ReactElement) {
  const view = render(ui);
  await waitFor(() =>
    expect(view.container.querySelector('[data-slot="structured-chart-loading"]')).toBeNull(),
  );
  return view;
}

/** The chart region's markup, with the ids React and the charts mint per mount blanked. */
async function regionHtml(ui: ReactElement): Promise<string> {
  const { container, unmount } = render(ui);
  const region = container.querySelector("[data-chart-breakpoint]");
  expect(region).not.toBeNull();
  const html = region?.outerHTML ?? "";
  unmount();
  return html
    .replace(/(id|for|aria-labelledby|aria-describedby|aria-owns|aria-controls)="[^"]*"/g, "")
    .replace(/url\(#[^)]*\)/g, "url()");
}

function problem(spec: unknown) {
  const result = validateChartSpec(spec);
  return { ok: result.ok, ...result.issues.find((i) => i.severity !== "warning") };
}

describe("AutoChart draws the same as the hand-composed chart", () => {
  // The chart's code is here before the first render, so both sides are read at
  // the same moment of their entrance.
  beforeAll(async () => {
    (await renderLoaded(<AutoChart spec={SANKEY} />)).unmount();
  });

  it("sankey", async () => {
    const format = (value: number) => String(value);
    const html = await regionHtml(<AutoChart spec={{ ...SANKEY, title: "Visits" }} />);
    expect(html).toBe(
      await regionHtml(
        <SankeyChart
          accessibleLabel="Visits"
          data={{
            nodes: [{ name: "Paid ads" }, { name: "Organic" }, { name: "shop" }],
            links: [
              { source: 0, target: 2, value: 42 },
              { source: 1, target: 2, value: 31 },
            ],
          }}
        >
          <SankeyLink />
          <SankeyNode formatValue={format} />
          <SankeyTooltip formatValue={format} />
        </SankeyChart>,
      ),
    );
    expect(html).toContain("Paid ads");
    expect(html).toMatch(/sankey-links/);
  });

  it.each<NetworkLayout>(["force", "circular", "arc"])("network, layout %s", async (layout) => {
    const html = await regionHtml(<AutoChart spec={{ ...NETWORK, layout }} />);
    expect(html).toBe(
      await regionHtml(
        <NetworkChart
          copyValueOnActivate
          layout={layout}
          links={NETWORK.links}
          nodes={NETWORK.nodes}
        />,
      ),
    );
    expect(html).toContain("Database");
  });

  it("network without a layout settles as a force layout", async () => {
    expect(await regionHtml(<AutoChart spec={NETWORK} />)).toBe(
      await regionHtml(<AutoChart spec={{ ...NETWORK, layout: "force" as const }} />),
    );
  });

  it("tree, from rows in any order, siblings in row order", async () => {
    const html = await regionHtml(<AutoChart spec={TREE} />);
    expect(html).toBe(
      await regionHtml(
        <TreeChart
          copyValueOnActivate
          data={{
            id: "1",
            name: "Ada",
            children: [
              { id: "2", name: "Ben", children: [{ id: "3", name: "Cleo" }] },
              { id: "4", name: "Dev" },
            ],
          }}
        />,
      ),
    );
    expect(html).toContain("Cleo");
  });

  it("parallel", async () => {
    const html = await regionHtml(<AutoChart spec={PARALLEL} />);
    expect(html).toBe(
      await regionHtml(
        <ParallelCoordinatesChart
          copyValueOnActivate
          data={PARALLEL.data}
          dimensions={[{ key: "price", label: "Price" }, { key: "weight" }, { key: "range" }]}
          entity="name"
        />,
      ),
    );
    expect(html).toContain("Price");
  });

  it("shows the title once above a structured chart", async () => {
    const { getAllByText } = await renderLoaded(<AutoChart spec={{ ...TREE, title: "Team" }} />);
    expect(getAllByText("Team")).toHaveLength(1);
  });
});

describe("drill-down", () => {
  it.each([
    ["network", NETWORK as AnyChartSpec, { id: "api", label: "API" }],
    ["parallel", PARALLEL as AnyChartSpec, { name: "Model A" }],
  ])("%s reports the activated datapoint", async (_name, spec, datum) => {
    const onDatapointClick = vi.fn();
    const { container } = await renderLoaded(
      <AutoChart onDatapointClick={onDatapointClick} spec={spec} />,
    );
    const target = container.querySelector('[data-slot="chart-datapoint-layer"] button');
    fireEvent.click(target as Element);
    expect(onDatapointClick.mock.calls[0]?.[0].datum).toMatchObject(datum);
  });

  it("tree hands back the host's own row", async () => {
    const onDatapointClick = vi.fn();
    const { getByRole } = await renderLoaded(
      <AutoChart onDatapointClick={onDatapointClick} spec={TREE} />,
    );
    fireEvent.click(getByRole("treeitem", { name: /^Dev/ }));
    expect(onDatapointClick.mock.calls[0]?.[0].datum).toMatchObject({
      id: "4",
      data: TREE.data[3],
    });
  });
});

describe("validation", () => {
  it.each([
    ["sankey", SANKEY],
    ["network with a loop", NETWORK],
    ["tree", TREE],
    ["parallel", PARALLEL],
  ])("accepts a sound %s", (_name, spec) => {
    expect(validateChartSpec(spec)).toMatchObject({ ok: true, issues: [] });
  });

  const link = (source: string, target: string, value: unknown = 1) => ({ source, target, value });
  const rows = (...pairs: [unknown, unknown][]) => ({
    ...TREE,
    labelKey: undefined,
    data: pairs.map(([code, boss]) => ({ code, boss })),
  });

  const broken: [string, unknown, string, string][] = [
    [
      "sankey: flat fields instead of nodes",
      { type: "sankey", data: [], x: "a", series: [] },
      "nodes",
      "wrong-type",
    ],
    ["sankey: links missing", { ...SANKEY, links: undefined }, "links", "wrong-type"],
    [
      "sankey: a node without an id",
      { ...SANKEY, nodes: [{ label: "x" }] },
      "nodes[0].id",
      "missing-id",
    ],
    [
      "sankey: two nodes with one id",
      { ...SANKEY, nodes: [{ id: "a" }, { id: "a" }] },
      "nodes[1].id",
      "duplicate-id",
    ],
    [
      "sankey: a link to a missing node",
      { ...SANKEY, links: [link("ads", "nowhere")] },
      "links[0].target",
      "missing-node",
    ],
    [
      "sankey: a link from a missing node",
      { ...SANKEY, links: [link("nowhere", "ads")] },
      "links[0].source",
      "missing-node",
    ],
    [
      "sankey: a link with no value",
      { ...SANKEY, links: [{ source: "ads", target: "shop" }] },
      "links[0].value",
      "invalid-value",
    ],
    [
      "sankey: a negative flow",
      { ...SANKEY, links: [link("ads", "shop", -1)] },
      "links[0].value",
      "invalid-value",
    ],
    ["sankey: nothing flows", { ...SANKEY, links: [link("ads", "shop", 0)] }, "links", "no-flow"],
    [
      "sankey: a loop",
      { ...SANKEY, links: [link("ads", "shop"), link("shop", "organic"), link("organic", "ads")] },
      "links",
      "cycle",
    ],
    ["sankey: a node feeding itself", { ...SANKEY, links: [link("ads", "ads")] }, "links", "cycle"],
    [
      "network: a link to a missing node",
      { ...NETWORK, links: [link("api", "nowhere")] },
      "links[0].target",
      "missing-node",
    ],
    [
      "network: a node that is not an object",
      { ...NETWORK, nodes: ["api"] },
      "nodes[0]",
      "wrong-type",
    ],
    [
      "network: a value that is not a number",
      { ...NETWORK, links: [link("api", "db", "3")] },
      "links[0].value",
      "invalid-value",
    ],
    ["network: an unknown layout", { ...NETWORK, layout: "spiral" }, "layout", "invalid-value"],
    ["tree: no idKey", { ...TREE, idKey: undefined }, "idKey", "wrong-type"],
    ["tree: idKey names no column", { ...TREE, idKey: "nope" }, "idKey", "unknown-column"],
    [
      "tree: parentKey names no column",
      { ...TREE, parentKey: "nope" },
      "parentKey",
      "unknown-column",
    ],
    ["tree: labelKey names no column", { ...TREE, labelKey: "nope" }, "labelKey", "unknown-column"],
    ["tree: a row without an id", rows([1, null], [null, 1]), "data[1].code", "missing-id"],
    [
      "tree: two rows with one id",
      rows([1, null], [2, 1], ["2", 1]),
      "data[2].code",
      "duplicate-id",
    ],
    ["tree: a missing parent", rows([1, null], [2, 9]), "data[1].boss", "missing-node"],
    ["tree: two roots", rows([1, null], [2, ""]), "data[1].boss", "multiple-roots"],
    ["tree: every row in a loop", rows([1, 2], [2, 1]), "data[0].boss", "cycle"],
    ["tree: a loop beside the root", rows([1, null], [2, 3], [3, 2]), "data[1].boss", "cycle"],
    ["tree: a row that is its own parent", rows([1, null], [2, 2]), "data[1].boss", "cycle"],
    [
      "tree: a label that is an object",
      { ...TREE, data: [{ code: 1, boss: null, who: { first: "Ada" } }] },
      "data[0].who",
      "wrong-type",
    ],
    ["parallel: one axis", { ...PARALLEL, series: ["price"] }, "series", "too-few-series"],
    [
      "parallel: too few axes",
      { ...PARALLEL, series: ["price", "weight"] },
      "series",
      "too-few-series",
    ],
  ];

  it.each(broken)("%s", (_name, spec, path, code) => {
    expect(problem(spec)).toMatchObject({ ok: false, path, code });
  });

  it.each(broken)("renders a fallback, never throws — %s", (_name, spec) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<AutoChart spec={spec as AnyChartSpec} />);
    expect(container.querySelector('[data-slot="chart-fallback"]')).toBeInTheDocument();
    // Refused before it is drawn, not caught after the chart threw.
    expect(error).not.toHaveBeenCalled();
  });

  it("names the loop it found", () => {
    const { message } = problem(rows([1, null], [2, 4], [3, 2], [4, 3])) as { message: string };
    expect(message).toMatch(/2.*4.*3.*2/);
  });

  it("draws two nodes with one label, each on its own", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = await renderLoaded(
      <AutoChart
        spec={{
          type: "sankey",
          nodes: [{ id: "a", label: "Other" }, { id: "b", label: "Other" }, { id: "c" }],
          links: [link("a", "c") as never, link("b", "c") as never, link("b", "c") as never],
        }}
      />,
    );
    const names = [...container.querySelectorAll('[data-slot="sankey-node-name"]')];
    expect(names.map((name) => name.textContent)).toEqual(["Other", "Other", "c"]);
    expect(error).not.toHaveBeenCalled();
  });

  it("lets a one-row tree leave the parent column out", async () => {
    const spec = { ...TREE, data: [{ code: 1, who: "Ada" }] };
    expect(validateChartSpec(spec)).toMatchObject({ ok: true, issues: [] });
    const { getByRole } = await renderLoaded(<AutoChart spec={spec} />);
    expect(getByRole("treeitem", { name: /^Ada/ })).toBeInTheDocument();
  });

  it("warns that a seventh parallel axis is not drawn", () => {
    const series = ["a", "b", "c", "d", "e", "f", "g"];
    const row = Object.fromEntries(series.map((key, i) => [key, i]));
    const result = validateChartSpec({
      type: "parallel",
      data: [{ n: "x", ...row }],
      x: "n",
      series,
    });
    expect(result).toMatchObject({
      ok: true,
      issues: [{ path: "series", code: "too-many-series", severity: "warning" }],
    });
  });

  it("warns about the parallel rows that are drawn broken, or not at all", () => {
    const data = [
      { name: "A", price: 5, weight: null, range: 7 },
      { name: "B", price: 1, weight: 2, range: 3 },
      { name: "C", price: "", range: "n/a" },
    ];
    expect(validateChartSpec({ ...PARALLEL, data })).toMatchObject({
      ok: true,
      issues: [
        {
          path: "data",
          code: "missing-value",
          severity: "warning",
          message: expect.stringMatching(/^1 of 3 rows .*data\[0\]\.weight/),
        },
        {
          path: "data",
          code: "row-not-drawn",
          severity: "warning",
          message: expect.stringMatching(/^1 of 3 rows /),
        },
      ],
    });
  });

  it.each([SANKEY, NETWORK, TREE, PARALLEL])(
    "warns that a highlight does nothing here: $type",
    (spec) => {
      expect(validateChartSpec({ ...spec, highlight: { series: ["a"] } })).toMatchObject({
        ok: true,
        issues: [{ path: "highlight", code: "not-applicable", severity: "warning" }],
      });
    },
  );

  it.each([SANKEY, NETWORK, TREE, PARALLEL])(
    "warns about every facet, highlight list and option that does nothing here: $type",
    (spec) => {
      const ignored = {
        facet: { by: "name" },
        fillBetween: [{ series: "A", to: 1 }],
        kindKey: "name",
        stepTones: { decrease: "negative" },
        connectors: false,
        start: { label: "First" },
        end: { show: false },
        callouts: [{ label: "A", note: "Look" }],
        xOrder: ["A"],
        yOrder: ["A"],
      };
      for (const [key, value] of Object.entries(ignored)) {
        expect(validateChartSpec({ ...spec, [key]: value })).toMatchObject({
          ok: true,
          issues: [{ path: key, code: "not-applicable", severity: "warning" }],
        });
      }
      for (const list of ["series", "categories", "rows", "panels"]) {
        expect(validateChartSpec({ ...spec, highlight: { [list]: ["A"] } }).issues).toMatchObject([
          { path: "highlight", code: "not-applicable", severity: "warning" },
        ]);
      }
    },
  );

  describe.each([SANKEY, NETWORK])("a colour of one's own on a $type", (spec) => {
    it.each([
      ["nodes", "color", "red"],
      ["nodes", "tone", "positive"],
      ["links", "color", "var(--chart-1)"],
      ["links", "tone", "negative"],
    ] as const)("is refused: %s, %s", (list, field, value) => {
      const entries = (spec[list] as object[]).map((entry, i) =>
        i === 1 ? { ...entry, [field]: value } : entry,
      );
      const result = problem({ ...spec, [list]: entries });
      expect(result).toMatchObject({
        ok: false,
        path: `${list}[1].${field}`,
        code: "invalid-value",
      });
      expect(result.message).toContain("refused");
    });
  });

  it("leaves a tree row's own colour column alone: it is data", () => {
    const data = TREE.data.map((row) => ({ ...row, color: "red", tone: "warm" }));
    expect(validateChartSpec({ ...TREE, data })).toMatchObject({ ok: true, issues: [] });
  });

  it("holds a parallel axis to the colour rules of every series", () => {
    const first = (fields: object) => ({
      ...PARALLEL,
      series: PARALLEL.series.map((entry, i) =>
        i > 0 ? entry : { ...(typeof entry === "string" ? { key: entry } : entry), ...fields },
      ),
    });
    expect(validateChartSpec(first({ tone: "positive" }))).toMatchObject({
      ok: true,
      issues: [{ path: "series[0].tone", code: "not-applicable", severity: "warning" }],
    });
    for (const free of [{ tone: "red" }, { color: "red" }]) {
      expect(problem(first(free))).toMatchObject({ ok: false, code: "invalid-value" });
    }
  });

  it("still reports an unknown version as a warning", () => {
    expect(validateChartSpec({ ...SANKEY, version: 2 })).toMatchObject({
      ok: true,
      issues: [{ code: "unsupported-version", severity: "warning" }],
    });
  });
});

describe("size limits", () => {
  const { sankey, network, tree } = STRUCTURED_SPEC_LIMITS;
  const nodes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));
  /** `m` links that only ever run from a lower node to a higher one. */
  const links = (n: number, m: number) =>
    Array.from({ length: m }, (_, i) => {
      const source = i % (n - 1);
      return { source: String(source), target: String(source + 1), value: 1 };
    });
  const graph = (type: string, n: number, m: number, layout?: NetworkLayout) => ({
    type,
    layout,
    nodes: nodes(n),
    links: links(n, m),
  });
  /** `depth` levels in a line, and the rest of the rows under the root. */
  const rows = (n: number, depth: number) => ({
    type: "tree",
    idKey: "id",
    parentKey: "up",
    data: Array.from({ length: n }, (_, i) => ({
      id: i,
      up: i === 0 ? null : i < depth ? i - 1 : 0,
    })),
  });

  it.each([
    ["sankey nodes", graph("sankey", sankey.nodes + 1, 5), "nodes", sankey.nodes],
    ["sankey links", graph("sankey", 5, sankey.links + 1), "links", sankey.links],
    [
      "force network nodes",
      graph("network", network.force.nodes + 1, 5),
      "nodes",
      network.force.nodes,
    ],
    [
      "force network links",
      graph("network", 5, network.force.links + 1),
      "links",
      network.force.links,
    ],
    [
      "circular network nodes",
      graph("network", network.circular.nodes + 1, 5, "circular"),
      "nodes",
      network.circular.nodes,
    ],
    [
      "arc network links",
      graph("network", 5, network.arc.links + 1, "arc"),
      "links",
      network.arc.links,
    ],
    ["tree rows", rows(tree.rows + 1, 2), "data", tree.rows],
    ["tree levels", rows(tree.depth + 1, tree.depth + 1), "data", tree.depth],
    ["a huge, very deep tree", rows(50_000, 50_000), "data", tree.rows],
  ])("refuses too many %s, in the validator and before drawing", (_name, spec, path, limit) => {
    expect(problem(spec)).toMatchObject({
      ok: false,
      path,
      code: "too-large",
      message: expect.stringContaining(`at most ${limit}`),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getByText, container } = render(<AutoChart spec={spec as unknown as AnyChartSpec} />);
    expect(getByText("Too many items to draw as a chart.")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`at most ${limit}`));
  });

  it.each([
    ["sankey", graph("sankey", sankey.nodes, sankey.links)],
    ["force network", graph("network", network.force.nodes, network.force.links)],
    [
      "circular network",
      graph("network", network.circular.nodes, network.circular.links, "circular"),
    ],
    ["arc network", graph("network", network.arc.nodes, network.arc.links, "arc")],
    ["tree", rows(tree.rows, tree.depth)],
  ])("draws the largest %s that validates", async (_name, spec) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(validateChartSpec(spec).ok).toBe(true);
    const { container } = await renderLoaded(<AutoChart spec={spec as unknown as AnyChartSpec} />);
    expect(container.querySelector('[data-slot="chart-fallback"]')).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("a spec that is still arriving", () => {
  it.each([
    [{ type: "sankey" }],
    [{ type: "sankey", nodes: SANKEY.nodes }],
    [{ type: "network", nodes: [] }],
    [{ type: "tree", idKey: "code" }],
  ])("draws the empty box: %j", (partial) => {
    const { getByRole } = render(<AutoChart spec={partial as unknown as AnyChartSpec} />);
    expect(getByRole("status")).toHaveTextContent("No data to display");
  });

  it("server-renders the loading box, not the chart", () => {
    const html = renderToString(<AutoChart spec={{ ...SANKEY, title: "Visits" }} />);
    expect(html).toContain("Visits");
    expect(html).toContain('data-slot="structured-chart-loading"');
  });

  it("draws the skeleton while loading", () => {
    const { getByRole, container } = render(<AutoChart loading spec={SANKEY} />);
    expect(getByRole("status")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("types", () => {
  it("lists the structured types apart from the flat ones", () => {
    expect(STRUCTURED_CHART_TYPES.filter((t) => isChartType(t))).toEqual([]);
    expect(CHART_TYPES.filter((t) => isStructuredChartType(t))).toEqual([]);
    expect(CHART_TYPES).toContain("parallel");
  });

  it("never infers parallel for a row set with three measures", () => {
    const { type: _type, ...untyped } = PARALLEL;
    expect(inferChartType(untyped)).toBe("bar");
  });

  it("a plain ChartSpec keeps its type, and its fields, everywhere it is used", () => {
    const flat: ChartSpec = { data: PARALLEL.data, x: "name", series: ["price"] };
    const any: AnyChartSpec = flat;
    const result = validateChartSpec(flat);
    // Compile-time half: `value` is a ChartSpec, so `data` reads with no narrowing.
    expect(result.ok && result.value.data).toBe(flat.data);
    expect(isStructuredChartSpec(any)).toBe(false);
  });
});
