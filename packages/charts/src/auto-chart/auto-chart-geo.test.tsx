/**
 * auto-chart-geo.test.tsx — region sets by name, the report of rows without a region, and
 * the documented keys of the bundled maps (#682).
 */
import { cleanup, render, waitFor } from "@testing-library/react";
import { geoArea } from "d3-geo";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const MEASURED_BOX = { width: 900, height: 420 };
vi.mock("../charts/chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => React.ReactNode;
  }) => <div>{children(MEASURED_BOX)}</div>,
}));
vi.mock("../charts/layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

beforeAll(() => {
  class StubObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const globals = globalThis as unknown as Record<string, unknown>;
  globals.ResizeObserver ??= StubObserver;
  globals.IntersectionObserver ??= StubObserver;
  if (!("getTotalLength" in Element.prototype)) {
    // @ts-expect-error jsdom stub: getTotalLength is not in the TS lib for Element
    Element.prototype.getTotalLength = () => 0;
  }
});

import { resetWarnOnce } from "@elabs-ai/components-ui/definition";
import type { FeatureCollection, Geometry } from "geojson";
import {
  ChartConfigProvider,
  ChoroplethChart,
  ChoroplethFeatureComponent,
  ChoroplethTooltip,
} from "../charts";
import { usStatesData } from "../charts/choropleth/us-states-fixture";
import { worldFeatureCollection } from "../charts/choropleth/world-fixture";
import { AutoChart } from "./auto-chart";
import type { ChartSpec } from "./chart-spec";
import { validateChartSpec } from "./validate-chart-spec";

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetWarnOnce();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A clockwise square, d3-geo's order. */
const district = (iso: string, lon: number) => ({
  type: "Feature" as const,
  properties: { iso, name: `District ${iso}` },
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [lon - 5, -5],
        [lon - 5, 5],
        [lon + 5, 5],
        [lon + 5, -5],
        [lon - 5, -5],
      ],
    ],
  },
});
const districts: FeatureCollection<Geometry> = {
  type: "FeatureCollection",
  features: [district("901", -20), district("902", 20)],
};

const spec = (extra: Record<string, unknown> = {}): ChartSpec =>
  ({
    type: "choropleth",
    geo: "at-districts",
    data: [
      { code: 901, people: 120 },
      { code: 902, people: 40 },
    ],
    x: "code",
    series: ["people"],
    scale: { type: "stepped", steps: 2 },
    ...extra,
  }) as ChartSpec;
const regions = (container: HTMLElement) => [
  ...container.querySelectorAll(".choropleth-features path"),
];
const drawn = (container: HTMLElement) =>
  regions(container).map((path) => [path.getAttribute("d"), path.getAttribute("fill")]);
const sets = { "at-districts": { load: () => Promise.resolve(districts), key: "iso" } };

