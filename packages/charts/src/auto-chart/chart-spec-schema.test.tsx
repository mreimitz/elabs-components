/**
 * chart-spec-schema.test.tsx — the published `chart-spec.schema.json` (#677) against the three
 * things it describes: the `ChartSpec` type, the specs in the stories, and `validateChartSpec`.
 *
 * `SHARED` is the one set of specs both sides judge. Where they differ, the spec sits in
 * `DATA_FACTS` or `SCHEMA_ONLY`, and the README names the reason.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { createElement, type ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AnyChartSpec,
  ChartSeriesSpec,
  ChartSpec,
  ChartSpecView,
  ChartType,
  FacetSpec,
  NetworkChartSpec,
  SankeyChartSpec,
  TreeChartSpec,
} from "./chart-spec";
import { CHART_SPEC_DEFAULTS, CHART_SPEC_FIELD_TYPES } from "./chart-spec-fields";
import { CHART_TYPES } from "./infer-chart-type";
import { validateChartSpec } from "./validate-chart-spec";

const drawn = vi.hoisted(() => ({ specs: [] as unknown[] }));
vi.mock("./auto-chart", async (original) => ({
  ...(await original<object>()),
  AutoChart: ({ spec }: { spec: unknown }) => {
    drawn.specs.push(spec);
    return null;
  },
}));

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (file: string) => JSON.parse(readFileSync(resolve(PACKAGE, file), "utf8"));

interface Node {
  properties?: Record<string, Node>;
  additionalProperties?: Node | false;
  items?: Node;
  anyOf?: Node[];
  description?: string;
  default?: unknown;
  enum?: unknown[];
  "x-chart-types"?: string[];
}
const pkg = readJson("package.json");
const schema = readJson("schemas/chart-spec.schema.json") as Node & {
  $defs: Record<string, Node>;
  "x-package-version": string;
};

const ajv = new Ajv2020({ strict: false, allErrors: true });
const accepts = ajv.compile(schema);
/** What a stored spec is: the value after a trip through JSON. */
const stored = (spec: unknown) => JSON.parse(JSON.stringify(spec));

/** The nodes at a path such as `series[].tone`, through every alternative of a union. */
function at(path: string, root = schema.$defs.ChartSpec as Node): Node[] {
  const open = (node: Node): Node[] => [node, ...(node.anyOf ?? []).flatMap(open)];
  let nodes = [root];
  for (const step of path.split(/\.|(?=\[\])/)) {
    nodes = nodes
      .flatMap(open)
      .flatMap((node) => (step === "[]" ? node.items : node.properties?.[step]) ?? []);
  }
  return nodes;
}

// ── The type ─────────────────────────────────────────────────────────────────

