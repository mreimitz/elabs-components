import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Activity, type ReactNode, useRef, useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoChart } from "../auto-chart/auto-chart";
import { ChartFrame } from "../chart-frame/chart-frame";
import { Bar } from "./bar";
import { BarChart } from "./bar-chart";
import { BarXAxis } from "./bar-x-axis";
import { BarYAxis } from "./bar-y-axis";
import { HeatmapChart } from "./heatmap";
import { subscribeToThemeChange, useThemeRevision } from "./theme-change-store";
import { useHighDecorationOf } from "./use-high-decoration";
import { useOnMarkInk } from "./use-on-mark-ink";

// The chart families measure their own box, which jsdom reports as 0 × 0.
vi.mock("./chart-parent-size", () => ({
  ChartParentSize: ({
    children,
  }: {
    children: (size: { width: number; height: number }) => ReactNode;
  }) => children({ width: 560, height: 288 }),
}));

globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;

const CHARTS = 30;
const bars = [
  { region: "North", revenue: 400 },
  { region: "South", revenue: 600 },
];
const cells = [
  { day: "Mon", hour: "9", value: 3 },
  { day: "Tue", hour: "9", value: 8 },
];

/** Every observer built while the spy is in, with what it watches right now. */
interface ObserverRecord {
  targets: Set<Node>;
}
let built: ObserverRecord[] = [];
const RealMutationObserver = globalThis.MutationObserver;

beforeEach(() => {
  built = [];
  globalThis.MutationObserver = class extends RealMutationObserver {
    private record: ObserverRecord = { targets: new Set() };
    constructor(callback: MutationCallback) {
      super(callback);
      built.push(this.record);
    }
    override observe(target: Node, options?: MutationObserverInit) {
      this.record.targets.add(target);
      super.observe(target, options);
    }
    override disconnect() {
      this.record.targets.clear();
      super.disconnect();
    }
  };
});

afterEach(() => {
  // Before the theme is reset, so no mounted chart re-renders outside `act`.
  cleanup();
  globalThis.MutationObserver = RealMutationObserver;
  document.documentElement.removeAttribute("data-theme");
  vi.restoreAllMocks();
});

/** Switches the document theme and lets the observer's own microtask run inside `act`. */
const flip = (theme: string) =>
  act(async () => {
    document.documentElement.setAttribute("data-theme", theme);
    await Promise.resolve();
  });

const live = () => built.filter((record) => record.targets.size > 0);
const onDocument = () =>
  live().filter((record) => record.targets.has(document.documentElement)).length;
const inFrame = (frame: Element) =>
  live().filter((record) => [...record.targets].some((target) => frame.contains(target))).length;

/** 30 framed charts that between them mount all four theme-reading hooks. */
function Dashboard({ revision }: { revision: number }) {
  return (
    <div data-revision={revision}>
      {Array.from({ length: CHARTS }, (_, i) => (
        <ChartFrame key={i} title={`Chart ${i}`} altText={`Summary ${i}`}>
          {i % 2 === 0 ? (
            <BarChart data={bars} xDataKey="region" animationDuration={0}>
              <Bar dataKey="revenue" />
              <BarXAxis />
              <BarYAxis />
            </BarChart>
          ) : (
            <HeatmapChart data={cells} x="day" y="hour" valueKey="value" />
          )}
        </ChartFrame>
      ))}
    </div>
  );
}

// 30 real charts are slow to mount on a loaded machine.
describe("observer budget of a 30-chart dashboard (RM-241)", { timeout: 60_000 }, () => {
  it("holds one theme observer in total and one observer per frame", async () => {
    const { container, unmount } = render(<Dashboard revision={0} />);
    await act(async () => {});
    const frames = [...container.querySelectorAll('[data-slot="card"]')];
    expect(frames).toHaveLength(CHARTS);

    expect({
      theme: onDocument(),
      perFrame: [...new Set(frames.map(inFrame))],
    }).toEqual({ theme: 1, perFrame: [1] });

    unmount();
    expect(live()).toHaveLength(0);
  });

  it("builds no observer when the parent re-renders", async () => {
    const { rerender } = render(<Dashboard revision={0} />);
    await act(async () => {});
    const before = built.length;
    for (let revision = 1; revision <= 3; revision++) rerender(<Dashboard revision={revision} />);
    await act(async () => {});
    expect(built.length - before).toBe(0);
  });
});

