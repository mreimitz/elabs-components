import { useState } from "react";
import { DecorationProvider } from "@elabs-ai/components-tokens";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { ChartFrame } from "../../chart-frame/chart-frame";
import { SankeyChart } from "./sankey-chart";
import { SankeyLink, sankeyNodeColors } from "./sankey-link";
import { SankeyNode } from "./sankey-node";
import { SankeyThreadLinks } from "./sankey-threads";
import { SankeyTooltip } from "./sankey-tooltip";

const meta = {
  title: "Charts/SankeyChart",
  component: SankeyChart,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Flow between stages, edge width proportional to value.\n\n" +
          "**Deprecated since 6.0.0, removed in 7.0.0** — each old name still works and logs " +
          "one development warning: `hoveredNodeIndex` → `hoveredIndex`; `onNodeHoverChange` → " +
          "`onHoverChange`.",
      },
    },
  },
  argTypes: {
    hoveredNodeIndex: {
      description: "Deprecated since 6.0.0 — use `hoveredIndex`. Removed in 7.0.0.",
      table: { category: "Deprecated" },
    },
    onNodeHoverChange: {
      description: "Deprecated since 6.0.0 — use `onHoverChange`. Removed in 7.0.0.",
      table: { category: "Deprecated" },
    },
  },
} satisfies Meta<typeof SankeyChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Traffic-funnel flow: acquisition sources → landing → product → checkout.
 *  Node colors cycle through --chart-1..12 tokens; links use --chart-foreground-muted. */
const funnelData = {
  nodes: [
    { name: "Paid Ads", category: "source" as const },
    { name: "Organic", category: "source" as const },
    { name: "Referral", category: "source" as const },
    { name: "Landing", category: "landing" as const },
    { name: "Product", category: "outcome" as const },
    { name: "Checkout", category: "outcome" as const },
  ],
  links: [
    { source: 0, target: 3, value: 42 },
    { source: 1, target: 3, value: 31 },
    { source: 2, target: 3, value: 14 },
    { source: 3, target: 4, value: 60 },
    { source: 4, target: 5, value: 38 },
  ],
};

export const Default: Story = {
  args: {
    data: funnelData,
    aspectRatio: "16 / 9",
  },
  render: (args) => (
    <div className="h-72 w-[560px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
  /**
   * The real-browser HALF of the #185 dash-reveal check. `AnimatedLink` measures
   * the link path with `getTotalLength()` in a layout effect and feeds the result
   * into `stroke-dasharray`; while `pathLength` is 0 the attribute stays `"none"`
   * and the reveal cannot animate. Only a real browser implements
   * `getTotalLength()`, so only here can we assert the measurement is REAL.
   *
   * This is a complement, not the regression lock: the `storybook` CI job is
   * `continue-on-error: true`, so a failure here does not block. The blocking lock
   * — that the measurement is scoped to `[path]` and does not re-run on every
   * hover/fade render — lives in `sankey-link.test.tsx`, which `pnpm test` runs.
   */
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const dashes = Array.from(canvasElement.querySelectorAll("g.sankey-links path")).map((p) =>
        p.getAttribute("stroke-dasharray"),
      );
      expect(dashes.length).toBeGreaterThan(0);
      // Every link reports a measured length pair ("<len> <len>"), never "none".
      for (const dash of dashes) {
        expect(dash).toMatch(/^\d+(\.\d+)? \d+(\.\d+)?$/);
      }
    });
  },
};

/**
 * `accessibleLabel` with no `accessibleDescription` (RM-184): the figure gets a
 * generated description — node/link counts, the one fact an `aria-hidden` Sankey
 * body withholds — through the same shared seam `LineChart`/`PieChart`/etc. use.
 */