// `Record<keyof …, true>` fails the typecheck when a key is missing here or is no longer a field.
const FLAT: Record<keyof ChartSpec, true> = {
  version: true,
  type: true,
  data: true,
  x: true,
  xType: true,
  series: true,
  y2: true,
  group: true,
  hierarchy: true,
  palette: true,
  kind: true,
  emphasis: true,
  title: true,
  description: true,
  stacked: true,
  nulls: true,
  curve: true,
  symbols: true,
  orientation: true,
  donut: true,
  legend: true,
  valueFormat: true,
  currency: true,
  axes: true,
  dateFormat: true,
  locale: true,
  fields: true,
  size: true,
  shapeBy: true,
  trend: true,
  shapes: true,
  variant: true,
  valueKeys: true,
  delta: true,
  groupSmall: true,
  half: true,
  labels: true,
  annotations: true,
  analytics: true,
  selection: true,
  highlight: true,
  view: true,
  fillBetween: true,
  divergingCenter: true,
  sort: true,
  groupBy: true,
  colorBy: true,
  overlays: true,
  comparison: true,
  notes: true,
  byline: true,
  source: true,
  altText: true,
  tooltip: true,
  facet: true,
  dataFormat: true,
  zoomToDifferences: true,
  kindKey: true,
  stepTones: true,
  connectors: true,
  start: true,
  end: true,
  callouts: true,
  xOrder: true,
  yOrder: true,
  scrollbar: true,
  maxVisibleItems: true,
  scale: true,
  geo: true,
  match: true,
};
const SHARED_TEXT = {
  version: true,
  type: true,
  title: true,
  description: true,
  altText: true,
  notes: true,
  byline: true,
  source: true,
  locale: true,
} as const;
const SANKEY_KEYS: Record<keyof SankeyChartSpec, true> = {
  ...SHARED_TEXT,
  nodes: true,
  links: true,
  valueFormat: true,
  currency: true,
};
const NETWORK_KEYS: Record<keyof NetworkChartSpec, true> = {
  ...SHARED_TEXT,
  nodes: true,
  links: true,
  layout: true,
  valueFormat: true,
};
const TREE_KEYS: Record<keyof TreeChartSpec, true> = {
  ...SHARED_TEXT,
  data: true,
  idKey: true,
  parentKey: true,
  labelKey: true,
};
const SERIES_KEYS: Record<keyof ChartSeriesSpec, true> = {
  key: true,
  label: true,
  tone: true,
  fillStyle: true,
  color: true,
  axis: true,
  mark: true,
};
const FACET_KEYS: Record<keyof FacetSpec, true> = {
  by: true,
  columns: true,
  scales: true,
  sort: true,
  baseline: true,
  panelHeight: true,
  minPanelWidth: true,
  reverse: true,
  syncHover: true,
  showAt: true,
  panelTitle: true,
};
const VIEW_KEYS: Record<keyof ChartSpecView, true> = { window: true, highlight: true };

describe("the schema and the type", () => {
  const same = (node: Node | undefined, keys: object) =>
    expect(Object.keys(node?.properties ?? {}).sort()).toEqual(Object.keys(keys).sort());

  it("lists every field of the flat spec and no other", () => same(schema.$defs.ChartSpec, FLAT));
  it("lists every field of a sankey, a network and a tree", () => {
    same(schema.$defs.SankeyChartSpec, SANKEY_KEYS);
    same(schema.$defs.NetworkChartSpec, NETWORK_KEYS);
    same(schema.$defs.TreeChartSpec, TREE_KEYS);
  });
  it("lists every field of a series, a facet and a view", () => {
    same(at("series[]").flatMap((n) => n.anyOf ?? [])[1] ?? undefined, SERIES_KEYS);
    same(at("facet")[0], FACET_KEYS);
    same(at("view")[0], VIEW_KEYS);
  });
  it("names every chart type", () => {
    expect([...(at("type")[0]?.enum ?? [])].sort()).toEqual([...CHART_TYPES].sort());
  });
  it("describes every top-level field, in words an app author can read", () => {
    for (const def of ["ChartSpec", "SankeyChartSpec", "NetworkChartSpec", "TreeChartSpec"]) {
      for (const [name, field] of Object.entries(schema.$defs[def]?.properties ?? {})) {
        if (name === "type" && def !== "ChartSpec") continue;
        expect(field.description, `${def}.${name}`).toBeTruthy();
      }
    }
  });
  it("says what a field and its type say: the days a window takes in", () => {
    const text = at("view.window")[0]?.description;
    expect(text).toContain("The visible part of the x axis");
    expect(text).toContain("As the end it is included in full");
  });
  it.each(["chart-spec.schema.json", "chart-definitions.json"])(
    "%s has no reference to this repository",
    (file) => {
      const text = JSON.stringify(readJson(`schemas/${file}`));
      const internal =
        /.{0,40}(RM-\d|ADR[ -]\d|#\d{2,}\b(?!["\w])|\bF\d{2}\b|\{@link|ruling|orchestrator|module header|pnpm |\.tsx?\b|\.md\b).{0,20}/gi;
      expect(text.match(internal) ?? []).toEqual([]);
    },
  );
  it("carries the version of its package", () => {
    expect(schema["x-package-version"]).toBe(pkg.version);
    expect(readJson("schemas/chart-definitions.json").version).toBe(pkg.version);
  });
});

// ── The validator ────────────────────────────────────────────────────────────

const rows = [
  { m: "A", v: 1, w: 2, u: 3 },
  { m: "B", v: 2, w: 1, u: 4 },
];
const flat = (more: object = {}) => ({ type: "bar", data: rows, x: "m", series: ["v"], ...more });
const line = (more: object) => flat({ type: "line", ...more });
const nodes = [{ id: "a" }, { id: "b" }];
const links = [{ source: "a", target: "b", value: 1 }];
const sankey = (more: object = {}) => ({ type: "sankey", nodes, links, ...more });
const network = (more: object = {}) => ({ type: "network", nodes, links, ...more });
const tree = (more: object = {}) => ({
  type: "tree",
  data: [
    { id: 1, up: null },
    { id: 2, up: 1 },
  ],
  idKey: "id",
  parentKey: "up",
  ...more,
});
const many = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `n${i}` }));
const deep = (levels: number): object =>
  levels === 0 ? { name: "leaf", value: 1 } : { name: "node", children: [deep(levels - 1)] };