describe("theme reads keep their own scope (RM-241)", () => {
  /** jsdom inherits no custom property: answer from the nearest scope, as the browser would. */
  const LEVELS: Record<string, string> = { light: "0", dark: "0", blueprint: "10" };
  const stubScopedStyles = () =>
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      const scope = el.closest("[data-decoration], [data-theme]");
      const level =
        scope?.getAttribute("data-decoration") ??
        LEVELS[scope?.getAttribute("data-theme") ?? "light"] ??
        "0";
      return {
        getPropertyValue: (name: string) => (name === "--decoration" ? level : ""),
      } as unknown as CSSStyleDeclaration;
    });

  function Probe({ id }: { id: string }) {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <div ref={ref} data-testid={id}>
        {String(useHighDecorationOf(ref))}
      </div>
    );
  }

  it("re-reads on a document flip, each from its own subtree", async () => {
    stubScopedStyles();
    render(
      <>
        <Probe id="document" />
        <div data-theme="light">
          <Probe id="themed" />
        </div>
        <div data-decoration="10">
          <Probe id="decorated" />
        </div>
      </>,
    );
    const shown = () =>
      ["document", "themed", "decorated"].map((id) => screen.getByTestId(id).textContent);
    expect(shown()).toEqual(["false", "false", "true"]);

    await flip("blueprint");
    expect(shown()).toEqual(["true", "false", "true"]);

    await flip("dark");
    expect(shown()).toEqual(["false", "false", "true"]);
  });

  it("re-reads when only the scope switches", async () => {
    stubScopedStyles();
    const scopes = (theme: string, level: number) => (
      <>
        <Probe id="document" />
        <div data-theme={theme}>
          <Probe id="themed" />
        </div>
        <div data-decoration={level}>
          <Probe id="decorated" />
        </div>
      </>
    );
    const shown = () =>
      ["document", "themed", "decorated"].map((id) => screen.getByTestId(id).textContent);
    const { rerender } = render(scopes("light", 0));
    expect(shown()).toEqual(["false", "false", "false"]);
    await act(async () => rerender(scopes("blueprint", 10)));
    expect(shown()).toEqual(["false", "true", "true"]);
  });

  it("gives `useOnMarkInk` a new resolver per document flip, and only then", async () => {
    const seen = new Set<unknown>();
    function Ink() {
      const ref = useRef<HTMLDivElement>(null);
      seen.add(useOnMarkInk(ref));
      return <div ref={ref} />;
    }
    const { rerender } = render(<Ink />);
    await act(async () => {});
    const mounted = seen.size;
    rerender(<Ink />);
    expect(seen.size).toBe(mounted);
    await flip("dark");
    expect(seen.size).toBe(mounted + 1);
  });
});

