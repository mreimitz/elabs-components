/**
 * Still mode in a browser (#647): what `react-dom/server` returns is what the chart looks
 * like after mount, effects and timers. A part that waits for one of those shows up here as
 * a difference.
 */
import type { ReactElement } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { StaticChartPreviewProvider } from "../charts";
import { STILL_ELEMENTS, STILL_SPECS } from "./still-charts.fixtures";
import { AutoChart } from "./auto-chart";
import { preloadStructuredCharts } from "./structured-chart-loader";

// Motion takes `requestAnimationFrame` when it is imported, so the fake clock must be in
// place before that, or its animations run on real frames.
vi.hoisted(() => {
  vi.useFakeTimers();
});

const CASES: Record<string, () => ReactElement> = {
  ...Object.fromEntries(
    Object.entries(STILL_SPECS).map(([type, spec]) => [type, () => <AutoChart spec={spec} />]),
  ),
  ...STILL_ELEMENTS,
};

const GEOMETRY = "d x y x1 x2 y1 y2 cx cy r width height points transform opacity".split(" ");

/** Every drawn shape with its geometry and inline style, in document order. */
function shapes(root: ParentNode) {
  return [...root.querySelectorAll("svg :is(path, rect, circle, line, polygon)")].map((el) =>
    [
      el.tagName,
      ...GEOMETRY.map((name) => `${name}=${el.getAttribute(name) ?? ""}`),
      (el as SVGElement).style.cssText,
    ].join(" "),
  );
}

const words = (root: ParentNode) =>
  [...root.querySelectorAll("*")]
    .flatMap((el) => [...el.childNodes])
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .sort();

beforeAll(preloadStructuredCharts);

// jsdom has no path metrics and no IntersectionObserver.
beforeAll(() => {
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  Object.defineProperty(SVGElement.prototype, "getTotalLength", {
    configurable: true,
    value: () => 100,
  });
});
afterEach(cleanup);

describe("a still chart after mount equals its server HTML", () => {
  it.each(Object.keys(CASES))("%s", (name) => {
    const tree = (
      <StaticChartPreviewProvider width={640}>
        {(CASES[name] as () => ReactElement)()}
      </StaticChartPreviewProvider>
    );
    const server = document.createElement("div");
    server.innerHTML = renderToStaticMarkup(tree);
    const { container } = render(tree);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(shapes(container)).toEqual(shapes(server));
    expect(words(container)).toEqual(words(server));
  });
});

describe("server HTML of a still chart hydrates without a mismatch", () => {
  it.each(Object.keys(CASES))("%s", (name) => {
    const tree = (
      <StaticChartPreviewProvider>
        {(CASES[name] as () => ReactElement)()}
      </StaticChartPreviewProvider>
    );
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(tree);
    const errors: unknown[] = [];
    render(tree, { container, hydrate: true, onRecoverableError: (error) => errors.push(error) });
    expect(errors).toEqual([]);
    expect(shapes(container)).not.toEqual([]);
  });
});

/** Every distinct look of a chart in its first 2.5 s, in a page that measures it at 500 × 300. */
function looksOf(tree: ReactElement): string[] {
  const { container } = render(tree);
  const looks = [container.innerHTML];
  for (let ms = 0; ms < 2500; ms += 20) {
    act(() => {
      vi.advanceTimersByTime(20);
    });
    if (container.innerHTML !== looks.at(-1)) looks.push(container.innerHTML);
  }
  expect(shapes(container)).not.toEqual([]);
  return looks;
}

describe("a still chart in a page stands at once", () => {
  beforeEach(() => {
    const box = new DOMRect(0, 0, 500, 300);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(box);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private report: ResizeObserverCallback) {}
        observe(target: Element) {
          const entry = { target, contentRect: box } as unknown as ResizeObserverEntry;
          setTimeout(() => this.report([entry], this as unknown as ResizeObserver), 0);
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Drawn, measured, laid out: a mark that grows gives a new look with every frame.
  it.each(Object.keys(CASES))("%s", (name) => {
    const element = (CASES[name] as () => ReactElement)();
    const looks = looksOf(<StaticChartPreviewProvider>{element}</StaticChartPreviewProvider>);
    expect(looks.length).toBeLessThanOrEqual(5);
    expect(looks.join("")).not.toMatch(/animate-in/);
  });

  it("the same measure sees an entrance outside the provider", () => {
    expect(looksOf(CASES.funnel!()).length).toBeGreaterThan(5);
  });
});