const ohlc = [{ d: "2026-01-01", open: 1, high: 3, low: 0, close: 2 }];

/** Both must say the same. `true`: valid. */
const SHARED: [name: string, valid: boolean, spec: unknown][] = [
  ["a bar chart", true, flat()],
  ["no type", true, flat({ type: undefined })],
  ["a type that does not exist", false, flat({ type: "donut" })],
  ["not an object", false, "bar"],
  ["no rows", true, flat({ data: [] })],
  ["data missing", false, { type: "bar", x: "m", series: ["v"] }],
  ["series missing", false, { type: "bar", data: rows, x: "m" }],
  ["x missing", false, { type: "bar", data: rows, series: ["v"] }],
  ["too few series", false, flat({ series: [] })],
  ["too few series, no rows", false, flat({ series: [], data: [] })],
  // Colours
  ["a tone", true, flat({ series: [{ key: "v", tone: "negative" }] })],
  ["a tone that does not exist", false, flat({ series: [{ key: "v", tone: "red" }] })],
  ["a series token", true, flat({ series: [{ key: "v", color: "var(--chart-2)" }] })],
  ["a hex colour", false, flat({ series: [{ key: "v", color: "#f00" }] })],
  ["a token that is no series colour", false, flat({ series: [{ key: "v", color: "var(--x)" }] })],
  ["a fill style", true, flat({ series: [{ key: "v", fillStyle: "hatch" }] })],
  ["a fill style that does not exist", false, flat({ series: [{ key: "v", fillStyle: "dots" }] })],
  ["a colour on a sankey node", false, sankey({ nodes: [{ id: "a", color: "red" }, nodes[1]] })],
  ["a tone on a network link", false, network({ links: [{ ...links[0], tone: "positive" }] })],
  // View and highlight
  ["a view by rows", true, line({ view: { window: { kind: "index", start: 0, end: 1 } } })],
  ["a view on a type without one", true, flat({ type: "pie", view: { highlight: {} } })],
  [
    "a view by dates",
    true,
    line({
      data: [
        { d: "2026-01-01", v: 1 },
        { d: "2026-01-02", v: 2 },
      ],
      x: "d",
      view: { window: { kind: "time", from: "2026-01-01", to: "2026-01-02" } },
    }),
  ],
  [
    "a view by half a row",
    false,
    line({ view: { window: { kind: "index", start: 0.5, end: 1 } } }),
  ],
  ["a view by words", false, line({ view: { window: { kind: "time", from: "May", to: "June" } } })],
  ["a view of an unknown kind", false, line({ view: { window: { kind: "zoom" } } })],
  ["a view window without an end", false, line({ view: { window: { kind: "index", start: 0 } } })],
  ["a view that is a list", false, line({ view: [] })],
  ["a view highlight that is text", false, line({ view: { highlight: { series: "v" } } })],
  ["a highlight", true, flat({ highlight: { categories: ["A", 2] } })],
  ["a highlight that is text", false, flat({ highlight: { categories: "A" } })],
  // Facet
  ["a facet", true, flat({ facet: { by: "m" } })],
  ["a facet per series", true, line({ facet: { by: { series: true } } })],
  ["a facet on a type without one", true, flat({ type: "scatter", facet: { by: "m" } })],
  ["a facet without by", false, flat({ facet: {} })],
  ["a facet by series: false", false, flat({ facet: { by: { series: false } } })],
  ["a facet with no width", false, flat({ facet: { by: "m", minPanelWidth: 0 } })],
  [
    "a facet rule without base",
    false,
    flat({ facet: { by: "m", showAt: { A: { narrow: true } } } }),
  ],
  ["an unknown panel figure", false, flat({ facet: { by: "m", panelTitle: { value: "max" } } })],
  // Fill, waterfall, heatmap
  ["a fill to a value", true, line({ fillBetween: [{ series: "v", to: 1, below: "series-2" }] })],
  ["a fill without a target", false, line({ fillBetween: [{ series: "v" }] })],
  [
    "a fill in a free colour",
    false,
    line({ fillBetween: [{ series: "v", to: 1, above: "#0f0" }] }),
  ],
  [
    "waterfall options",
    true,
    flat({ type: "waterfall", stepTones: { total: "neutral" }, connectors: "thick" }),
  ],
  [
    "a step tone that does not exist",
    false,
    flat({ type: "waterfall", stepTones: { total: "grey" } }),
  ],
  [
    "a step kind that does not exist",
    false,
    flat({ type: "waterfall", stepTones: { sum: "neutral" } }),
  ],
  ["connectors of no known kind", false, flat({ type: "waterfall", connectors: "dotted" })],
  ["step labels without totals", false, flat({ type: "waterfall", labels: { steps: {} } })],
  ["a callout without a note", false, flat({ type: "waterfall", callouts: [{ label: "A" }] })],
  ["an order of numbers", false, flat({ type: "waterfall", xOrder: [1, 2] })],
  // Types with needs of their own
  ["a treemap", true, { type: "treemap", hierarchy: deep(1) }],
  ["a treemap of twenty levels", true, { type: "treemap", hierarchy: deep(20) }],
  [
    "a heatmap with a hierarchy and no rows",
    true,
    { type: "heatmap", hierarchy: deep(1), series: ["v"] },
  ],
  [
    "a candlestick with a hierarchy and no series",
    false,
    { type: "candlestick", hierarchy: deep(1), data: ohlc, x: "d" },
  ],
  [
    "a view by a year and a month",
    true,
    line({ view: { window: { kind: "time", from: "2025", to: "2026-02" } } }),
  ],
  ["a treemap without a hierarchy", false, flat({ type: "treemap" })],
  ["a hierarchy without a type", true, { hierarchy: deep(1), palette: "mono" }],
  ["a palette on a treemap", true, { type: "treemap", hierarchy: deep(1), palette: "categorical" }],
  ["a palette that does not exist", false, { type: "treemap", hierarchy: deep(1), palette: "x" }],
  ["a palette on bars", false, flat({ palette: "mono" })],
  ["a palette on rows without a type", false, flat({ type: undefined, palette: "mono" })],
  ["a palette without rows or type", true, flat({ type: undefined, data: [], palette: "mono" })],
  [
    "a candlestick",
    true,
    { type: "candlestick", data: ohlc, x: "d", series: ["open", "high", "low", "close"] },
  ],
  [
    "a candlestick without a close",
    false,
    { type: "candlestick", data: ohlc, x: "d", series: ["open", "high", "low"] },
  ],
  ["a candlestick still loading", true, { type: "candlestick", data: [], x: "d", series: [] }],
  ["a parallel chart", true, flat({ type: "parallel", series: ["v", "w", "u"] })],
  ["a parallel chart of two axes", false, flat({ type: "parallel", series: ["v", "w"] })],
  ["a dumbbell of one series", true, flat({ type: "dumbbell" })],
  ["a locale", true, flat({ locale: "de-AT" })],
  ["a locale with an underscore", false, flat({ locale: "de_AT" })],
  ["a date preset", true, flat({ dateFormat: "month" })],
  ["date options", true, flat({ dateFormat: { day: "2-digit", timeZone: "Europe/Vienna" } })],
  ["a date preset that does not exist", false, flat({ dateFormat: "century" })],
  ["a date option that does not exist", false, flat({ dateFormat: { days: "2-digit" } })],
  // Connections
  ["a sankey", true, sankey()],
  ["a sankey without links", false, { type: "sankey", nodes }],
  ["a sankey link without a value", false, sankey({ links: [{ source: "a", target: "b" }] })],
  ["a sankey link below zero", false, sankey({ links: [{ ...links[0], value: -1 }] })],
  ["a sankey of 201 nodes", false, sankey({ nodes: many(201), links: [] })],
  ["a node without an id", false, network({ nodes: [{ label: "a" }], links: [] })],
  ["a node with an empty id", false, network({ nodes: [{ id: "" }], links: [] })],
  ["a network", true, network({ layout: "arc" })],
  ["a network link without a value", true, network({ links: [{ source: "a", target: "b" }] })],
  ["a network layout that does not exist", false, network({ layout: "grid" })],
  ["a force network of 101 nodes", false, network({ nodes: many(101), links: [] })],
  [
    "a circular network of 101 nodes",
    true,
    network({ nodes: many(101), links: [], layout: "circular" }),
  ],
  [
    "a circular network of 501 nodes",
    false,
    network({ nodes: many(501), links: [], layout: "circular" }),
  ],
  ["a tree", true, tree()],
  ["a tree without a parent column", false, tree({ parentKey: undefined })],
  ["a tree with an empty id column", false, tree({ idKey: "" })],
  ["a tree of 1,001 rows", false, tree({ data: many(1001) })],
];