export const WithAccessibleLabel: Story = {
  args: {
    data: funnelData,
    aspectRatio: "16 / 9",
    accessibleLabel: "Acquisition funnel, sources to checkout",
  },
  render: (args) => (
    <div className="h-72 w-full max-w-[560px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
};

function ControlledHoverDemo() {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  return (
    <div className="flex w-full max-w-[560px] flex-col gap-3">
      <div className="h-72">
        <SankeyChart data={funnelData} hoveredIndex={hoveredIndex} onHoverChange={setHoveredIndex}>
          <SankeyLink />
          <SankeyNode />
        </SankeyChart>
      </div>
      <output
        className="rounded-md border border-border bg-card px-3 py-2 text-body text-card-foreground"
        data-testid="hovered-node-name"
      >
        {hoveredIndex === null ? "No node hovered." : (funnelData.nodes[hoveredIndex]?.name ?? "")}
      </output>
    </div>
  );
}

/**
 * `hoveredIndex` / `onHoverChange` (RM-195, ADR 0042 A.5 rows 28–29): the host
 * owns the hover state and drives the highlight through props, the same
 * contract Pie/Ring/Radar/Legend already use. Hovering a node fires
 * `onHoverChange` with its index; the `<output>` below proves the round trip
 * actually reaches the host, not just that the callback was called.
 */
export const ControlledHover: Story = {
  args: { data: funnelData },
  render: () => <ControlledHoverDemo />,
  play: async ({ canvasElement }) => {
    const output = canvasElement.querySelector('[data-testid="hovered-node-name"]');
    if (!output) throw new Error("expected the hovered-node-name output");
    expect(output.textContent).toBe("No node hovered.");

    let nodeGroups: SVGGElement[] = [];
    await waitFor(() => {
      nodeGroups = Array.from(
        canvasElement.querySelectorAll("g.sankey-nodes > g"),
      ) as SVGGElement[];
      expect(nodeGroups.length).toBeGreaterThan(0);
    });

    const target = nodeGroups[1] as SVGGElement;
    await userEvent.hover(target);
    await waitFor(() => {
      expect(output.textContent).toBe(funnelData.nodes[1]?.name);
    });

    await userEvent.unhover(target);
    await waitFor(() => {
      expect(output.textContent).toBe("No node hovered.");
    });
  },
};

/** `status="loading"` (RM-184): the skeleton + `ChartLoadingLabel`, until the data arrives. */
export const Loading: Story = {
  args: {
    data: funnelData,
    aspectRatio: "16 / 9",
    status: "loading",
  },
  render: (args) => (
    <div className="h-72 w-full max-w-[560px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
};

/**
 * The funnel flow at decoration 10 (#255). Each palette node gains a
 * series-pattern fill, so `SankeyNode` renders its `<pattern>` defs from a
 * `.map()` — the second call site a missing list identity used to warn on.
 * Pinned with `DecorationProvider` so a headless run reaches the branch.
 */
export const Decorated: Story = {
  args: {
    data: funnelData,
    aspectRatio: "16 / 9",
  },
  render: (args) => (
    <DecorationProvider className="h-72 w-full max-w-[560px]" level={10}>
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </DecorationProvider>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const ids = Array.from(canvasElement.querySelectorAll('pattern[id^="bp-series-"]')).map(
        (p) => p.id,
      );
      expect(ids.length).toBeGreaterThan(1);
      expect(new Set(ids).size).toBe(ids.length);
      const refs = Array.from(canvasElement.querySelectorAll('[fill^="url(#bp-series-"]')).map(
        (el) => (el.getAttribute("fill") ?? "").slice("url(#".length, -1),
      );
      expect(refs.length).toBeGreaterThan(1);
      for (const ref of refs) expect(ids).toContain(ref);
    });
  },
};

/** Minimal two-node, one-link graph — useful for testing edge cases. */
const minimalData = {
  nodes: [{ name: "Source" }, { name: "Target" }],
  links: [{ source: 0, target: 1, value: 100 }],
};

