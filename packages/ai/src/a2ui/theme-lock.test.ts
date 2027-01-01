import { CHARTS_A2UI_CATALOG_SCHEMA } from "@elabs-ai/components-charts";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

import {
  A2UI_CATALOG_SCHEMA,
  type A2uiCatalogSchema,
  type A2uiPropSchema,
  buildA2uiSurfaceSchema,
  validateA2uiSurface,
} from "./core";

/**
 * Theme lock (#637): the routes by which a stored tree could put an author's own colour on
 * the page. A chart spec is closed at every depth and takes no colour value. The general catalog
 * keeps the once-legal paint props until 7.0.0, each with a `deprecated-prop` warning
 * (`docs/DEPRECATION.md`); a `"propsMode": "listed"` entry leaves them out
 * (`packages/cli/test/a2ui-props-mode.test.mjs`).
 */
const CATALOG = {
  ...A2UI_CATALOG_SCHEMA,
  ...CHARTS_A2UI_CATALOG_SCHEMA,
} as unknown as A2uiCatalogSchema;

const check = (type: string, props: Record<string, unknown>) =>
  validateA2uiSurface({ a2ui: "1", root: { type, props } }, CATALOG);

describe("paint props in the general catalog are deprecated, not silent", () => {
  it("Slider.thumbProps warns", () => {
    const r = check("Slider", { thumbProps: [{ style: { background: "#ff0000" } }] });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([
      expect.objectContaining({ code: "deprecated-prop", path: "root.props.thumbProps" }),
    ]);
  });

  it("the five Gauge paint props warn", () => {
    const paint = {
      activeFill: "#ff00ff",
      inactiveFill: "rgb(0,255,0)",
      activeFillOpacity: 0.5,
      inactiveFillOpacity: 0.5,
      useGradient: true,
    };
    const r = check("Gauge", { value: 50, centerValue: 50, ...paint });
    expect(r.ok).toBe(true);
    expect(r.warnings!.map((w) => `${w.code}@${w.path}`)).toEqual(
      Object.keys(paint).map((name) => `deprecated-prop@root.props.${name}`),
    );
  });
});

const chart = (spec: Record<string, unknown>) =>
  check("AutoChart", {
    spec: { data: [{ team: "A", v: 1 }], x: "team", series: ["v"], ...spec },
  });
const at = (path: string) => `root.props.spec.${path}`;

/** The published JSON Schema must refuse and accept exactly what the validator does. */
const ajv = new Ajv2020({ strict: false }).compile(buildA2uiSurfaceSchema(CATALOG));
const ajvAccepts = (spec: Record<string, unknown>) =>
  ajv({
    a2ui: "1",
    root: {
      type: "AutoChart",
      props: { spec: { data: [{ team: "A", v: 1 }], x: "team", series: ["v"], ...spec } },
    },
  });