/** Refused by the validator only: facts about the rows, the links or the runtime. */
const DATA_FACTS: [name: string, spec: unknown][] = [
  ["a series no row has", flat({ series: ["nope"] })],
  ["an x no row has", flat({ x: "nope" })],
  ["a group no row has", flat({ type: "box", group: "nope" })],
  ["a heatmap without a second label column", flat({ type: "heatmap" })],
  ["a fill to itself", line({ fillBetween: [{ series: "v", to: { series: "v" } }] })],
  [
    "a day that does not exist",
    line({ view: { window: { kind: "time", from: "2026-99-01", to: "2027" } } }),
  ],
  [
    "a day its month does not have",
    line({ view: { window: { kind: "time", from: "2026-01-01", to: "2026-02-30" } } }),
  ],
  ["a locale of the right shape that is none", flat({ locale: "zh-cmn-Hans-CN" })],
  ["rows without a type or a series", flat({ type: undefined, series: [] })],
  ["a tree whose id column no row has", tree({ idKey: "nope" })],
  ["a tree whose label column no row has", tree({ labelKey: "nope" })],
  ["a tree row without an id", tree({ data: [{ id: "", up: null }] })],
  ["date options Intl refuses", flat({ dateFormat: { timeZone: "Mars/Base" } })],
  ["a link to a missing node", network({ links: [{ source: "a", target: "z" }] })],
  ["two nodes with one id", network({ nodes: [nodes[0], nodes[0]], links: [] })],
  ["a loop in a sankey", sankey({ links: [links[0], { source: "b", target: "a", value: 1 }] })],
  ["a sankey in which nothing flows", sankey({ links: [{ ...links[0], value: 0 }] })],
  [
    "a tree with two roots",
    tree({
      data: [
        { id: 1, up: null },
        { id: 2, up: null },
      ],
    }),
  ],
  [
    "a tree of 201 levels",
    tree({ data: Array.from({ length: 201 }, (_, i) => ({ id: i + 1, up: i || null })) }),
  ],
];

