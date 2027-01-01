// @vitest-environment node
/**
 * Still mode in a server render (#647), in Node with no DOM at all: inside
 * `StaticChartPreviewProvider` the first render is the finished chart. The client half
 * (nothing changes after mount) is `still-charts-client.test.tsx`.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { StaticChartPreviewProvider } from "../charts";
import { STILL_ELEMENTS, STILL_SPECS } from "./still-charts.fixtures";
import { AutoChart } from "./auto-chart";
import { preloadStructuredCharts } from "./structured-chart-loader";
import { CHART_TYPES } from "./infer-chart-type";

const CASES: Record<string, () => ReactElement> = {
  ...Object.fromEntries(
    Object.entries(STILL_SPECS).map(([type, spec]) => [type, () => <AutoChart spec={spec} />]),
  ),
  ...STILL_ELEMENTS,
};

const still = (element: ReactElement, width?: number) =>
  renderToStaticMarkup(
    <StaticChartPreviewProvider width={width}>{element}</StaticChartPreviewProvider>,
  );

const countMarks = (html: string) =>
  (html.replace(/<defs>[\s\S]*?<\/defs>/g, "").match(/<(path|rect|circle|line|polygon)\b/g) ?? [])
    .length;

/** What an entrance leaves in the markup before it has played. */
const UNFINISHED =
  /animate-in|animate-pulse|class="[^"]*\bopacity-0\b|[^-]opacity(:|=")0[;"]|scale[XY]?\(0\)|<rect[^>]* width="0"|NaN/;

describe("still charts in react-dom/server", () => {
  beforeAll(preloadStructuredCharts);

  it("has a fixture for every chart type", () => {
    expect(Object.keys(STILL_SPECS).sort()).toEqual([...CHART_TYPES].sort());
  });

  it.each(Object.keys(CASES))("%s draws its final state", (name) => {
    const element = CASES[name] as () => ReactElement;
    const html = still(element(), 640);
    expect(countMarks(html)).toBeGreaterThan(0);
    expect(html).not.toMatch(UNFINISHED);
  });

  it("draws the HTML axis labels, which are portals in a browser", () => {
    expect(still(<AutoChart spec={STILL_SPECS.bar} />, 640)).toMatch(/>North</);
  });

  it("no chart part slides to its place with a CSS transition", () => {
    const sliding = Object.entries(CASES).flatMap(([name, element]) =>
      (still(element()).match(/transition:\s*(transform|left|top|width)[^;"]*/g) ?? []).map(
        (transition) => `${name}: ${transition}`,
      ),
    );
    expect([...new Set(sliding)]).toEqual([]);
  });

  it("draws at the given width, and at 640 px without one", () => {
    const bar = <AutoChart spec={STILL_SPECS.bar} />;
    expect(still(bar, 420)).toMatch(/<svg[^>]* width="420"/);
    expect(still(bar)).toMatch(/<svg[^>]* width="640"/);
  });

  it("keeps the loading box for a spec drawn by code the hydrating browser may not have yet", () => {
    const sankey = (CASES["sankey spec"] as () => ReactElement)();
    expect(still(sankey)).toContain('data-slot="structured-chart-loading"');
  });

  it("leaves a chart outside the provider unmeasured, as before", () => {
    expect(countMarks(renderToStaticMarkup(<AutoChart spec={STILL_SPECS.bar} />))).toBe(0);
  });
});