describe("region sets registered on ChartConfigProvider (#682)", () => {
  it("draws a registered set, matched on its own key", async () => {
    const { container } = render(
      <ChartConfigProvider value={{ geo: sets }}>
        <AutoChart spec={spec()} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
    const fills = regions(container).map((path) => path.getAttribute("fill"));
    expect(new Set(fills).size).toBe(2);
    for (const fill of fills) expect(fill).toMatch(/^var\(--chart-/);
  });

  it("draws the same map as the hand-composed ChoroplethChart", async () => {
    const auto = render(
      <ChartConfigProvider value={{ geo: sets }}>
        <AutoChart spec={spec()} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(auto.container)).toHaveLength(2));
    const people = [120, 40];
    const hand = render(
      <ChoroplethChart
        data={{
          ...districts,
          features: districts.features.map((feature, i) => ({
            ...feature,
            properties: { ...feature.properties, people: people[i] },
          })),
        }}
        fitToData
        scale={{ key: "people", type: "stepped", steps: 2 }}
      >
        <ChoroplethFeatureComponent />
        <ChoroplethTooltip />
      </ChoroplethChart>,
    );
    expect(drawn(auto.container)).toEqual(drawn(hand.container));
  });

  it("frames a set of small districts so it fills the plot", async () => {
    const small = {
      ...districts,
      features: districts.features.map((feature, i) => ({
        ...feature,
        geometry: {
          ...feature.geometry,
          coordinates: [
            [
              [16 + i * 0.1, 48],
              [16 + i * 0.1, 48.1],
              [16.1 + i * 0.1, 48.1],
              [16.1 + i * 0.1, 48],
              [16 + i * 0.1, 48],
            ],
          ],
        },
      })),
    };
    const { container } = render(
      <ChartConfigProvider
        value={{ geo: { "at-districts": { load: () => Promise.resolve(small), key: "iso" } } }}
      >
        <AutoChart spec={spec()} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
    const ys = regions(container).flatMap((path) =>
      [...(path.getAttribute("d") ?? "").matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) =>
        Number(m[2]),
      ),
    );
    // Two districts of 0.1° are under a pixel high at the bundled maps' scale.
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(200);
  });

  it("reads a JSON module's default export", async () => {
    const { container } = render(
      <ChartConfigProvider
        value={{
          geo: { mine: { load: () => Promise.resolve({ default: districts }), key: "iso" } },
        }}
      >
        <AutoChart spec={spec({ geo: "mine" })} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
  });

  it("keeps an outer provider's sets, and lets a set replace a bundled name", async () => {
    const { container } = render(
      <ChartConfigProvider value={{ geo: { "us-states": sets["at-districts"] } }}>
        <ChartConfigProvider value={{ geo: { other: sets["at-districts"] } }}>
          <AutoChart spec={spec({ geo: "us-states" })} />
        </ChartConfigProvider>
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
  });

  it("does not load again when the host builds its config inline", async () => {
    const load = vi.fn(() => Promise.resolve(districts));
    const ui = () => (
      <ChartConfigProvider value={{ geo: { "at-districts": { load, key: "iso" } } }}>
        <AutoChart spec={spec()} />
      </ChartConfigProvider>
    );
    const { container, rerender } = render(ui());
    await waitFor(() => expect(regions(container)).toHaveLength(2));
    rerender(ui());
    expect(regions(container)).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("falls back for an unknown name and lists the known ones", () => {
    const { container } = render(
      <ChartConfigProvider value={{ geo: sets }}>
        <AutoChart spec={spec({ geo: "atlantis" })} />
      </ChartConfigProvider>,
    );
    expect(container.querySelector('[data-kind="unsupported"]')).not.toBeNull();
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "world, us-states-schematic, us-states, at-districts",
    );
  });

  it.each([
    ["rejects", () => Promise.reject(new Error("offline"))],
    [
      "throws",
      () => {
        throw new Error("offline");
      },
    ],
    ["resolves to something else", () => Promise.resolve({ hello: "world" })],
  ])("falls back when the loader %s", async (_name, load) => {
    const { container } = render(
      <ChartConfigProvider value={{ geo: { broken: { load } } }}>
        <AutoChart spec={spec({ geo: "broken" })} />
      </ChartConfigProvider>,
    );
    await waitFor(() =>
      expect(container.querySelector('[data-kind="unsupported"]')).not.toBeNull(),
    );
    expect(String(warn.mock.calls[0]?.[0])).toContain('"broken"');
  });
});

describe("rows without a region (#682)", () => {
  const data = [{ code: "901", people: 120 }, { code: "9O2", people: 40 }, { people: 7 }];

  it("reports them once, warns, and clears the report when the data is fixed", () => {
    const onUnmatchedRows = vi.fn();
    const ui = (rows: Record<string, unknown>[]) => (
      <AutoChart
        onUnmatchedRows={onUnmatchedRows}
        spec={spec({
          geo: districts,
          match: { row: "code", feature: "iso" },
          data: rows.map((r) => ({ ...r })),
        })}
      />
    );
    const { rerender } = render(ui(data));
    rerender(ui(data));
    expect(onUnmatchedRows).toHaveBeenCalledTimes(1);
    expect(onUnmatchedRows).toHaveBeenLastCalledWith({
      rows: [data[1], data[2]],
      values: ["9O2", undefined],
      row: "code",
      feature: "iso",
    });
    const messages = warn.mock.calls.map(([m]) => String(m));
    expect(messages.filter((m) => m.includes("2 of 3 rows match no region"))).toHaveLength(1);

    rerender(ui([{ code: "901", people: 120 }]));
    expect(onUnmatchedRows).toHaveBeenCalledTimes(2);
    expect(onUnmatchedRows.mock.lastCall?.[0].rows).toEqual([]);
  });

  it("stays silent when every row matches", () => {
    const onUnmatchedRows = vi.fn();
    render(
      <AutoChart
        onUnmatchedRows={onUnmatchedRows}
        spec={spec({ geo: districts, match: { row: "code", feature: "iso" } })}
      />,
    );
    expect(onUnmatchedRows).not.toHaveBeenCalled();
  });

  it("never shows the bundled map's sample numbers for a state without a row", async () => {
    const { container } = render(
      <AutoChart
        spec={spec({
          geo: "us-states",
          data: [
            { code: "CA", value: 1 },
            { code: "TX", value: 2 },
          ],
          series: ["value"],
        })}
      />,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(50));
    const coloured = regions(container).filter((p) =>
      /--chart-/.test(p.getAttribute("fill") ?? ""),
    );
    expect(coloured).toHaveLength(2);
  });
});

describe("a region without a row (#682)", () => {
  // The boundary file knows a population of its own; the chart's rows only know region 901.
  const withOwnNumbers = {
    ...districts,
    features: districts.features.map((feature) => ({
      ...feature,
      properties: { ...feature.properties, people: 999 },
    })),
  };
  const oneRow = { data: [{ code: 901, people: 120 }] };
  const names = (container: HTMLElement) =>
    [...container.querySelectorAll('[role="option"]')].map((el) => el.getAttribute("aria-label"));

  it("a registered set never shows the file's own number as data", async () => {
    const { container } = render(
      <ChartConfigProvider
        value={{ geo: { "at-districts": { load: async () => withOwnNumbers, key: "iso" } } }}
      >
        <AutoChart spec={spec(oneRow)} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
    expect(names(container)).toEqual(["District 901, people: 120", "District 902"]);
    expect(regions(container)[1]?.getAttribute("fill")).not.toMatch(/--chart-/);
  });

  it("nor for a region whose row has no value", async () => {
    const { container } = render(
      <ChartConfigProvider
        value={{ geo: { "at-districts": { load: async () => withOwnNumbers, key: "iso" } } }}
      >
        <AutoChart spec={spec({ data: [...oneRow.data, { code: 902 }] })} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(2));
    expect(names(container)[1]).toBe("District 902");
  });

  it("an inline map is drawn as given, and the validator asks about it", () => {
    const inline = spec({
      ...oneRow,
      geo: withOwnNumbers,
      match: { row: "code", feature: "iso" },
    });
    const { container } = render(<AutoChart spec={inline} />);
    expect(names(container)[1]).toBe("District 902, people: 999");

    const { ok, issues } = validateChartSpec(inline);
    expect(ok).toBe(true);
    expect(issues).toEqual([
      expect.objectContaining({
        path: "geo",
        code: "region-own-values",
        severity: "warning",
        message: expect.stringMatching(/^1 region has no data row.*"people"/),
      }),
    ]);
  });

  it("no such warning without a match, or when the file has no such number", () => {
    const codes = (extra: Record<string, unknown>) =>
      validateChartSpec(spec({ ...oneRow, ...extra })).issues.map((i) => i.code);
    expect(codes({ geo: withOwnNumbers })).not.toContain("region-own-values");
    expect(codes({ geo: districts, match: { row: "code", feature: "iso" } })).not.toContain(
      "region-own-values",
    );
  });
});

describe("two rows for one region (#682)", () => {
  const data = [
    { code: 901, people: 1 },
    { code: 902, people: 2 },
    { code: 901, people: 3 },
  ];
  const inline = { geo: districts, match: { row: "code", feature: "iso" } };

  it("reports the rows that are not drawn, once, and warns", () => {
    const onDuplicateRows = vi.fn();
    const ui = () => (
      <AutoChart
        onDuplicateRows={onDuplicateRows}
        spec={spec({ ...inline, data: data.map((r) => ({ ...r })) })}
      />
    );
    const { rerender } = render(ui());
    rerender(ui());
    expect(onDuplicateRows).toHaveBeenCalledTimes(1);
    expect(onDuplicateRows).toHaveBeenCalledWith({
      rows: [data[0]],
      values: [901],
      row: "code",
      feature: "iso",
    });
    const messages = warn.mock.calls.map(([m]) => String(m));
    expect(messages.filter((m) => m.includes("1 of 3 rows are left out"))).toHaveLength(1);
  });

  it("is a validator warning for an inline map", () => {
    expect(validateChartSpec(spec({ ...inline, data })).issues).toEqual([
      expect.objectContaining({ code: "duplicate-rows", severity: "warning" }),
    ]);
  });
});

describe("the schematic US map (#682)", () => {
  const data = [
    { code: "CA", people: 1 },
    { code: "TX", people: 2 },
  ];

  it("us-states draws the same as us-states-schematic", async () => {
    const shapes = [];
    for (const geo of ["us-states-schematic", "us-states"]) {
      const { container, unmount } = render(<AutoChart spec={spec({ geo, data })} />);
      await waitFor(() => expect(regions(container)).toHaveLength(50));
      shapes.push(drawn(container));
      unmount();
    }
    expect(shapes[0]).toEqual(shapes[1]);
    expect(validateChartSpec(spec({ geo: "us-states-schematic", data })).issues).toEqual([]);
  });

  it("stays the drawing when an app registers real boundaries as us-states", async () => {
    const { container } = render(
      <ChartConfigProvider value={{ geo: { "us-states": sets["at-districts"] } }}>
        <AutoChart spec={spec({ geo: "us-states-schematic", data })} />
      </ChartConfigProvider>,
    );
    await waitFor(() => expect(regions(container)).toHaveLength(50));
  });
});

describe("validateChartSpec: region sets (#682)", () => {
  it("knows a name only when told the app's sets", () => {
    expect(validateChartSpec(spec(), { geoNames: ["at-districts"] })).toMatchObject({
      ok: true,
      issues: [],
    });
    const unknown = validateChartSpec(spec({ geo: "atlantis" }), { geoNames: ["at-districts"] });
    expect(unknown.ok).toBe(false);
    expect(unknown.issues[0]).toMatchObject({ path: "geo", code: "unknown-geo" });
    expect(unknown.issues[0]?.message).toContain(
      "world, us-states-schematic, us-states, at-districts",
    );
    // Without the list it cannot tell, so it warns instead of refusing.
    expect(validateChartSpec(spec())).toMatchObject({
      ok: true,
      issues: [{ path: "geo", severity: "warning" }],
    });
  });

  it("never takes an Object.prototype name for a map", () => {
    expect(validateChartSpec(spec({ geo: "toString" }), { geoNames: [] }).ok).toBe(false);
  });

  it("warns about rows an inline map has no region for", () => {
    const result = validateChartSpec(
      spec({
        geo: districts,
        match: { row: "code", feature: "iso" },
        data: [{ code: "x", people: 1 }],
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.issues[0]).toMatchObject({ code: "unmatched-rows", severity: "warning" });
  });
});

// The facts `apps/docs/stories/Map-Region-Sets.mdx` and `ChartSpec.geo` state.
describe("the documented keys of the bundled maps", () => {
  it("world: 177 countries, three-digit numeric ids, a few without a code", () => {
    const { features } = worldFeatureCollection();
    expect(features).toHaveLength(177);
    const byName = new Map(features.map((f) => [f.properties?.name, f.properties?.id]));
    expect(byName.get("Austria")).toBe("040");
    expect(byName.get("Germany")).toBe("276");
    const withoutCode = features.filter((f) => !/^\d{3}$/.test(String(f.properties?.id)));
    expect(withoutCode.map((f) => f.properties?.id).sort()).toEqual([
      "Kosovo",
      "N. Cyprus",
      "Somaliland",
    ]);
    for (const f of features)
      expect(Object.keys(f.properties ?? {}).sort()).toEqual(["id", "name"]);
  });

  it("us-states: 50 postal codes, no District of Columbia, and only squares", () => {
    expect(usStatesData.features).toHaveLength(50);
    for (const f of usStatesData.features) {
      expect(String(f.properties?.id)).toMatch(/^[A-Z]{2}$/);
      // Schematic: four corners plus the closing point, never a border.
      expect((f.geometry as { coordinates: unknown[][] }).coordinates[0]).toHaveLength(5);
    }
    expect(usStatesData.features.map((f) => f.properties?.id)).not.toContain("DC");
  });

  it("ring direction: a counter-clockwise ring covers more than half the globe", () => {
    const [clockwise] = districts.features;
    const reversed = structuredClone(clockwise)!;
    (reversed.geometry as { coordinates: unknown[][] }).coordinates[0]!.reverse();
    expect(geoArea(clockwise!)).toBeLessThan(2 * Math.PI);
    expect(geoArea(reversed)).toBeGreaterThan(2 * Math.PI);
  });
});