/** Refused by the schema only: `AutoChart` ignores the field and draws. */
const SCHEMA_ONLY: [name: string, spec: unknown][] = [
  ["a field that does not exist", flat({ colour: "red" })],
  ["a field of the wrong type that the validator does not check", flat({ title: 5 })],
  ["an analytic without a kind", line({ analytics: [{}] })],
  ["an option of flat charts on a sankey", sankey({ facet: { by: "m" } })],
  ["a later version", flat({ version: 2 })],
  ["a list inside a row", flat({ data: [{ m: "A", v: 1, tags: ["x"] }] })],
];

describe("the schema and validateChartSpec", () => {
  const verdicts = (spec: unknown) => ({
    schema: accepts(stored(spec)),
    validator: validateChartSpec(stored(spec)).ok,
  });
  it.each(SHARED)("agree on %s (valid: %s)", (_name, valid, spec) => {
    expect(verdicts(spec), ajv.errorsText(accepts.errors)).toEqual({
      schema: valid,
      validator: valid,
    });
  });
  it.each(DATA_FACTS)("only the validator sees %s", (_name, spec) => {
    expect(verdicts(spec)).toEqual({ schema: true, validator: false });
  });
  it.each(SCHEMA_ONLY)("only the schema refuses %s", (_name, spec) => {
    expect(verdicts(spec)).toEqual({ schema: false, validator: true });
  });

  it("agree on the fewest series, for every chart type", () => {
    for (const type of CHART_TYPES) {
      for (let count = 0; count <= 4; count++) {
        const spec = { type, data: [], x: "m", series: ["v", "w", "u", "m"].slice(0, count) };
        const { schema: ours, validator } = verdicts(spec);
        expect(ours, `${type}, ${count} series`).toBe(validator);
      }
    }
  });
});

