import { cleanup, render } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../chart-parent-size", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- vi.mock factory is hoisted; lazy require avoids TDZ
  const React = require("react");
  return {
    ChartParentSize: ({
      children,
    }: {
      children: (size: { width: number; height: number }) => React.ReactNode;
    }) => React.createElement("div", null, children({ width: 900, height: 400 })),
  };
});
// ScatterChart measures with `useLayoutMeasure` (ResizeObserver, absent in jsdom).
// The real hook hands back one size object until the size changes; so does this.
const MEASURED_BOX = { width: 900, height: 400 };
vi.mock("../layout-size", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLayoutMeasure: () => [() => undefined, MEASURED_BOX],
}));

import { Bar } from "../bar";
import { BarChart } from "../bar-chart";
import type { ChartBreakpoint } from "../chart-breakpoint";
import { ChartConfigProvider } from "../chart-config-context";
import { DumbbellChart } from "../dumbbell-chart";
import { Line } from "../line";
import { Scatter, ScatterChart } from "../scatter-chart";
import { WaterfallChart } from "../waterfall-chart";
import { LineChart } from "../line-chart";
import { AnnotationKey } from "./annotation-key";
import {
  AnnotationLayoutProvider,
  usePublishAnnotationObstacles,
} from "./annotation-layout-context";
import {
  type ChartAnnotation,
  circledNumber,
  describeAnnotations,
  planAnnotations,
  withAnnotationDescription,
} from "./annotation-types";
import { BIKES_ANNOTATIONS, BIKES_DATA, BIKES_SERIES } from "./bikes-fixture";
import { ChartAnnotations } from "./chart-annotations";
import { annotationValueToDate, bandAxis, valueAxis } from "./resolve-annotation-position";

afterEach(cleanup);

// jsdom has no SVG geometry; `Line` measures its path for the draw-in.
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, "getTotalLength", {
    configurable: true,
    value: () => 100,
  });
});

function Bikes({
  breakpoint,
  annotations = BIKES_ANNOTATIONS,
}: {
  breakpoint: ChartBreakpoint;
  annotations?: ChartAnnotation[];
}): ReactNode {
  return (
    <ChartConfigProvider value={{ breakpoint }}>
      <LineChart
        accessibleDescription={withAnnotationDescription("Cycle traffic.", annotations)}
        accessibleLabel="Bikes"
        data={BIKES_DATA}
        xDataKey="date"
      >
        {BIKES_SERIES.map((s) => (
          <Line dataKey={s.key} key={s.key} stroke={s.color} />
        ))}
        <ChartAnnotations annotations={annotations} />
      </LineChart>
      <AnnotationKey annotations={annotations} />
    </ChartConfigProvider>
  );
}

const slot = (root: ParentNode, name: string) => root.querySelectorAll(`[data-slot="${name}"]`);

describe("planAnnotations", () => {
  it("paints every note at wide and keys them, numbered in array order, at narrow", () => {
    expect(new Set(planAnnotations(BIKES_ANNOTATIONS, "wide").map((e) => e.display))).toEqual(
      new Set(["painted"]),
    );
    const narrow = planAnnotations(BIKES_ANNOTATIONS, "narrow");
    expect(narrow.filter((e) => e.display === "keyed").map((e) => e.number)).toEqual([1, 2, 3, 4]);
  });

  it("hides a note whose showAt resolves false, and never keys it", () => {
    const note: ChartAnnotation = {
      kind: "text",
      x: 1,
      y: 1,
      text: "Only on desktop",
      showAt: { base: true, narrow: false },
    };
    expect(planAnnotations([note], "narrow")[0]?.display).toBe("hidden");
    expect(planAnnotations([note], "wide")[0]?.display).toBe("painted");
  });

  it("circles 1–20 and parenthesises beyond", () => {
    expect(circledNumber(1)).toBe("①");
    expect(circledNumber(4)).toBe("④");
    expect(circledNumber(21)).toBe("(21)");
  });
});

describe("describeAnnotations", () => {
  it("restates every annotation once, in array order", () => {
    expect(describeAnnotations(BIKES_ANNOTATIONS)).toBe(
      "Covid-19. ±0. Paris opens 50 km of pop-up cycle lanes and keeps them. " +
        "Berlin’s lockdown empties the commute. London’s low-traffic streets hold the gain. " +
        "New York slips back below 2019.",
    );
    expect(withAnnotationDescription("Cycle traffic", BIKES_ANNOTATIONS.slice(0, 1))).toBe(
      "Cycle traffic. Covid-19.",
    );
    expect(withAnnotationDescription("Only this.", [])).toBe("Only this.");
  });

  it("strips the inline bold markers", () => {
    expect(describeAnnotations([{ kind: "text", x: 1, y: 1, text: "A **big** jump" }])).toBe(
      "A big jump.",
    );
  });
});

