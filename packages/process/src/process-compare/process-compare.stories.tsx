import "@xyflow/react/dist/style.css";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { discoverGraph } from "../core/discover-graph";
import { generateSyntheticLog } from "../core/fixtures/synthetic-log";
import type { AbstractionOptions } from "../core/abstract-graph";
import type { ProcessGraph } from "../core/types";
import { ProcessCompare, type ProcessCompareProps } from "./process-compare";

const beforeLog = generateSyntheticLog({ cases: 240, seed: 42 });
const afterLog = generateSyntheticLog({ cases: 300, seed: 7 });
const beforeGraph = discoverGraph(beforeLog);
const afterGraph = discoverGraph(afterLog);

const IDENTITY_ABSTRACTION: AbstractionOptions = {
  activities: 1,
  paths: 1,
  invert: false,
  keepConnected: true,
};

/** A tiny, hand-built graph — used where two SHARED-vocabulary synthetic logs would not do. */
function tinyGraph(id: string): ProcessGraph {
  return {
    activities: [
      {
        id,
        label: id,
        instances: 5,
        cases: 5,
        isStart: true,
        isEnd: true,
        duration: { min: 1, max: 1, mean: 1, median: 1, p90: 1, sum: 5, trimmedMean: 1 },
      },
    ],
    transitions: [],
    startActivities: { [id]: 5 },
    endActivities: { [id]: 5 },
    totals: { cases: 5, events: 5, variants: 1 },
  };
}

/**
 * The same process before and after a change: approval became automatic, rework dropped, and
 * invoices are archived at the end.
 */
function invoiceGraph(after: boolean): ProcessGraph {
  const steps: [id: string, count: number][] = after
    ? [
        ["Receive invoice", 480],
        ["Check invoice", 520],
        ["Auto-approve", 410],
        ["Pay invoice", 476],
        ["Archive", 470],
      ]
    : [
        ["Receive invoice", 300],
        ["Check invoice", 420],
        ["Manual approval", 290],
        ["Pay invoice", 288],
      ];
  const links: [source: string, target: string, count: number][] = after
    ? [
        ["Receive invoice", "Check invoice", 480],
        ["Check invoice", "Check invoice", 24],
        ["Check invoice", "Auto-approve", 410],
        ["Auto-approve", "Pay invoice", 410],
        ["Check invoice", "Pay invoice", 66],
        ["Pay invoice", "Archive", 470],
      ]
    : [
        ["Receive invoice", "Check invoice", 300],
        ["Check invoice", "Check invoice", 60],
        ["Check invoice", "Manual approval", 290],
        ["Manual approval", "Check invoice", 96],
        ["Manual approval", "Pay invoice", 194],
        ["Check invoice", "Pay invoice", 94],
      ];
  const hours = (n: number) => n * 3_600_000;
  const duration = (n: number) => ({
    min: hours(n / 4),
    max: hours(n * 4),
    mean: hours(n * 1.2),
    median: hours(n),
    p90: hours(n * 2),
    sum: hours(n * 100),
    trimmedMean: hours(n),
  });
  const first = steps[0]!;
  const last = steps.at(-1)!;
  return {
    activities: steps.map(([id, count]) => ({
      id,
      label: id,
      instances: count,
      cases: Math.min(count, first[1]),
      isStart: id === first[0],
      isEnd: id === last[0],
      duration: duration(after ? 2 : 6),
    })),
    transitions: links.map(([source, target, count]) => ({
      source,
      target,
      count,
      caseCount: count,
      duration: duration(after ? 2 : 6),
      isSelfLoop: source === target,
      isBackEdge: false,
    })),
    startActivities: { [first[0]]: first[1] },
    endActivities: { [last[0]]: last[1] },
    totals: {
      cases: first[1],
      events: steps.reduce((sum, [, count]) => sum + count, 0),
      variants: 4,
    },
  };
}

const invoiceSides = {
  a: { label: "Before", graph: invoiceGraph(false) },
  b: { label: "After", graph: invoiceGraph(true) },
};

/** Where a map stands, from the transform React Flow writes on its viewport. */
function viewports(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(".react-flow__viewport")].map((element) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x: matrix.e, y: matrix.f, zoom: matrix.a };
  });
}