describe("AutoChart.spec refuses unknown keys and colour values, naming the path", () => {
  const cases: [string, Record<string, unknown>, string[]][] = [
    [
      "unknown top-level keys",
      { colors: ["#ff0000"], fill: "#00ff00", anyUnknownKey: 1 },
      ["colors", "fill", "anyUnknownKey"],
    ],
    [
      "a pinned category colour",
      { colorBy: { key: "team", colors: { A: "#ff0000" } } },
      ["colorBy.colors.A"],
    ],
    ["a series colour", { series: [{ key: "v", color: "rgb(255,0,0)" }] }, ["series[0].color"]],
    ...[0, 13, 99].map((n): [string, Record<string, unknown>, string[]] => [
      `series colour ${n}, which no theme defines`,
      { series: [{ key: "v", color: `var(--chart-${n})` }] },
      ["series[0].color"],
    ]),
    [
      "an unknown series key beside a valid one",
      { series: ["v", { key: "v", fill: "#f00" }] },
      ["series[1].fill"],
    ],
    [
      "a range annotation colour",
      { annotations: [{ kind: "range", x1: "A", x2: "B", color: "#ff0000" }] },
      ["annotations[0].color"],
    ],
    [
      "a reference shape colour",
      { shapes: [{ kind: "line", y: 1, style: { color: "red" } }] },
      ["shapes[0].style.color"],
    ],
    [
      "a token whose fallback is a colour",
      { series: [{ key: "v", color: "var(--nope, #ff0000)" }] },
      ["series[0].color"],
    ],
    ["a key both marker shapes refuse", { symbols: { fill: "#f00" } }, ["symbols.fill"]],
    ["a nested object in a data cell", { data: [{ team: { style: "x" } }] }, ["data[0].team"]],
    ["a treemap node colour", { hierarchy: { name: "a", color: "#f00" } }, ["hierarchy.color"]],
    [
      "a map geometry style",
      {
        geo: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { name: "A" },
              geometry: { type: "Point", coordinates: [0, 0], stroke: "#f00" },
            },
          ],
        },
      },
      ["geo.features[0].geometry.stroke"],
    ],
    [
      "names inherited from Object.prototype",
      { constructor: "#f00", tooltip: { toString: 1 } },
      ["constructor", "tooltip.toString"],
    ],
  ];

  it.each(cases)("%s", (_label, spec, paths) => {
    const r = chart(spec);
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.path)).toEqual(paths.map(at));
    expect(ajvAccepts(spec)).toBe(false);
  });

  it("has no open object, untyped array or `any` left at any depth", () => {
    const open: string[] = [];
    const walk = (s: A2uiPropSchema, path: string): void => {
      if (s.enum) return;
      if (s.anyOf) return s.anyOf.forEach((alt, i) => walk(alt, `${path}|${i}`));
      if (s.type === "any" || s.type === "node") open.push(path);
      if (s.type === "array") {
        if (s.items) walk(s.items, `${path}[]`);
        else open.push(path);
      }
      if (s.type === "object") {
        if (!s.properties && !s.additionalProperties) open.push(path);
        for (const [k, sub] of Object.entries(s.properties ?? {})) walk(sub, `${path}.${k}`);
        if (s.additionalProperties) walk(s.additionalProperties, `${path}{}`);
      }
    };
    walk(CATALOG.AutoChart!.props.spec!, "spec");
    expect(open).toEqual([]);
  });
});

describe("AutoChart.spec keeps accepting what stays on theme", () => {
  it.each([
    ["roles", { annotations: [{ kind: "row", category: "A", text: "n", color: "series:v" }] }],
    ["a data cell that only looks like a colour", { data: [{ team: "#123456", v: 1 }] }],
    [
      "responsive, tuple and tagged-union fields",
      {
        labels: { series: { base: "end", narrow: "key" } },
        axes: { y: { domain: ["auto", 10] } },
        analytics: [{ kind: "band", spread: { percentiles: [25, 75] } }],
        sort: { by: "v", dir: "desc" },
      },
    ],
  ])("%s", (_label, spec) => {
    const r = chart(spec);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(ajvAccepts(spec)).toBe(true);
  });

  it.each([
    ["series[0].color", { series: [{ key: "v", color: "var(--chart-2)" }] }],
    ["colorBy.colors", { colorBy: { key: "team", colors: { A: "var(--chart-mono-1)" } } }],
    [
      "annotations[0].color",
      { annotations: [{ kind: "row", category: "A", text: "n", color: "var(--chart-2)" }] },
    ],
    [
      "shapes[0].style.color",
      { shapes: [{ kind: "line", y: 1, style: { color: "var(--warning)" } }] },
    ],
  ])("a theme token in %s, with a deprecation warning", (path, spec) => {
    const r = chart(spec);
    expect(r.ok).toBe(true);
    expect(r.warnings!.map((w) => `${w.code}@${w.path}`)).toEqual([`deprecated-prop@${at(path)}`]);
    expect(ajvAccepts(spec)).toBe(true);
  });
});

it("a prop named after an Object.prototype member is unknown on every type", () => {
  const r = check("Card", { constructor: { x: "#f00" }, toString: 1 });
  expect(r.errors.map((e) => `${e.code}@${e.path}`)).toEqual([
    "unknown-prop@root.props.constructor",
    "unknown-prop@root.props.toString",
  ]);
  expect(
    validateA2uiSurface({ a2ui: "1", root: { type: "constructor" } }, CATALOG).errors[0]!.code,
  ).toBe("unknown-type");
});