describe("annotation axes", () => {
  it("reads ISO date strings in local time", () => {
    expect(annotationValueToDate("2020-03-01")?.getTime()).toBe(new Date(2020, 2, 1).getTime());
    expect(annotationValueToDate("not a date")).toBeUndefined();
  });

  it("places a category at its band centre and spans bands edge to edge", () => {
    const starts: Record<string, number> = { a: 0, b: 50, c: 100 };
    const scale = Object.assign((v: string) => starts[v], { bandwidth: () => 40 });
    const axis = bandAxis(scale);
    expect(axis.point("b")).toBe(70);
    expect(axis.span("c", "a")).toEqual([0, 140]);
    expect(axis.point("missing")).toBeUndefined();
  });

  it("maps numbers (and numeric strings) through a value scale", () => {
    const axis = valueAxis(((v: number) => v * 2) as never);
    expect(axis.point(3)).toBe(6);
    expect(axis.point("4")).toBe(8);
    expect(axis.point("x")).toBeUndefined();
  });
});

describe("ChartAnnotations in a LineChart", () => {
  it("paints four notes, the range under the series and the line over them at wide", () => {
    const { container } = render(<Bikes breakpoint="wide" />);
    expect(slot(container, "chart-annotations-text")).toHaveLength(4);
    expect(slot(container, "chart-annotations-marker")).toHaveLength(0);
    expect(slot(container, "annotation-key-item")).toHaveLength(0);

    const back = container.querySelector('[data-slot="chart-annotations"][data-layer="back"]');
    const front = container.querySelector('[data-slot="chart-annotations"][data-layer="front"]');
    expect(back && slot(back, "chart-annotations-range")).toHaveLength(1);
    expect(front && slot(front, "chart-annotations-line")).toHaveLength(1);
    const series = container.querySelector("path");
    expect(back && series && back.compareDocumentPosition(series)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(front && series && front.compareDocumentPosition(series)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
  });

  it("fills a range with the pale band ink and strokes the line in furniture ink, undimmed", () => {
    const { container } = render(<Bikes breakpoint="wide" />);
    const range = container.querySelector('[data-slot="chart-annotations-range"] rect');
    expect(range?.getAttribute("fill")).toBe("var(--chart-ring-background)");
    expect(range?.getAttribute("opacity")).toBeNull();
    expect(range?.getAttribute("fill-opacity")).toBeNull();
    const line = container.querySelector('[data-slot="chart-annotations-line"] line');
    expect(line?.getAttribute("stroke")).toBe("var(--chart-grid)");
    expect(line?.getAttribute("stroke-opacity")).toBeNull();
    expect(line?.getAttribute("stroke-width")).toBe("2");
  });

  it("inks a series note's text with the legible mix and its connector with the pure stroke", () => {
    const { container } = render(<Bikes breakpoint="wide" />);
    const paris = container.querySelector('[data-slot="chart-annotations-text"]');
    const note = paris?.querySelector('[data-slot="marginalia-note"]');
    expect(note?.getAttribute("fill")).toBe(
      "color-mix(in oklab, var(--chart-1) 41%, var(--chart-label))",
    );
    expect(paris?.querySelector('[data-slot="leader-arrow"]')?.getAttribute("fill")).toBe(
      "var(--chart-1)",
    );
  });

  it("keeps the marker ring pure and mixes only the marker number at narrow", () => {
    const { container } = render(<Bikes breakpoint="narrow" />);
    const marker = container.querySelector('[data-slot="chart-annotations-marker"]');
    const texts = marker?.querySelectorAll("text");
    expect(texts?.[texts.length - 1]?.getAttribute("fill")).toBe(
      "color-mix(in oklab, var(--chart-1) 41%, var(--chart-label))",
    );
    expect(marker?.innerHTML).toContain('stroke="var(--chart-1)"');
  });

  it("swaps the notes for numbered markers and a four-row key at narrow", () => {
    const { container } = render(<Bikes breakpoint="narrow" />);
    expect(slot(container, "chart-annotations-text")).toHaveLength(0);
    const markers = [...slot(container, "chart-annotations-marker")];
    expect(markers.map((m) => m.textContent)).toEqual(["1", "2", "3", "4"]);
    const rows = slot(container, "annotation-key-item");
    expect(rows).toHaveLength(4);
    expect(rows[0]?.textContent).toBe("①Paris opens 50 km of pop-up cycle lanes and keeps them");
  });

  it.each(["wide", "narrow"] as const)("keeps every note in the description at %s", (tier) => {
    const { getByRole } = render(<Bikes breakpoint={tier} />);
    const figure = getByRole("figure", { name: "Bikes" });
    const description = document.getElementById(figure.getAttribute("aria-describedby") ?? "");
    for (const text of ["Covid-19.", "Paris opens", "Berlin’s lockdown", "London’s", "New York"]) {
      expect(description?.textContent).toContain(text);
    }
  });

  it("hides a showAt-false note and its marker at narrow, keeping its description", () => {
    const annotations: ChartAnnotation[] = [
      {
        kind: "text",
        x: new Date(2021, 0, 1),
        y: 10,
        text: "Desktop-only note",
        showAt: { base: true, narrow: false },
      },
    ];
    const { container, getByRole } = render(
      <Bikes annotations={annotations} breakpoint="narrow" />,
    );
    expect(slot(container, "chart-annotations-marker")).toHaveLength(0);
    expect(slot(container, "annotation-key-item")).toHaveLength(0);
    const figure = getByRole("figure", { name: "Bikes" });
    const description = document.getElementById(figure.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain("Desktop-only note.");
  });
});

describe("the annotations prop on LineChart", () => {
  const PropBikes = ({ breakpoint }: { breakpoint: ChartBreakpoint }) => (
    <ChartConfigProvider value={{ breakpoint }}>
      <LineChart
        accessibleDescription="Cycle traffic."
        accessibleLabel="Bikes"
        annotations={BIKES_ANNOTATIONS}
        data={BIKES_DATA}
        xDataKey="date"
      >
        {BIKES_SERIES.map((s) => (
          <Line dataKey={s.key} key={s.key} stroke={s.color} />
        ))}
      </LineChart>
    </ChartConfigProvider>
  );

  it("paints the notes at wide and stacks no key rows", () => {
    const { container } = render(<PropBikes breakpoint="wide" />);
    expect(slot(container, "chart-annotations-text")).toHaveLength(4);
    expect(slot(container, "annotation-key-item")).toHaveLength(0);
  });

  it("keys the notes under the plot at narrow and merges them into the description", () => {
    const { container, getByRole } = render(<PropBikes breakpoint="narrow" />);
    const host = container.querySelector('[data-slot="chart-annotations-host"]');
    expect(host?.lastElementChild?.getAttribute("data-slot")).toBe("annotation-key");
    expect(slot(container, "annotation-key-item")).toHaveLength(4);
    const figure = getByRole("figure", { name: "Bikes" });
    const description = document.getElementById(figure.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain("Cycle traffic.");
    expect(description?.textContent).toContain("Covid-19.");
  });

  it("renders the bare chart, with no host wrapper, when there are no annotations", () => {
    const { container } = render(
      <LineChart accessibleLabel="Bikes" data={BIKES_DATA} xDataKey="date">
        <Line dataKey="paris" />
      </LineChart>,
    );
    expect(slot(container, "chart-annotations-host")).toHaveLength(0);
    expect(slot(container, "annotation-key")).toHaveLength(0);
  });
});

// jsdom has no layout: these pin the wrapper's style contract only. The measured
// proof is the `ParentSizedHeight` story.
describe("the annotations wrapper around a chart sized by its parent", () => {
  const Chart = (props: Partial<ComponentProps<typeof LineChart>>) => (
    <LineChart
      accessibleLabel="Bikes"
      annotations={BIKES_ANNOTATIONS}
      data={BIKES_DATA}
      xDataKey="date"
      {...props}
    >
      <Line dataKey="paris" />
    </LineChart>
  );
  const host = (root: HTMLElement) =>
    root.querySelector('[data-slot="chart-annotations-host"]') as HTMLElement;

  const inner = (root: HTMLElement) => host(root).firstElementChild as HTMLElement;
  const plot = (root: HTMLElement) => inner(root).firstElementChild as HTMLElement;

  it.each([
    ["style.height", { style: { height: "100%" } }, "100%"],
    ["a calc() of a percentage", { style: { height: "calc(100% - 8px)" } }, "calc(100% - 8px)"],
    ["a fraction class", { className: "h-1/2" }, "50%"],
    ["an arbitrary percentage", { className: "h-[80%]" }, "80%"],
  ])("takes the parent's share for %s and hands the plot all of it", (_, props, height) => {
    const { container } = render(<Chart {...props} />);
    expect(host(container).style.height).toBe(height);
    expect(inner(container).className).toContain("flex-1");
    expect(plot(container).style.height).toBe("100%");
  });

  it.each(["h-full", "md:h-full", "size-full"])(
    "restates %s on the wrapper, leaving its variant to CSS",
    (className) => {
      const { container } = render(<Chart className={className} />);
      expect(host(container).className.split(" ")).toContain(className);
      expect(inner(container).className).toContain("flex-1");
    },
  );

  it.each([
    ["no height", {}],
    ["a px height", { style: { height: 320 } }],
    ["min-h-full", { className: "min-h-full" }],
    ["a fixed height class", { className: "h-64" }],
    ["a px height over h-full", { className: "h-full", style: { height: 320 } }],
  ])("leaves the wrapper content-sized for %s", (_, props) => {
    const { container } = render(<Chart {...props} />);
    expect(host(container).className).not.toContain("h-full");
    expect(host(container).style.height).toBe("");
    expect(host(container).firstElementChild?.hasAttribute("data-chart-breakpoint")).toBe(true);
  });
});

describe("ChartAnnotations in a horizontal BarChart", () => {
  it("pins a row note to its category, wherever the row sorts", () => {
    const data = [
      { team: "Alpha", score: 30 },
      { team: "Beta", score: 80 },
    ];
    const rowY = (rows: typeof data) => {
      const { container } = render(
        <BarChart data={rows} orientation="horizontal" xDataKey="team">
          <Bar dataKey="score" />
          <ChartAnnotations annotations={[{ kind: "row", category: "Beta", text: "Record" }]} />
        </BarChart>,
      );
      const note = container.querySelector('[data-slot="chart-annotations-row"]');
      expect(note?.textContent).toBe("Record");
      const y = Number(note?.getAttribute("y"));
      cleanup();
      return y;
    };
    const { container: boldContainer } = render(
      <BarChart data={data} orientation="horizontal" xDataKey="team">
        <Bar dataKey="score" />
        <ChartAnnotations
          annotations={[{ kind: "row", category: "Beta", text: "**Record** year" }]}
        />
      </BarChart>,
    );
    const boldRow = boldContainer.querySelector('[data-slot="chart-annotations-row"]');
    expect(boldRow?.textContent).toBe("Record year");
    expect(boldRow?.querySelector('tspan[font-weight="bold"]')?.textContent).toBe("Record");
    cleanup();
    const before = rowY(data);
    const after = rowY([...data].reverse());
    expect(Number.isFinite(before) && Number.isFinite(after)).toBe(true);
    expect(before).not.toBe(after);
  });
});

describe("an annotation whose anchor cannot resolve", () => {
  const teams = [
    { team: "Alpha", score: 30 },
    { team: "Beta", score: 80 },
  ];
  // `warnChartOnce` warns once per message per page load: every case below
  // uses its own label, so no case is swallowed by an earlier one.
  const annotationWarnings = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls
      .map((call) => String(call[0]))
      .filter((message) => message.startsWith("[ChartAnnotations]"));

  const horizontalBars = (annotations: ChartAnnotation[]) =>
    render(
      <BarChart data={teams} orientation="horizontal" xDataKey="team">
        <Bar dataKey="score" />
        <ChartAnnotations annotations={annotations} />
      </BarChart>,
    );

  it("warns in dev, naming the annotation and the axis, when a value line lands on the category axis", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { container } = horizontalBars([
      { kind: "row", category: "Beta", text: "Record" },
      { kind: "line", y: 50, label: "Goal on y" },
    ]);
    expect(slot(container, "chart-annotations-line")).toHaveLength(0);
    expect(annotationWarnings(warn)).toEqual([
      '[ChartAnnotations] annotations[1] (line "Goal on y") is not drawn: y 50 does not resolve ' +
        "on the y axis. The y axis is this chart's category axis; its value axis is x.",
    ]);
    warn.mockRestore();
  });

  it("draws the same line on the value axis (x) without a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { container } = horizontalBars([{ kind: "line", x: 50, label: "Goal on x" }]);
    const line = container.querySelector('[data-slot="chart-annotations-line"] line');
    expect(line).not.toBeNull();
    expect(line?.getAttribute("x1")).toBe(line?.getAttribute("x2"));
    expect(Number.isFinite(Number(line?.getAttribute("x1")))).toBe(true);
    expect(annotationWarnings(warn)).toEqual([]);
    warn.mockRestore();
  });

  it("names a row note on a missing category, and one on a chart with no category axis", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    horizontalBars([{ kind: "row", category: "Gamma", text: "Not a team" }]);
    cleanup();
    render(
      <LineChart data={BIKES_DATA} xDataKey="date">
        <Line dataKey="paris" />
        <ChartAnnotations
          annotations={[{ kind: "row", category: "Paris", text: "No rows here" }]}
        />
      </LineChart>,
    );
    expect(annotationWarnings(warn)).toEqual([
      '[ChartAnnotations] annotations[0] (row "Gamma") is not drawn: category "Gamma" is not on the y axis.',
      '[ChartAnnotations] annotations[0] (row "Paris") is not drawn: a row note needs a category ' +
        "axis (a bar, dumbbell or waterfall chart), and this chart has none.",
    ]);
    warn.mockRestore();
  });

  it("names the axis of a range, a note and a connector that miss it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { container } = horizontalBars([
      { kind: "range", x1: 20, x2: "lots", label: "Band" },
      {
        kind: "text",
        x: 40,
        y: "Beta",
        text: "Beta leads",
        connector: { to: { x: 80, y: "Omega" } },
      },
    ]);
    expect(slot(container, "chart-annotations-range")).toHaveLength(0);
    expect(slot(container, "chart-annotations-text")).toHaveLength(1);
    expect(annotationWarnings(warn)).toEqual([
      '[ChartAnnotations] annotations[0] (range "Band") is not drawn: x2 "lots" does not resolve on the x axis.',
      // A category string that misses its axis gets no wrong-axis hint.
      '[ChartAnnotations] annotations[1] (text "Beta leads") draws no connector: connector.to.y "Omega" ' +
        "does not resolve on the y axis.",
    ]);
    warn.mockRestore();
  });
});

