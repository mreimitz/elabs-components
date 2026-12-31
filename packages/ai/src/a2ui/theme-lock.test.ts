import { CHARTS_A2UI_CATALOG_SCHEMA } from "@elabs-ai/components-charts";
import { describe, expect, it } from "vitest";

import { A2UI_CATALOG_SCHEMA, type A2uiCatalogSchema, validateA2uiSurface } from "./core";

/**
 * Theme lock (#637): the routes by which a stored tree could put an author's own colour on
 * the page. The general catalog keeps the once-legal paint props until 7.0.0, each with a
 * `deprecated-prop` warning (`docs/DEPRECATION.md`).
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