describe("the store's lifetime (RM-241)", () => {
  it("disconnects with the last subscriber and reconnects with the next", async () => {
    const heard = vi.fn();
    const first = subscribeToThemeChange(() => {});
    const second = subscribeToThemeChange(() => {});
    expect(onDocument()).toBe(1);
    first();
    expect(onDocument()).toBe(1);
    second();
    expect(live()).toHaveLength(0);

    const third = subscribeToThemeChange(heard);
    expect(onDocument()).toBe(1);
    await flip("dark");
    expect(heard).toHaveBeenCalledTimes(1);
    third();
    expect(live()).toHaveLength(0);
  });

  it("drops a memoised read when the theme moved while nothing was watching", async () => {
    const seen = new Set<number>();
    function Revision() {
      seen.add(useThemeRevision());
      return null;
    }
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Revision />
      </Activity>
    );
    const { rerender } = render(page("visible"));
    await act(async () => rerender(page("hidden")));
    expect(live()).toHaveLength(0);
    await flip("dark");
    const before = seen.size;
    await act(async () => rerender(page("visible")));
    expect(seen.size).toBeGreaterThan(before);
  });

  it("renders on a server, where there is no document", () => {
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("MutationObserver", undefined);
    try {
      expect(subscribeToThemeChange(() => {})).not.toThrow();
      expect(renderToString(<Dashboard revision={0} />)).toContain("Chart 29");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the frame still sees a chart body that changes later (RM-241)", () => {
  const exportable = () => screen.queryByLabelText("Export as SVG") !== null;

  it("finds a chart that mounts on its own, after the frame", async () => {
    let show: () => void = () => {};
    function Late() {
      const [ready, setReady] = useState(false);
      show = () => setReady(true);
      return ready ? (
        <div role="figure" aria-label="Late chart">
          <svg />
        </div>
      ) : (
        <p>Waiting</p>
      );
    }
    render(
      <ChartFrame title="Late" altText="Late summary" features={["export-svg"]}>
        <Late />
      </ChartFrame>,
    );
    expect(exportable()).toBe(false);
    await act(async () => show());
    await waitFor(() => expect(exportable()).toBe(true));
    expect(screen.getByRole("figure", { name: "Late chart" })).toHaveAccessibleDescription(
      "Late summary",
    );
  });

  it("follows loading → ready and a swap to a body with no drawing", async () => {
    const frame = (loading: boolean, body: ReactNode) => (
      <ChartFrame title="Swap" loading={loading} features={["export-svg"]}>
        {body}
      </ChartFrame>
    );
    const { rerender } = render(frame(true, <svg />));
    expect(exportable()).toBe(false);
    rerender(frame(false, <svg />));
    await waitFor(() => expect(exportable()).toBe(true));
    rerender(frame(false, <p>No data</p>));
    await waitFor(() => expect(exportable()).toBe(false));
    rerender(frame(false, <svg />));
    await waitFor(() => expect(exportable()).toBe(true));
  });

  it("follows an AutoChart that swaps its chart type, with the same observer", async () => {
    const frame = (type: "bar" | "pie") => (
      <ChartFrame title="Auto" altText="Auto summary" features={["export-svg"]}>
        <AutoChart spec={{ type, data: bars, x: "region", series: ["revenue"] }} />
      </ChartFrame>
    );
    const { container, rerender } = render(frame("bar"));
    await waitFor(() => expect(exportable()).toBe(true));
    const drawing = () => container.querySelector('svg:not([data-slot="card-header"] svg)');
    const barDrawing = drawing();
    const watching = () =>
      live().filter((r) => [...r.targets].some((t) => t !== document && container.contains(t)));
    const before = watching();
    expect(before).toHaveLength(1);

    rerender(frame("pie"));
    await waitFor(() => expect(drawing()).not.toBe(barDrawing));
    await waitFor(() => expect(exportable()).toBe(true));
    expect(screen.getByRole("figure")).toHaveAccessibleDescription("Auto summary");
    expect(watching()).toEqual(before);
  });

  it("keeps watching after the chrome swaps the whole body box", async () => {
    const frame = (chrome: "card" | "bare", ready: boolean) => (
      <ChartFrame title="Chrome" chrome={chrome} altText="Chrome summary">
        {ready ? (
          <div role="figure" aria-label="Chart">
            <svg />
          </div>
        ) : (
          <p>Waiting</p>
        )}
      </ChartFrame>
    );
    const { rerender } = render(frame("card", false));
    rerender(frame("bare", false));
    await act(async () => {});
    rerender(frame("bare", true));
    await waitFor(() =>
      expect(screen.getByRole("figure", { name: "Chart" })).toHaveAccessibleDescription(
        "Chrome summary",
      ),
    );
  });

  it("leaves a description the chart sets on itself later", async () => {
    const frame = (own: boolean) => (
      <ChartFrame title="Own" altText="Frame summary">
        <div role="figure" aria-label="Chart" {...(own ? { "aria-describedby": "own" } : {})}>
          <span id="own">Own summary</span>
          <svg />
        </div>
      </ChartFrame>
    );
    const { rerender, unmount } = render(frame(false));
    const figure = screen.getByRole("figure", { name: "Chart" });
    expect(figure).toHaveAccessibleDescription("Frame summary");
    rerender(frame(true));
    await act(async () => {});
    expect(figure).toHaveAccessibleDescription("Own summary");
    unmount();
    expect(figure).toHaveAttribute("aria-describedby", "own");
  });

  it("describes an element that only becomes the figure on a re-render", async () => {
    const frame = (figure: boolean) => (
      <ChartFrame title="Role" altText="Role summary">
        <div {...(figure ? { role: "figure", "aria-label": "Chart" } : {})}>
          <svg />
        </div>
      </ChartFrame>
    );
    const { rerender } = render(frame(false));
    rerender(frame(true));
    await waitFor(() =>
      expect(screen.getByRole("figure", { name: "Chart" })).toHaveAccessibleDescription(
        "Role summary",
      ),
    );
  });
});