describe("ChartAnnotations in a ScatterChart", () => {
  it("paints a range under the points and a reference line over them", () => {
    const { container } = render(
      <ScatterChart
        data={[
          { date: new Date(2024, 0, 1), sessions: 420 },
          { date: new Date(2024, 1, 1), sessions: 510 },
          { date: new Date(2024, 2, 1), sessions: 390 },
        ]}
      >
        <Scatter dataKey="sessions" />
        <ChartAnnotations
          annotations={[
            { kind: "range", y1: 400, y2: 500, label: "Target band" },
            { kind: "line", y: 450, label: "Goal" },
          ]}
        />
      </ScatterChart>,
    );
    const layers = [...slot(container, "chart-annotations")];
    expect(layers.map((l) => l.getAttribute("data-layer"))).toEqual(["back", "front"]);
    expect(slot(layers[0] as Element, "chart-annotations-range")).toHaveLength(1);
    // The label rides the `front` pass so the points never cover it.
    expect(layers[0]?.textContent).not.toContain("Target band");
    expect(layers[1]?.textContent).toContain("Target band");
    expect(slot(layers[1] as Element, "chart-annotations-line")).toHaveLength(1);
  });
});

describe("annotations on a numeric scatter x", () => {
  it("places a reference line at its x value, between the points either side of it", () => {
    const { container } = render(
      <ScatterChart
        data={[
          { weight: 10, score: 1 },
          { weight: 1000, score: 2 },
        ]}
        xDataKey="weight"
        xScale="linear"
      >
        <Scatter animate={false} dataKey="score" />
        <ChartAnnotations annotations={[{ kind: "line", x: 505 }]} />
      </ScatterChart>,
    );
    const line = container.querySelector('[data-slot="chart-annotations-line"] line');
    const x = Number(line?.getAttribute("x1"));
    const width = 900;
    // Mid-domain lands mid-plot — not at the left edge, where an epoch-ms reading would put it.
    expect(x).toBeGreaterThan(width * 0.25);
    expect(x).toBeLessThan(width * 0.75);
  });
});