export const Minimal: Story = {
  args: {
    data: minimalData,
    aspectRatio: "2 / 1",
  },
  render: (args) => (
    <div className="h-64 w-[480px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
};

/** Wider multi-stage pipeline — exercises the layout engine across more columns. */
const pipelineData = {
  nodes: [
    { name: "Discovery" },
    { name: "Qualified" },
    { name: "Demo" },
    { name: "Proposal" },
    { name: "Closed Won" },
    { name: "Closed Lost" },
  ],
  links: [
    { source: 0, target: 1, value: 80 },
    { source: 1, target: 2, value: 55 },
    { source: 2, target: 3, value: 40 },
    { source: 3, target: 4, value: 22 },
    { source: 3, target: 5, value: 18 },
  ],
};

export const Pipeline: Story = {
  args: {
    data: pipelineData,
    aspectRatio: "21 / 9",
    animationDuration: 800,
  },
  render: (args) => (
    <div className="h-64 w-[700px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
};

// ── mode="threads" (RM-037) ──────────────────────────────────────────────
// lieflat B3 `big-threads.html` volume: 26 sources → 40 processors → 10
// destinations, 126 individual routes (deterministic, not random — a story
// snapshot must not flake). Each route is one record with an ordered `path`
// of node names; `SankeyChart` derives the aggregate node layout from every
// route's hop pairs, then `SankeyThreadLinks` draws one polyline per record
// through that shared layout.
const THREAD_SOURCES = Array.from({ length: 26 }, (_, i) => `Source ${i + 1}`);
const THREAD_PROCESSORS = Array.from({ length: 40 }, (_, i) => `Processor ${i + 1}`);
const THREAD_DESTINATIONS = Array.from({ length: 10 }, (_, i) => `Dest ${i + 1}`);

const THREAD_ROUTE_COUNT = 126;

const threadsData = {
  nodes: [
    ...THREAD_SOURCES.map((name) => ({ name, category: "source" as const })),
    ...THREAD_PROCESSORS.map((name) => ({ name, category: "landing" as const })),
    ...THREAD_DESTINATIONS.map((name) => ({ name, category: "outcome" as const })),
  ],
  links: Array.from({ length: THREAD_ROUTE_COUNT }, (_, i) => {
    const source = THREAD_SOURCES[i % THREAD_SOURCES.length] as string;
    const processor = THREAD_PROCESSORS[(i * 7 + 3) % THREAD_PROCESSORS.length] as string;
    const destination = THREAD_DESTINATIONS[(i * 13 + 5) % THREAD_DESTINATIONS.length] as string;
    return {
      source: 0, // unused in threads mode — `path` drives routing
      target: 0,
      value: 5 + ((i * 11) % 40),
      path: [source, processor, destination],
    };
  }),
};

/**
 * IoU-over-the-smaller-box for two label bounding boxes — the same overlap
 * metric #276's evidence measured ("worst pair … at 0.954"). `0` when the
 * boxes don't touch at all.
 */
function boxOverlapRatio(a: DOMRect, b: DOMRect): number {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const overlapArea = xOverlap * yOverlap;
  if (overlapArea === 0) {
    return 0;
  }
  const smallerArea = Math.min(a.width * a.height, b.width * b.height);
  return smallerArea === 0 ? 0 : overlapArea / smallerArea;
}

const phoneData = {
  nodes: [
    { name: "Organic search" },
    { name: "Email newsletter" },
    { name: "Paid ads" },
    { name: "Product page" },
    { name: "Pricing page" },
    { name: "Trial started" },
    { name: "Left without signing up" },
  ],
  links: [
    { source: 0, target: 3, value: 4200 },
    { source: 0, target: 4, value: 1600 },
    { source: 1, target: 3, value: 1900 },
    { source: 2, target: 4, value: 2400 },
    { source: 3, target: 5, value: 2300 },
    { source: 3, target: 6, value: 3800 },
    { source: 4, target: 5, value: 1700 },
    { source: 4, target: 6, value: 2300 },
  ],
};

/**
 * In a phone-sized box the labels take at most a quarter of the width per side.
 * A long name is shortened; the hover box and the text a screen reader gets keep
 * it in full. An explicit `margin` still wins.
 */
export const PhoneWidth: Story = {
  args: { data: phoneData, animationDuration: 0 },
  render: (args) => (
    <div className="flex flex-col gap-6">
      {[420, 320].map((width) => (
        <div data-width={width} key={width} style={{ width }}>
          <SankeyChart {...args}>
            <SankeyLink />
            <SankeyNode formatValue={(value) => value.toLocaleString("en")} />
            <SankeyTooltip />
          </SankeyChart>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const width of [420, 320]) {
      const box = canvasElement.querySelector<HTMLElement>(`[data-width="${width}"]`)!;
      const labels = () => [
        ...box.querySelectorAll<SVGTextElement>(
          '[data-slot="sankey-node-name"], [data-slot="sankey-node-value"]',
        ),
      ];
      await waitFor(() => expect(labels().length).toBeGreaterThan(7));
      await waitFor(() => {
        const frame = box.getBoundingClientRect();
        const rects = labels().map((label) => label.getBoundingClientRect());
        for (const [i, a] of rects.entries()) {
          // Inside the chart, so nothing is cut off…
          expect(a.left).toBeGreaterThanOrEqual(frame.left - 0.5);
          expect(a.right).toBeLessThanOrEqual(frame.right + 0.5);
          // …and clear of every other label (a line box may graze the next line).
          for (const b of rects.slice(i + 1)) expect(boxOverlapRatio(a, b)).toBeLessThan(0.1);
        }
      });
      // Three columns, each clear of the next by more than its own width.
      const columns = [
        ...new Set([...box.querySelectorAll(".sankey-nodes rect")].map((r) => r.getAttribute("x"))),
      ]
        .map(Number)
        .sort((a, b) => a - b);
      expect(columns).toHaveLength(3);
      expect(Math.min(columns[1]! - columns[0]!, columns[2]! - columns[1]!)).toBeGreaterThan(40);
      // The shortened name is whole in the text and in the hover box.
      const full = "Left without signing up";
      expect(labels().some((label) => label.textContent === full)).toBe(false);
      expect(box.querySelector('[data-slot="sankey-node-names"]')).toHaveTextContent(full);
      const node = box.querySelectorAll(".sankey-nodes > g")[6]!;
      await userEvent.hover(node.querySelector("rect")!);
      await waitFor(() => expect(within(box).getAllByText(full)).toHaveLength(2));
      await userEvent.unhover(node.querySelector("rect")!);
    }
  },
};

export const Threads: Story = {
  args: {
    data: threadsData,
    mode: "threads",
    aspectRatio: "21 / 9",
  },
  render: (args) => {
    const totalValue = threadsData.links.reduce((sum, link) => sum + link.value, 0);
    return (
      <ChartFrame
        description={`${THREAD_ROUTE_COUNT} individual routes, source through processor to destination — one polyline per record instead of one aggregate edge per node pair.`}
        detail={
          <div className="space-y-1 text-body">
            <div>{THREAD_ROUTE_COUNT} routes</div>
            <div>{totalValue.toLocaleString()} total value</div>
          </div>
        }
        height={420}
        title="Route threads"
      >
        <SankeyChart {...args}>
          <SankeyNode />
          <SankeyThreadLinks />
          <SankeyTooltip />
        </SankeyChart>
      </ChartFrame>
    );
  },
  /**
   * Regression lock for the interaction contract (RM-037 acceptance): hover
   * bundles a thread to full opacity, click pins it (persists across
   * mouse-out), Escape releases the pin, and a click on empty chart space
   * also releases it.
   */
  play: async ({ canvasElement }) => {
    let threadGroups: SVGGElement[] = [];
    await waitFor(() => {
      threadGroups = Array.from(
        canvasElement.querySelectorAll("g.sankey-threads > g[data-thread-id]"),
      ) as SVGGElement[];
      expect(threadGroups.length).toBe(THREAD_ROUTE_COUNT);
    });

    const firstGroup = threadGroups[0] as SVGGElement;
    const hitTwin = firstGroup.querySelector("path[aria-hidden]") as SVGPathElement;
    const visiblePath = firstGroup.querySelector("path:not([aria-hidden])") as SVGPathElement;

    // Hover → bundle highlight: the hovered thread's visible path reaches
    // full opacity while it is hovered. `userEvent.hover` dispatches directly
    // at the given node (pointerover/mouseover, with the right relatedTarget)
    // rather than resolving a screen coordinate — needed here because the
    // hit-twin's interactive area is its 9px STROKE, not its bounding box, so
    // a geometry-based hover could miss it entirely.
    await userEvent.hover(hitTwin);
    await waitFor(() => {
      expect(visiblePath.getAttribute("opacity")).toBe("1");
    });
    await userEvent.unhover(hitTwin);
    await waitFor(() => {
      expect(visiblePath.getAttribute("opacity")).not.toBe("1");
    });

    // Click → pin: persists even after the pointer leaves the thread.
    await fireEvent.click(hitTwin);
    await waitFor(() => {
      expect(firstGroup.getAttribute("data-pinned")).toBe("true");
    });
    await userEvent.hover(hitTwin);
    await userEvent.unhover(hitTwin);
    expect(firstGroup.getAttribute("data-pinned")).toBe("true");

    // Escape → releases the pin from anywhere in the chart. Dispatched on the
    // thread itself so it bubbles up to the container's onKeyDown handler
    // (the same path a focused ChartDatapointLayer target's keydown takes).
    await fireEvent.keyDown(hitTwin, { key: "Escape" });
    await waitFor(() => {
      expect(firstGroup.getAttribute("data-pinned")).toBeNull();
    });

    // Click again to pin, then click empty chart space to release.
    await fireEvent.click(hitTwin);
    await waitFor(() => {
      expect(firstGroup.getAttribute("data-pinned")).toBe("true");
    });
    // `canvasElement.querySelector("svg")` would risk matching a toolbar
    // icon's own <svg> (ChartFrame renders several) — walk up from the
    // chart's own content instead.
    const svg = firstGroup.closest("svg") as SVGSVGElement;
    await fireEvent.click(svg);
    await waitFor(() => {
      expect(firstGroup.getAttribute("data-pinned")).toBeNull();
    });

    // #276 regression lock — node-layer geometry, read off the live DOM.
    // Each assertion below fails on today's `main`: every one of the 76 node
    // rects renders at 0px height, 305 label pairs overlap by more than 15%,
    // and the value label paints with no halo (`stroke: none`). Run in both
    // themes — `pnpm exec vitest --project storybook run sankey-chart` for
    // light, `STORYBOOK_THEME=dark` prefixed for dark (CI pins light only).
    //
    // The rect-height check is wrapped in `waitFor`: each node's entrance
    // animates from `scaleY: 0`, staggered by index (`AnimatedNode`'s
    // `staggerDelaySec`), so the LAST node in a 76-node column is still
    // mid-animation for a beat after mount — asserting immediately would
    // catch that node between frames, not the #276 defect.
    const nodeRects = Array.from(
      canvasElement.querySelectorAll("g.sankey-nodes rect"),
    ) as SVGRectElement[];
    expect(nodeRects.length).toBeGreaterThan(0);
    await waitFor(
      () => {
        for (const rect of nodeRects) {
          expect(rect.getBoundingClientRect().height).toBeGreaterThan(0);
        }
      },
      { timeout: 3000 },
    );

    const labelTexts = Array.from(
      canvasElement.querySelectorAll("g.sankey-nodes text"),
    ) as SVGTextElement[];
    expect(labelTexts.length).toBeGreaterThan(0);
    // Labels animate their `x` position in on the same stagger as the node
    // rects (`nameEnter`/`valueEnter`, slightly later than `nodeEnter`) — poll
    // fresh boxes each check rather than reading one frame that might still
    // be mid-slide.
    await waitFor(
      () => {
        const labelBoxes = labelTexts.map((text) => text.getBoundingClientRect());
        for (let i = 0; i < labelBoxes.length; i++) {
          for (let j = i + 1; j < labelBoxes.length; j++) {
            const overlap = boxOverlapRatio(labelBoxes[i] as DOMRect, labelBoxes[j] as DOMRect);
            expect(overlap).toBeLessThanOrEqual(0.15);
          }
        }
      },
      { timeout: 3000 },
    );

    for (const text of labelTexts) {
      const style = getComputedStyle(text);
      expect(style.stroke).not.toBe("none");
      expect(Number.parseFloat(style.strokeWidth)).toBeGreaterThanOrEqual(1.5);
    }
  },
};

/** Every colour a story's marks paint (fill, stroke, gradient stops), as one string. */
const paintedColors = (root: Element) =>
  Array.from(root.querySelectorAll("*"))
    .flatMap((el) => ["fill", "stroke", "stop-color", "style"].map((a) => el.getAttribute(a) ?? ""))
    .join(" ");

/**
 * `palette="mono"` (RM-186): nodes, and the links that take their colours, cycle
 * through five steps of the neutral ladder instead of `--chart-1`..`--chart-5`.
 */
export const Palette: Story = {
  args: {
    data: funnelData,
    aspectRatio: "16 / 9",
    palette: "mono",
  },
  render: (args) => (
    <div className="h-72 w-full max-w-[560px]">
      <SankeyChart {...args}>
        <SankeyLink />
        <SankeyNode />
        <SankeyTooltip />
      </SankeyChart>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      for (const color of sankeyNodeColors("mono")) {
        expect(paintedColors(canvasElement)).toContain(color);
      }
      expect(paintedColors(canvasElement)).not.toContain("var(--chart-1)");
    });
  },
};
