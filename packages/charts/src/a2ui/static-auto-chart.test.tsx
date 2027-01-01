// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { STILL_SPECS } from "../auto-chart/still-charts.fixtures";
import { CHARTS_A2UI_BINDINGS, CHARTS_A2UI_STATIC_BINDINGS } from "./charts-catalog";

const Chart = CHARTS_A2UI_STATIC_BINDINGS.AutoChart!;
const html = (type: keyof typeof STILL_SPECS) =>
  renderToStaticMarkup(<Chart spec={STILL_SPECS[type]} id="site-c" data-a2ui-type="AutoChart" />);

describe("charts of a page written once (#644)", () => {
  it.each(Object.keys(STILL_SPECS) as (keyof typeof STILL_SPECS)[])(
    "%s is there without a browser, at four widths",
    (type) => {
      const out = html(type);
      expect(out.split('<div class="overflow-x-auto').length - 1).toBe(4);
      for (const drawing of out.split('<div class="overflow-x-auto').slice(1))
        expect(drawing).toMatch(/<(svg|table)[\s>]/);
      expect(out).not.toContain("<canvas");
      expect(html(type)).toBe(out);
    },
  );

  it("keeps the id and the data attributes on one root", () => {
    expect(html("bar")).toMatch(/^<div id="site-c" data-a2ui-type="AutoChart"/);
    expect(html("bar").match(/site-c"/g)).toHaveLength(1);
  });

  it("has the height the page asks for (#660)", () => {
    const out = renderToStaticMarkup(<Chart spec={STILL_SPECS.bar} plotHeight={180} />);
    expect(out.match(/<svg[^>]* height="180"/g)).toHaveLength(4);
    expect(out).not.toMatch(/plotheight/i);
  });

  it("gives no two elements the same id", () => {
    const ids = [...html("area").matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("changes AutoChart only", () => {
    expect({ ...CHARTS_A2UI_STATIC_BINDINGS, AutoChart: null }).toEqual({
      ...CHARTS_A2UI_BINDINGS,
      AutoChart: null,
    });
  });
});