/** Waits until both maps have framed themselves and stand still. */
async function settledViewports(root: HTMLElement) {
  let previous = "";
  let since = 0;
  await waitFor(
    () => {
      // Before the first layout every activity sits at the origin and the map frames that.
      const placed = [...root.querySelectorAll(".react-flow")].every((map) => {
        const nodes = [...map.querySelectorAll<HTMLElement>(".react-flow__node")];
        return new Set(nodes.map((node) => node.style.transform)).size > 1;
      });
      // Timed, because `waitFor` also runs this on every DOM change, not only per interval.
      const now = JSON.stringify(viewports(root));
      if (now !== previous) since = performance.now();
      previous = now;
      expect(placed && performance.now() - since > 500).toBe(true);
    },
    { timeout: 8000 },
  );
  return viewports(root);
}

/** Owns `abstraction` the way a real playbook would, so the shared slider is interactive. */
function Stateful(props: Omit<ProcessCompareProps, "abstraction" | "onAbstractionChange">) {
  const [abstraction, setAbstraction] = useState<AbstractionOptions>(IDENTITY_ABSTRACTION);
  return (
    <ProcessCompare
      {...props}
      abstraction={abstraction}
      onAbstractionChange={(next) => setAbstraction((prev) => ({ ...prev, ...next }))}
    />
  );
}

const meta = {
  title: "Process/ProcessCompare",
  component: ProcessCompare,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Side-by-side or superimposed diff of two process maps — a before/after run, an " +
          "A/B cohort, or any two discovered graphs. Both modes compose the shipped " +
          "`ProcessMap` (twice for `side-by-side`, once over the union for " +
          "`superimposed`) with ONE shared `AbstractionControls` and a `CompareKpiStrip` " +
          "underneath. Superimposed, every activity and transition says whether both runs " +
          "have it or only one does: by glyph, by outline (activities) or line body " +
          "(transitions: plain, hollow, beaded), and in words in its accessible name and the " +
          "table view. What both runs have also prints its change. Side by side, panning or " +
          "zooming one map moves the other (`syncViewports`, on by default).",
      },
    },
  },
  args: {
    a: { label: "Before", graph: beforeGraph, log: beforeLog },
    b: { label: "After", graph: afterGraph, log: afterLog },
    metric: { node: "absolute_case", edge: "absolute" },
  },
  render: (args) => (
    <div className="h-[42rem] w-full bg-background p-4">
      <Stateful {...args} />
    </div>
  ),
} satisfies Meta<typeof ProcessCompare>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Two maps that pan and zoom together, one shared abstraction slider above both. */
export const SideBySide: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
        "Before",
        "After",
      ]),
    );
    // One shared control, not one per side.
    expect(canvas.getAllByRole("group", { name: "Abstraction" })).toHaveLength(1);
    const start = await settledViewports(canvasElement);

    await step("A zoom button moves the other map and keeps the focus", async () => {
      const zoomIn = canvas.getAllByRole("button", { name: "Zoom in" })[0]!;
      zoomIn.focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => {
        const next = viewports(canvasElement);
        expect(next[0]!.zoom).toBeGreaterThan(start[0]!.zoom);
        expect(next[1]!.zoom / start[1]!.zoom).toBeCloseTo(next[0]!.zoom / start[0]!.zoom, 3);
      });
      expect(zoomIn).toHaveFocus();
    });

    await step("The wheel on the second map moves the first", async () => {
      const before = viewports(canvasElement);
      const pane = canvasElement.querySelectorAll(".react-flow__pane")[1]!;
      const box = pane.getBoundingClientRect();
      pane.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: 120,
          clientX: box.left + 40,
          clientY: box.top + 200,
        }),
      );
      await waitFor(() => expect(viewports(canvasElement)[1]!.zoom).toBeLessThan(before[1]!.zoom));
      const next = viewports(canvasElement);
      expect(next[0]!.zoom / before[0]!.zoom).toBeCloseTo(next[1]!.zoom / before[1]!.zoom, 3);
    });

    await step("One slider re-abstracts both maps", async () => {
      const counts = () =>
        [...canvasElement.querySelectorAll('[data-slot="compare-side"]')].map(
          (side) => side.querySelectorAll(".react-flow__node").length,
        );
      const all = counts();
      canvas.getByRole("slider", { name: "Activities" }).focus();
      await userEvent.keyboard("{PageDown}{PageDown}{PageDown}{PageDown}{PageDown}");
      await waitFor(() => {
        const [a, b] = counts();
        expect(a).toBeLessThan(all[0]!);
        expect(b).toBeLessThan(all[1]!);
      });
    });
  },
};

/**
 * One map over both runs. Every activity and transition is marked as common, only before or
 * only after, and what both runs have prints its change.
 */