// ── Applies to, default ──────────────────────────────────────────────────────

/** One well-formed value per path of `CHART_SPEC_FIELD_TYPES`. */
const SAMPLES: Record<string, object> = {
  "series[].tone": { series: [{ key: "v", tone: "series-1" }] },
  "series[].fillStyle": { series: [{ key: "v", fillStyle: "solid" }] },
  y2: { y2: "w" },
  group: { group: "m" },
  palette: { palette: "mono" },
  highlight: { facet: { by: "m" }, highlight: { panels: ["A"] } },
  "highlight.series": { highlight: { series: ["v"] } },
  "highlight.categories": { highlight: { categories: ["A"] } },
  "highlight.rows": { highlight: { rows: ["A"] } },
  "highlight.panels": { facet: { by: "m" }, highlight: { panels: ["A"] } },
  view: { facet: { by: "m" }, view: {} },
  "view.window": { view: { window: { kind: "index", start: 0, end: 1 } } },
  facet: { facet: { by: "m" } },
  fillBetween: { fillBetween: [{ series: "v", to: 1 }] },
  kindKey: { kindKey: "m" },
  stepTones: { stepTones: {} },
  connectors: { connectors: true },
  start: { start: {} },
  end: { end: {} },
  callouts: { callouts: [] },
  "labels.steps": { labels: { steps: { totals: "all" } } },
  xOrder: { xOrder: ["A", "B"] },
  yOrder: { yOrder: ["A", "B"] },
};

