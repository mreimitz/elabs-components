import { describe, expect, it } from "vitest";

import { CHARTS_A2UI_CATALOG_SCHEMA } from "./catalog.generated";
import { CHARTS_A2UI_BINDINGS } from "./charts-catalog";

describe("charts A2UI catalog", () => {
  it("binds exactly the generated schema's types, all from this package", () => {
    expect(Object.keys(CHARTS_A2UI_BINDINGS).sort()).toEqual(
      Object.keys(CHARTS_A2UI_CATALOG_SCHEMA).sort(),
    );
    for (const [type, entry] of Object.entries(CHARTS_A2UI_CATALOG_SCHEMA)) {
      expect(entry.source, type).toBe("@elabs-ai/components-charts");
      expect(entry.builtin, type).toBeUndefined();
    }
  });

  it("AutoChart takes a required spec object and reports datapoint clicks and selection intents", () => {
    expect(CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.spec).toMatchObject({
      type: "object",
      required: true,
    });
    expect(CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.events).toEqual({
      datapointClick: "onDatapointClick",
      // Selection chrome — RM-145
      selectionIntent: "onSelectionIntent",
    });
    expect(CHARTS_A2UI_CATALOG_SCHEMA.ChartCard!.children).toBe(true);
  });

  it("describes ChartSpec.analytics: the kinds and the value union (RM-138 / RM-139)", () => {
    const spec = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.spec as { description?: string };
    const text = spec.description ?? "";
    expect(text).toContain("analytics?:");
    for (const kind of ["line", "band", "trend", "window", "forecast", "errorBars"]) {
      expect(text).toContain(kind);
    }
    for (const value of ["mean", "median", "{ percentile }", "{ stddev", "{ ci }", "{ poly"]) {
      expect(text).toContain(value);
    }
  });

  it("an agent's spec with analytics passes the AutoChart spec contract", async () => {
    const { assertAnalyticsSpecContract } = await import("../test/doubles");
    expect(() =>
      assertAnalyticsSpecContract([
        { kind: "line", value: "mean" },
        { kind: "band", spread: { percentiles: [25, 75] } },
        { kind: "trend", model: { poly: 3 } },
        { kind: "forecast", horizon: 6, season: 12 },
      ]),
    ).not.toThrow();
    expect(() => assertAnalyticsSpecContract([{ kind: "line", value: "average" }])).toThrow();
  });

  it("the closed spec schema takes an annotation id and lists no misspelling of it (#673)", () => {
    const spec = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.spec!;
    // The spec is a union since #681: only the one drawn from rows takes annotations.
    const annotated = spec.anyOf!.filter((shape) => shape.properties!.annotations);
    expect(annotated).toHaveLength(1);
    const item = annotated[0]!.properties!.annotations!.items!;
    // One entry per declared shape: a range and a line each have an x and a y form.
    const kinds = item.anyOf ?? [];
    expect(new Set(kinds.flatMap((kind) => kind.properties!.kind!.enum))).toEqual(
      new Set(["text", "range", "line", "row"]),
    );
    for (const kind of kinds) {
      expect(kind.properties!.id).toEqual({ type: "string" });
      expect(kind.requiredProperties).not.toContain("id");
      expect(kind.additionalProperties).toBeUndefined();
    }
  });

  // Selection chrome — RM-145
  it("describes ChartSpec.selection so an agent can ask for range and lasso selection", () => {
    const spec = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.spec as { description?: string };
    const text = spec.description ?? "";
    expect(text).toContain("selection?: { gestures: (range|rect|lasso|radial)[]");
    expect(text).toContain("confirm?: immediate|explicit");
    expect(text).toContain("a bar chart with range and lasso selection");
  });

  it("an agent's spec with selection passes the AutoChart selection contract", async () => {
    const { assertSelectionSpecContract } = await import("../test/contract");
    const handler = () => {};
    expect(() =>
      assertSelectionSpecContract({ gestures: ["range", "lasso"], confirm: "explicit" }, handler),
    ).not.toThrow();
    expect(() => assertSelectionSpecContract({ gestures: ["brush"] }, undefined)).toThrow();
    expect(() => assertSelectionSpecContract(undefined, handler)).toThrow(/can never fire/);
  });

  // RM-197: Responsive `plotHeight` carries a real schema (never `any`), `height` stays in
  // the catalog as a deprecated alias naming its replacement, `spec` covers choropleth, and
  // Sparkline's renamed `label` does the same — sourced from the manifest / JSDoc, not a
  // hand list (ADR 0042 §8).
  it("AutoChart.plotHeight is a real Responsive<ChartPlotHeight> schema, not `any`", () => {
    const plotHeight = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.plotHeight!;
    expect(plotHeight.type).not.toBe("any");
    expect(plotHeight.anyOf).toBeDefined();
    expect(plotHeight.anyOf!.length).toBeGreaterThanOrEqual(2);
    // A plain number, a bare `{ aspect }`, and the per-breakpoint `{ base, medium?, narrow? }`
    // object — flattened at the top level (P1-1), never nested inside a second `anyOf`.
    const shapes = plotHeight.anyOf!.map((s) => s.type);
    expect(shapes).toContain("number");
    expect(shapes).toContain("object");
    expect(plotHeight.anyOf!.some((s) => s.anyOf)).toBe(false);
  });

  it("AutoChart.height stays in the catalog, flagged deprecated, naming `plotHeight`", () => {
    const height = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.height!;
    expect(height.deprecated).toBe(true);
    expect(height.description).toMatch(/plotHeight/);
    expect(height.description).not.toMatch(/@deprecated/); // the raw JSDoc tag never leaks
  });

  it("AutoChart.spec's type union covers choropleth, with the fields that make it usable (P1-4)", () => {
    const spec = CHARTS_A2UI_CATALOG_SCHEMA.AutoChart!.props.spec as { description?: string };
    const text = spec.description ?? "";
    expect(text).toContain("choropleth");
    for (const field of ["geo?:", "match?:", "scale?:"]) expect(text).toContain(field);
  });

  it("Sparkline.label stays in the catalog, flagged deprecated, naming `accessibleLabel`", () => {
    const label = CHARTS_A2UI_CATALOG_SCHEMA.Sparkline!.props.label!;
    expect(label.deprecated).toBe(true);
    expect(label.description).toMatch(/accessibleLabel/);
  });

  // RM-197 fix round 1 (P1-3): defaults and enums joined from the ADR 0042 definitions
  // snapshot, not a hand list — `Sparkline.variant`'s default and `BulletChart.palette`'s
  // enum both come from an unresolvable-alias / literal-union manifest type that on its own
  // carries no values or default text.
  it("Sparkline.variant's default is joined from the definitions snapshot", () => {
    expect(CHARTS_A2UI_CATALOG_SCHEMA.Sparkline!.props.variant!.default).toBe("bar");
  });

  it("BulletChart.palette's enum values are joined from the definitions snapshot", () => {
    expect(CHARTS_A2UI_CATALOG_SCHEMA.BulletChart!.props.palette!.enum).toEqual([
      "categorical",
      "sequential",
      "diverging",
      "mono",
      "accent",
    ]);
  });

  it("BulletChart.status's enum and default are joined from the definitions snapshot", () => {
    const status = CHARTS_A2UI_CATALOG_SCHEMA.BulletChart!.props.status!;
    expect(status.enum).toEqual(["loading", "ready"]);
    expect(status.default).toBe("ready");
  });
});