export const Superimposed: Story = {
  args: { ...invoiceSides, layoutEngine: "elk", mode: "superimposed" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const legend = canvas.getByRole("group", { name: "Comparison" });
    for (const word of ["common", "Before only", "After only"]) {
      expect(within(legend).getByText(word)).toBeInTheDocument();
    }

    const node = (id: string) =>
      canvasElement.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
    for (const [id, state, glyph] of [
      ["Check invoice", "common", "check"],
      ["Manual approval", "aOnly", "diamond-hollow"],
      ["Auto-approve", "bOnly", "diamond-filled"],
    ] as const) {
      await waitFor(() => expect(node(id)).toHaveAttribute("data-diff-state", state));
      expect(node(id).querySelector(`[data-glyph="${glyph}"]`)).not.toBeNull();
    }
    // The map needs a box of its own: a collapsed canvas still has every node in the DOM.
    expect(canvasElement.querySelector(".react-flow")!.clientHeight).toBeGreaterThan(300);
    await waitFor(() => {
      const lines = [...canvasElement.querySelectorAll("[data-line]")].map((edge) =>
        edge.getAttribute("data-line"),
      );
      expect(new Set(lines).size).toBe(3);
    });
    expect(
      canvas.getByRole("button", {
        name: /^Transition from Receive invoice to Check invoice.*, common, \+60% compared with Before$/,
      }),
    ).toBeInTheDocument();
  },
};

/**
 * The default layout on a discovered log. It reserves no room for labels, so one may reach over
 * the edge of a card; it then lies on top, and its state mark and number stay readable.
 */
export const SuperimposedDefaultLayout: Story = {
  args: { mode: "superimposed" },
  play: async ({ canvasElement }) => {
    await settledViewports(canvasElement);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Fit view" }));
    const pills = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="edge-label-pill"]')];
    expect(pills.length).toBeGreaterThan(10);
    await waitFor(() => {
      const covered = pills.filter((pill) => {
        const { left, right, top, height } = pill.getBoundingClientRect();
        return [left + 4, right - 4].some(
          (x) => !pill.contains(document.elementFromPoint(x, top + height / 2)),
        );
      });
      expect(covered.map((pill) => pill.textContent)).toEqual([]);
    });
  },
};

/** The same pair in a narrow panel on a wide screen: the two maps stack. */
export const NarrowPanel: Story = {
  args: { ...invoiceSides, layoutEngine: "elk" },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const [first, second] = [...canvasElement.querySelectorAll('[data-slot="compare-side"]')];
    expect(second!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      first!.getBoundingClientRect().bottom,
    );
  },
};

/** The same pair side by side. The table view switches both sides at once. */
export const BeforeAfter: Story = {
  args: { ...invoiceSides, layoutEngine: "elk" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tableView = canvas.getByRole("switch", { name: "Table view" });
    await userEvent.click(tableView);
    await waitFor(() => expect(canvas.getAllByRole("table")).toHaveLength(4));
    await userEvent.click(tableView);
    await waitFor(() => expect(canvas.queryAllByRole("table")).toHaveLength(0));
  },
};

/** Two graphs that share no activity at all — every entry reads A-only or B-only. */
export const NoOverlap: Story = {
  args: {
    a: { label: "Before", graph: tinyGraph("OnlyBefore") },
    b: { label: "After", graph: tinyGraph("OnlyAfter") },
    mode: "superimposed",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText("Before only")).toBeInTheDocument());
    expect(canvas.getByText("After only")).toBeInTheDocument();
    const tableView = canvas.getByRole("switch", { name: "Table view" });
    await userEvent.click(tableView);
    const activityTable = canvas.getAllByRole("table")[0]!;
    const rowText = within(activityTable)
      .getAllByRole("row")
      .map((row) => row.textContent ?? "");
    expect(rowText.some((text) => text.includes("common"))).toBe(false);
    await userEvent.click(tableView);
  },
};

/** Neither side has a graph yet — every map's own loading panel, one shared control shell. */
export const Loading: Story = {
  args: {
    a: { label: "Before", graph: undefined },
    b: { label: "After", graph: undefined },
    loading: true,
  },
};

/** Two graphs with no activities — an abstraction that hid everything, or two empty logs. */
export const Empty: Story = {
  args: {
    a: {
      label: "Before",
      graph: {
        activities: [],
        transitions: [],
        startActivities: {},
        endActivities: {},
        totals: { cases: 0, events: 0, variants: 0 },
      },
    },
    b: {
      label: "After",
      graph: {
        activities: [],
        transitions: [],
        startActivities: {},
        endActivities: {},
        totals: { cases: 0, events: 0, variants: 0 },
      },
    },
  },
};