describe("the facts about a field", () => {
  const paths = Object.keys(CHART_SPEC_FIELD_TYPES);

  it("lists the chart types the definitions and the validator state", () => {
    for (const [path, types] of Object.entries(CHART_SPEC_FIELD_TYPES)) {
      const lists = at(path).flatMap((node) => node["x-chart-types"] ?? []);
      expect([...new Set(lists)].sort(), path).toEqual([...types].sort());
    }
    expect(JSON.stringify(schema).match(/"x-chart-types":/g)).toHaveLength(paths.length);
  });

  it("the validator calls a field not applicable on every other type, and on no listed one", () => {
    // `hierarchy` has no such warning: its types come from the definitions' data kind.
    for (const path of paths.filter((p) => p !== "hierarchy")) {
      expect(SAMPLES[path], `a sample for ${path}`).toBeDefined();
      for (const type of CHART_TYPES) {
        const base = { data: [], x: "m", series: ["v", "w", "u"], type };
        const spec = { ...base, ...(type === "treemap" ? { hierarchy: deep(1) } : {}) };
        const own = SAMPLES[path] as { series?: object[] };
        const sample = own.series ? { series: [...own.series, "w", "u"] } : own;
        const { issues } = validateChartSpec({ ...spec, ...sample } as unknown);
        const top = path.split(/[.[]/)[0] as string;
        const ignored = issues.some(
          (issue) =>
            issue.code === "not-applicable" &&
            (issue.path.replace(/\[\d+\]/g, "[]") === path ||
              // One warning for the whole field on a type that reads nothing of it.
              (issue.path === top && (top === "highlight" || top === "view"))),
        );
        expect(ignored, `${path} on ${type}`).toBe(
          !(CHART_SPEC_FIELD_TYPES[path] as ReadonlySet<ChartType>).has(type),
        );
      }
    }
  });

  it("prints the defaults the code reads", () => {
    for (const [path, value] of Object.entries(CHART_SPEC_DEFAULTS)) {
      const network = path.startsWith("network.");
      const found = network
        ? at(path.slice("network.".length), schema.$defs.NetworkChartSpec)
        : at(path);
      expect(
        found.map((node) => node.default),
        path,
      ).toContainEqual(value);
    }
  });
});

// ── The stories ──────────────────────────────────────────────────────────────

/** Stories that show what `AutoChart` does with a spec it cannot draw. */
const BROKEN_ON_PURPOSE: Record<string, { schema: boolean; validator: boolean }> = {
  UnsupportedFallback: { schema: false, validator: false },
  NetworkSpecTooLarge: { schema: false, validator: false },
  // A loop is a fact about the links: see DATA_FACTS.
  SankeySpecWithLoop: { schema: true, validator: false },
};

describe("the specs in the stories", () => {
  afterEach(cleanup);
  const files = readdirSync(resolve(PACKAGE, "src"), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".stories.tsx"))
    .filter((file) =>
      /<AutoChart\b|component: AutoChart/.test(readFileSync(resolve(PACKAGE, "src", file), "utf8")),
    );

  it("finds the files", () => expect(files.length).toBeGreaterThanOrEqual(7));

  it.each(files)("%s", async (file) => {
    drawn.specs = [];
    const { default: meta, ...stories } = (await import(/* @vite-ignore */ `../${file}`)) as Record<
      string,
      { args?: object; render?: ComponentType; component?: ComponentType }
    >;
    for (const [name, story] of Object.entries(stories)) {
      const draw = story.render ?? meta?.render ?? meta?.component;
      if (!draw) continue;
      const from = drawn.specs.length;
      render(createElement(draw, { ...meta?.args, ...story.args }));
      cleanup();
      for (const spec of drawn.specs.slice(from)) {
        const given = stored(spec) as AnyChartSpec;
        const reason = `${name}: ${JSON.stringify(given).slice(0, 400)}`;
        const verdict = { schema: accepts(given), validator: validateChartSpec(given).ok };
        expect
          .soft(verdict, `${reason}\n${ajv.errorsText(accepts.errors)}`)
          .toEqual(BROKEN_ON_PURPOSE[name] ?? { schema: true, validator: true });
      }
    }
    expect(drawn.specs.length).toBeGreaterThan(0);
  });
});