describe("a tinted range", () => {
  const data = [
    { date: new Date(2024, 0, 1), sessions: 420 },
    { date: new Date(2024, 1, 1), sessions: 510 },
  ];

  it("takes a colour and an opacity, and hatches stripes in that colour", () => {
    const { container } = render(
      <ScatterChart data={data}>
        <Scatter dataKey="sessions" />
        <ChartAnnotations
          annotations={[
            { kind: "range", y1: 400, y2: 450, color: "var(--chart-2)", opacity: 0.2 },
            { kind: "range", y1: 460, y2: 500, color: "var(--chart-2)", pattern: "stripes" },
          ]}
        />
      </ScatterChart>,
    );
    const [solid, striped] = [...slot(container, "chart-annotations-range")];
    expect(solid?.querySelector("rect")?.getAttribute("fill")).toBe("var(--chart-2)");
    expect(solid?.querySelector("rect")?.getAttribute("fill-opacity")).toBe("0.2");
    const own = striped?.querySelector("pattern");
    expect(own?.querySelector("[stroke]")?.getAttribute("stroke")).toBe("var(--chart-2)");
    expect(striped?.querySelector("rect")?.getAttribute("fill")).toBe(`url(#${own?.id})`);
  });
});

describe("the annotations prop on DumbbellChart", () => {
  const data = [
    { team: "Alpha", before: 10, after: 30 },
    { team: "Beta", before: 20, after: 80 },
    { team: "Gamma", before: 5, after: 15 },
  ];
  const annotations: ChartAnnotation[] = [
    { kind: "range", x1: 40, x2: 50, label: "Target band" },
    { kind: "line", x: 25, label: "Median" },
    { kind: "row", category: "Beta", text: "Record" },
  ];
  const renderDumbbell = (sortBy: "none" | "delta") =>
    render(
      <ChartConfigProvider value={{ breakpoint: "wide" }}>
        <DumbbellChart
          accessibleDescription="Before and after."
          accessibleLabel="Teams"
          annotations={annotations}
          category="team"
          data={data}
          endKey="after"
          sortBy={sortBy}
          startKey="before"
        />
      </ChartConfigProvider>,
    );

  it("paints the range behind the rows, the line and the row note over them", () => {
    const { container } = renderDumbbell("none");
    const layers = [...slot(container, "chart-annotations")];
    expect(layers.map((l) => l.getAttribute("data-layer"))).toEqual(["back", "front"]);
    // The band itself is `back`; its label paints in `front` so a row that
    // covers the band's corner never hides it.
    expect(slot(layers[0] as Element, "chart-annotations-range")).toHaveLength(1);
    expect(layers[0]?.textContent).not.toContain("Target band");
    expect(slot(layers[1] as Element, "chart-annotations-range-label")[0]?.textContent).toBe(
      "Target band",
    );
    expect(slot(layers[1] as Element, "chart-annotations-line")).toHaveLength(1);
    expect(slot(layers[1] as Element, "chart-annotations-row")[0]?.textContent).toBe("Record");
  });

  it("keeps the row note on its category through a re-sort", () => {
    const rowY = (sortBy: "none" | "delta") => {
      const { container } = renderDumbbell(sortBy);
      const y = Number(
        container.querySelector('[data-slot="chart-annotations-row"]')?.getAttribute("y"),
      );
      cleanup();
      return y;
    };
    // Beta is the middle row in data order and the top row by |delta|.
    const unsorted = rowY("none");
    const sorted = rowY("delta");
    expect(Number.isFinite(unsorted) && Number.isFinite(sorted)).toBe(true);
    expect(sorted).toBeLessThan(unsorted);
  });

  it("keeps the row note on its row past the groupBy header bands (issue 549)", () => {
    const grouped = [
      { team: "Alpha", region: "North", before: 10, after: 30 },
      { team: "Beta", region: "South", before: 20, after: 80 },
      { team: "Gamma", region: "North", before: 5, after: 15 },
    ];
    // Drawn: North, Alpha, Gamma, South, Beta.
    grouped.forEach((row) => {
      const { container } = render(
        <ChartConfigProvider value={{ breakpoint: "wide" }}>
          <DumbbellChart
            annotations={[{ kind: "row", category: row.team, text: "Record" }]}
            category="team"
            data={grouped}
            endKey="after"
            groupBy="region"
            startKey="before"
          />
        </ChartConfigProvider>,
      );
      const noteY = Number(slot(container, "chart-annotations-row")[0]?.getAttribute("y"));
      const ends = [...slot(container, "dumbbell-chart-marker-end")];
      const drawn = ["Alpha", "Gamma", "Beta"].indexOf(row.team);
      expect(noteY).toBeCloseTo(Number(ends[drawn]?.getAttribute("cy")), 6);
      cleanup();
    });
  });

  it("restates the annotations in the description", () => {
    const { getByRole } = renderDumbbell("none");
    const figure = getByRole("figure", { name: "Teams" });
    const description = document.getElementById(figure.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toBe("Before and after. Target band. Median. Beta: Record.");
  });
});

describe("the annotations prop on WaterfallChart", () => {
  it("hands the annotations to its bar chart: row note on its step, key under the plot at narrow", () => {
    const { container } = render(
      <ChartConfigProvider value={{ breakpoint: "narrow" }}>
        <WaterfallChart
          accessibleLabel="Bridge"
          annotations={[
            { kind: "row", category: "Churn", text: "Worst quarter" },
            { kind: "text", x: "Upsell", y: 150, text: "Upsell carried the year" },
          ]}
          data={[
            { label: "Start", value: 100, kind: "total" },
            { label: "Upsell", value: 60 },
            { label: "Churn", value: -30 },
            { label: "End", value: 130, kind: "total" },
          ]}
        />
      </ChartConfigProvider>,
    );
    expect(slot(container, "chart-annotations-row")[0]?.textContent).toBe("Worst quarter");
    expect(slot(container, "chart-annotations-marker")).toHaveLength(1);
    expect(slot(container, "annotation-key-item")[0]?.textContent).toBe("①Upsell carried the year");
  });
});

describe("annotation placement through the label solver", () => {
  const last = BIKES_DATA[BIKES_DATA.length - 1] as { date: Date; paris: number };
  // A one-line note starting at Paris's last point: exactly where Paris's end label paints.
  const AT_PARIS_END: ChartAnnotation = {
    kind: "text",
    x: last.date,
    y: last.paris,
    anchor: "w",
    text: "Still climbing",
  };

  const noteXY = (root: ParentNode) => {
    const note = root.querySelector('[data-slot="marginalia-note"]');
    return [Number(note?.getAttribute("x")), Number(note?.getAttribute("y"))] as const;
  };

  it("moves a note off a series end label inside an annotated chart", () => {
    const chart = (named: boolean) => (
      <ChartConfigProvider value={{ breakpoint: "wide" }}>
        <LineChart
          accessibleLabel="Bikes"
          annotations={[AT_PARIS_END]}
          data={BIKES_DATA}
          xDataKey="date"
        >
          {BIKES_SERIES.map((s) => (
            <Line dataKey={s.key} key={s.key} name={named ? s.label : undefined} stroke={s.color} />
          ))}
        </LineChart>
      </ChartConfigProvider>
    );
    const bare = render(chart(false));
    expect(slot(bare.container, "series-end-label")).toHaveLength(0);
    const [x0, y0] = noteXY(bare.container);
    cleanup();

    const labelled = render(chart(true));
    expect(slot(labelled.container, "series-end-label")).toHaveLength(4);
    const [x1, y1] = noteXY(labelled.container);
    expect(Math.abs(x1 - x0) + Math.abs(y1 - y0)).toBeGreaterThan(10);
    expect(slot(labelled.container, "chart-annotations-text")).toHaveLength(1);
    expect(slot(labelled.container, "chart-annotations-marker")).toHaveLength(0);
  });

  function Blanket() {
    // Every plot pixel is taken: the solver can place no note at all.
    usePublishAnnotationObstacles("blanket", BLANKET);
    return null;
  }
  const BLANKET = [{ x: -1e4, y: -1e4, width: 2e4, height: 2e4 }];

  it("shows a note it cannot place as a numbered marker and a key row, even at wide", () => {
    const { container } = render(
      <ChartConfigProvider value={{ breakpoint: "wide" }}>
        <AnnotationLayoutProvider>
          <Blanket />
          <LineChart accessibleLabel="Bikes" data={BIKES_DATA} xDataKey="date">
            {BIKES_SERIES.map((s) => (
              <Line dataKey={s.key} key={s.key} stroke={s.color} />
            ))}
            <ChartAnnotations annotations={BIKES_ANNOTATIONS} />
          </LineChart>
          <AnnotationKey annotations={BIKES_ANNOTATIONS} breakpoint="wide" />
        </AnnotationLayoutProvider>
      </ChartConfigProvider>,
    );
    expect(slot(container, "chart-annotations-text")).toHaveLength(0);
    const markers = [...slot(container, "chart-annotations-marker")];
    expect(markers.map((m) => m.getAttribute("data-annotation-number"))).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    const rows = [...slot(container, "annotation-key-item")].map((li) => li.textContent);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toBe(
      `${circledNumber(1)}Paris opens 50 km of pop-up cycle lanes and keeps them`,
    );
  });

  it("keys a row note it cannot place as “category: note”", () => {
    const row: ChartAnnotation = { kind: "row", category: "Beta", text: "**Record** year" };
    const { container } = render(
      <AnnotationLayoutProvider>
        <Blanket />
        <BarChart
          data={[
            { team: "Alpha", score: 30 },
            { team: "Beta", score: 80 },
          ]}
          orientation="horizontal"
          xDataKey="team"
        >
          <Bar dataKey="score" />
          <ChartAnnotations annotations={[row]} />
        </BarChart>
        <AnnotationKey annotations={[row]} breakpoint="wide" />
      </AnnotationLayoutProvider>,
    );
    expect(slot(container, "chart-annotations-row")).toHaveLength(0);
    expect(slot(container, "chart-annotations-marker")).toHaveLength(1);
    expect(slot(container, "annotation-key-item")[0]?.textContent).toBe(
      `${circledNumber(1)}Beta: Record year`,
    );
  });

  it("paints every crowded note somewhere: keyed inside a scope, in place without one", () => {
    // Eight notes on one anchor: the solver can place only a few of them.
    const crowd: ChartAnnotation[] = Array.from({ length: 8 }, () => ({ ...AT_PARIS_END }));
    const chart = (
      <LineChart accessibleLabel="Bikes" data={BIKES_DATA} xDataKey="date">
        {BIKES_SERIES.map((s) => (
          <Line dataKey={s.key} key={s.key} stroke={s.color} />
        ))}
        <ChartAnnotations annotations={crowd} />
      </LineChart>
    );
    const bare = render(
      <ChartConfigProvider value={{ breakpoint: "wide" }}>{chart}</ChartConfigProvider>,
    );
    expect(slot(bare.container, "chart-annotations-text")).toHaveLength(8);
    expect(slot(bare.container, "chart-annotations-marker")).toHaveLength(0);
    cleanup();

    const scoped = render(
      <ChartConfigProvider value={{ breakpoint: "wide" }}>
        <AnnotationLayoutProvider>
          {chart}
          <AnnotationKey annotations={crowd} breakpoint="wide" />
        </AnnotationLayoutProvider>
      </ChartConfigProvider>,
    );
    const painted = slot(scoped.container, "chart-annotations-text").length;
    const markers = slot(scoped.container, "chart-annotations-marker").length;
    expect(markers).toBeGreaterThan(0);
    expect(painted + markers).toBe(8);
    expect(slot(scoped.container, "annotation-key-item")).toHaveLength(markers);
  });

  it("steps a numbered marker off a reference line's own label", () => {
    const line: ChartAnnotation = { kind: "line", y: 0, label: "±0" };
    const note: ChartAnnotation = { kind: "text", x: "2023-12-01", y: 0, text: "Level again" };
    const centre = (annotations: ChartAnnotation[]) => {
      const { container } = render(<Bikes annotations={annotations} breakpoint="narrow" />);
      const circle = slot(container, "chart-annotations-marker")[0]?.querySelector("circle");
      const label = slot(container, "chart-annotations-line")[0]?.querySelector("text");
      const out = {
        cy: Number(circle?.getAttribute("cy")),
        r: Number(circle?.getAttribute("r")),
        baseline: Number(label?.getAttribute("y")) + Number(label?.getAttribute("dy")),
      };
      cleanup();
      return out;
    };
    // A line without a label blocks nothing: the marker sits on its position.
    const free = centre([{ ...line, label: undefined }, note]);
    const moved = centre([line, note]);
    expect(moved.cy).toBeGreaterThan(free.cy);
    expect(moved.cy - moved.r).toBeGreaterThan(moved.baseline);
  });
});

// #699: what lies outside the shown part of the x axis is not painted beside the plot.
describe("annotations of a zoomed chart", () => {
  const DAYS = Array.from({ length: 40 }, (_, i) => ({ date: new Date(2024, 0, i + 1), a: i }));
  const WINDOW: [Date, Date] = [new Date(2024, 0, 10), new Date(2024, 0, 20)];
  const day = (n: number) => `2024-01-${String(n).padStart(2, "0")}`;
  const line = (n: number, label: string): ChartAnnotation => ({ kind: "line", x: day(n), label });
  const note = (n: number, text: string, more = {}): ChartAnnotation =>
    ({ kind: "text", x: day(n), y: 20, text, ...more }) as ChartAnnotation;

  function Zoomed({
    annotations,
    tier = "wide",
    ...props
  }: Partial<ComponentProps<typeof LineChart>> & { tier?: ChartBreakpoint }) {
    return (
      <ChartConfigProvider value={{ breakpoint: tier }}>
        <LineChart
          animationDuration={0}
          annotations={annotations}
          data={DAYS}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          xDomain={WINDOW}
          {...props}
        >
          <Line dataKey="a" />
        </LineChart>
      </ChartConfigProvider>
    );
  }
  const texts = (root: ParentNode, name: string) => [...slot(root, name)].map((g) => g.textContent);
  /** Left and right of an end- or start-anchored `<text>`, in the layer's own estimate. */
  const span = (text: Element | null | undefined) => {
    const x = Number(text?.getAttribute("x"));
    const lines = [...(text?.querySelectorAll('[data-slot="marginalia-line"]') ?? [])];
    const longest = Math.max(
      ...(lines.length ? lines : [text]).map((l) => l?.textContent?.length ?? 0),
    );
    const width = longest * 4;
    return text?.getAttribute("text-anchor") === "end" ? [x - width, x] : [x, x + width];
  };

  const LINES = [
    line(9, "Before"),
    line(10, "First day"),
    line(15, "Inside"),
    line(20, "Last day"),
    line(21, "After"),
  ];

  it("paints the lines inside and on the edges, and the others once zoomed out", () => {
    const { container, rerender } = render(<Zoomed annotations={LINES} />);
    expect(texts(container, "chart-annotations-line")).toEqual(["First day", "Inside", "Last day"]);
    const at = [...slot(container, "chart-annotations-line")].map((g) =>
      Number(g.querySelector("line")?.getAttribute("x1")),
    );
    expect(at[0]).toBeCloseTo(0);
    expect(at[2]).toBeCloseTo(900);
    rerender(<Zoomed annotations={LINES} xDomain={[new Date(2024, 0, 1), new Date(2024, 1, 9)]} />);
    expect(slot(container, "chart-annotations-line")).toHaveLength(5);
  });

  it("prints the label of a line on the left edge to its right, inside the plot", () => {
    const { container } = render(<Zoomed annotations={LINES} />);
    for (const g of slot(container, "chart-annotations-line")) {
      const [left, right] = span(g.querySelector("text")) as [number, number];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(900);
    }
  });

  it("paints no note of a day outside, and keeps the text of one near the edge inside", () => {
    const annotations = [
      note(8, "Left out, before"),
      note(10, "Ends at the first day", { anchor: "ne" }),
      note(20, "Starts at the last day"),
      note(23, "Left out, after"),
    ];
    const { container, rerender } = render(<Zoomed annotations={annotations} />);
    // The description still names all four.
    expect(texts(container, "chart-annotations-text").join()).not.toContain("Left out");
    expect(slot(container, "chart-annotations-text")).toHaveLength(2);
    for (const text of slot(container, "marginalia-note")) {
      const [left, right] = span(text) as [number, number];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(900);
    }
    rerender(
      <Zoomed annotations={annotations} xDomain={[new Date(2024, 0, 1), new Date(2024, 1, 9)]} />,
    );
    expect(slot(container, "chart-annotations-text")).toHaveLength(4);
  });

  it("draws no connector to a point outside", () => {
    const to = (n: number) => ({ connector: { to: { x: day(n), y: 30 }, arrow: true } });
    const { container } = render(
      <Zoomed annotations={[note(12, "In view", to(14)), note(12, "Out of view", to(25))]} />,
    );
    expect(slot(container, "chart-annotations-text")).toHaveLength(2);
    expect(slot(container, "leader-arrow")).toHaveLength(1);
  });

  it("at narrow, drops the marker of a note outside; the key keeps every row and number", () => {
    const { container } = render(
      <Zoomed annotations={[note(8, "Early"), note(15, "Now")]} tier="narrow" />,
    );
    const markers = [...slot(container, "chart-annotations-marker")];
    expect(markers.map((m) => m.getAttribute("data-annotation-number"))).toEqual(["2"]);
    expect(slot(container, "annotation-key-item")).toHaveLength(2);
  });

  it("still cuts a range at the edge, and paints a value line above the values as before", () => {
    const { container } = render(
      <Zoomed
        annotations={[
          { kind: "range", x1: day(18), x2: day(30), label: "Campaign" },
          { kind: "line", y: 1000, label: "Far target" },
        ]}
      />,
    );
    const rect = container.querySelector('[data-slot="chart-annotations-range"] rect');
    expect(Number(rect?.getAttribute("x")) + Number(rect?.getAttribute("width"))).toBeCloseTo(900);
    expect(texts(container, "chart-annotations-line")).toEqual(["Far target"]);
  });

  it("leaves a chart that is not zoomed alone: a note past the data stays pinned to the edge", () => {
    const { container } = render(
      <Zoomed
        annotations={[note(31, "x", { x: "2024-06-01" })]}
        margin={{ top: 0, right: 80, bottom: 0, left: 0 }}
        xDomain={undefined}
      />,
    );
    const x = slot(container, "marginalia-note")[0]?.getAttribute("x");
    expect(Number(x)).toBeCloseTo(820);
  });
});
