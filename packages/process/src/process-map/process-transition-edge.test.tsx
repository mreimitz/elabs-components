import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// @xyflow/react requires real layout/measurement (React Flow renders no edges
// under jsdom at all — confirmed empirically: the full `<ProcessMap>` canvas
// leaves `.react-flow__edges`/`.react-flow__edgelabel-renderer` both empty even
// with the DOMMatrixReadOnly polyfill in place, because edge geometry depends on
// a real `ResizeObserver` measurement pass jsdom never runs). So this file tests
// `ProcessTransitionEdge` STANDALONE, the pattern its own context module
// documents as intentional (`process-map-context.ts`: "so `ProcessActivityNode`
// and `ProcessTransitionEdge` render correctly outside a `ProcessMap`"), mocking
// only the `@xyflow/react` primitives its `FlowWeightedEdge`/`FlowEdgePath`
// delegates need — the same shape `flow-weighted-edge.test.tsx` already uses.
//
// `vi.mock`'s factory is hoisted above every import — `vi.hoisted` is the escape
// hatch so the mock fns themselves survive the hoist without a TDZ ReferenceError.
const { edgesBox } = vi.hoisted(() => ({ edgesBox: { current: [] as unknown[] } }));

vi.mock("@xyflow/react", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a vi.mock factory is hoisted above imports; a lazy require avoids the TDZ a top-level import would hit
  const React = require("react");
  return {
    BaseEdge: ({
      id,
      path,
      style,
      className,
      markerStart: _markerStart,
      interactionWidth: _interactionWidth,
      ...rest
    }: {
      id: string;
      path: string;
      style?: React.CSSProperties;
      className?: string;
      markerStart?: string;
      interactionWidth?: number;
      [key: string]: unknown;
    }) =>
      React.createElement("svg", { "data-testid": "base-edge" }, [
        React.createElement("path", { key: "p", d: path, id, style, className, ...rest }),
      ]),
    // Real EdgeLabelRenderer portals into a fixed container; a passthrough is
    // enough here since we only assert the rendered pill's own attributes.
    EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) => children,
    getBezierPath: ({
      sourceX,
      sourceY,
      targetX,
      targetY,
    }: {
      sourceX: number;
      sourceY: number;
      targetX: number;
      targetY: number;
    }) => [
      `M${sourceX},${sourceY} C${targetX},${targetY}`,
      (sourceX + targetX) / 2,
      (sourceY + targetY) / 2,
    ],
    getSmoothStepPath: ({
      sourceX,
      sourceY,
      targetX,
      targetY,
    }: {
      sourceX: number;
      sourceY: number;
      targetX: number;
      targetY: number;
    }) => [
      `M${sourceX},${sourceY} L${targetX},${targetY}`,
      (sourceX + targetX) / 2,
      (sourceY + targetY) / 2,
    ],
    useEdges: () => edgesBox.current,
    // `FlowWeightedEdge` reads the laid-out cards to route a back edge's return leg
    // clear of them; nothing here is a back edge, so an empty canvas is enough.
    useNodes: () => [],
    // `FlowWeightedEdge` reads nodes through `useStore(selector)` so a forward edge
    // does not re-render on every node change; this map has no measured rects.
    useStore: (selector: (state: { nodes: unknown[] }) => unknown) => selector({ nodes: [] }),
    Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
  };
});

import { layoutFlowElk } from "@elabs-ai/components-flow";
import { ProcessTransitionEdge } from "./process-transition-edge";
import type { ProcessMapEdge, ProcessTransitionEdgeData } from "./map-model";
import type { EdgeProps } from "@xyflow/react";

afterEach(() => {
  cleanup();
  edgesBox.current = [];
});

/** A complete `ProcessTransitionEdgeData` — a plain forward transition, associated. */
const BASE_EDGE_DATA: ProcessTransitionEdgeData = {
  source: "a",
  target: "b",
  weight: 1,
  value: 1,
  valueDomain: [0, 1],
  label: "12×",
  isSelfLoop: false,
  isBackEdge: false,
  selectionState: "associated",
};

/** Minimal EdgeProps factory for ProcessTransitionEdge — a plain forward transition. */
function makeEdgeProps(
  overrides: Partial<EdgeProps<ProcessMapEdge>> = {},
): EdgeProps<ProcessMapEdge> {
  return {
    id: "a->b",
    type: "process-transition",
    source: "a",
    target: "b",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 100,
    sourcePosition: "bottom" as EdgeProps["sourcePosition"],
    targetPosition: "top" as EdgeProps["targetPosition"],
    selected: false,
    animated: false,
    data: BASE_EDGE_DATA,
    ...overrides,
  };
}

// #351 — the label pill is portalled out from under this edge's `<g>` by
// `EdgeLabelRenderer`, so a whole-subtree opacity (the treatment every OTHER
// ghosted mark gets) never reaches it. `ProcessTransitionEdge` instead reaches
// the pill explicitly, by DATA (`labelProps`), with a non-opacity treatment —
// this locks that the data actually lands on the rendered pill, not just that
// the edge's own `<g>` opacity changes (which `process-map.test.tsx`'s sibling
// lock already covers for the node).
describe("ProcessTransitionEdge — reaches an excluded edge's label pill by data (#351)", () => {
  it("stamps the ghost frame (dashed border + data-selection) on the pill when excluded", () => {
    render(
      <ProcessTransitionEdge
        {...makeEdgeProps({ data: { ...BASE_EDGE_DATA, selectionState: "excluded" } })}
      />,
    );
    const pill = screen.getByRole("button", { name: "12×" });
    expect(pill.className).toMatch(/\bborder-dashed\b/);
    expect(pill).toHaveAttribute("data-selection", "excluded");
    // The pill's own text is untouched — no opacity, inline or via class — so it
    // never drops below the 4.5:1 rung the ghosted node's title also keeps.
    expect(pill.style.opacity).toBe("");
    expect(pill.className).not.toMatch(/\bopacity-/);
  });

  it("does not stamp the ghost frame when the transition is not excluded", () => {
    render(<ProcessTransitionEdge {...makeEdgeProps()} />);
    const pill = screen.getByRole("button", { name: "12×" });
    expect(pill.className).not.toMatch(/\bborder-dashed\b/);
    expect(pill).not.toHaveAttribute("data-selection");
  });
});

// #354 — the focused element (this pill) and the named element (React Flow's own edge
// `<g>`, which `data.ariaLabel` also reaches via the top-level `edge.ariaLabel` React Flow
// itself reads — see `map-model.ts`) must be the SAME element. `data.ariaLabel` is the
// channel; this locks that it actually lands on the rendered pill's accessible name,
// merged with (never replacing) the excluded-state fields #351 already locks above.
describe("ProcessTransitionEdge — folds data.ariaLabel onto the pill's accessible name (#354)", () => {
  it("uses data.ariaLabel as the pill's accessible name instead of the bare printed label", () => {
    render(
      <ProcessTransitionEdge
        {...makeEdgeProps({
          data: {
            ...BASE_EDGE_DATA,
            ariaLabel: "Transition from a to b, Transitions 12",
          },
        })}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Transition from a to b, Transitions 12" }),
    ).toBeInTheDocument();
  });

  it("merges data.ariaLabel with the excluded-state ghost frame rather than replacing it", () => {
    render(
      <ProcessTransitionEdge
        {...makeEdgeProps({
          data: {
            ...BASE_EDGE_DATA,
            selectionState: "excluded",
            ariaLabel: "Transition from a to b, Transitions 12, excluded",
          },
        })}
      />,
    );
    const pill = screen.getByRole("button", {
      name: "Transition from a to b, Transitions 12, excluded",
    });
    expect(pill.className).toMatch(/\bborder-dashed\b/);
    expect(pill).toHaveAttribute("data-selection", "excluded");
  });

  it("falls back to the pill's own computed name when data carries no ariaLabel", () => {
    render(<ProcessTransitionEdge {...makeEdgeProps()} />);
    expect(screen.getByRole("button", { name: "12×" })).toBeInTheDocument();
  });
});

describe("ProcessTransitionEdge — a route from ELK (#218)", () => {
  it("draws exactly the corners ELK returned, and its curve without them", async () => {
    const nodes = ["a", "b", "c"].map((id) => ({ id, position: { x: 0, y: 0 }, data: {} }));
    const edges = [
      { id: "a->b", source: "a", target: "b" },
      { id: "a->c", source: "a", target: "c" },
    ];
    const { edgeRoutes } = await layoutFlowElk(nodes, edges, {
      direction: "LR",
      edgeRouting: "orthogonal",
    });
    const bent = edges.find((edge) => edgeRoutes[edge.id]!.points.length > 2)!;
    const route = edgeRoutes[bent.id]!;
    const start = route.points[0]!;
    const end = route.points.at(-1)!;
    const props = {
      id: bent.id,
      sourceX: start.x,
      sourceY: start.y,
      targetX: end.x,
      targetY: end.y,
    };
    const d = () => screen.getByTestId("base-edge").querySelector("path")!.getAttribute("d")!;

    const { rerender } = render(
      <ProcessTransitionEdge
        {...makeEdgeProps({ ...props, data: { ...BASE_EDGE_DATA, route } })}
      />,
    );
    // Each rounded corner is a `Q` whose control point is the corner itself.
    const corners = [...d().matchAll(/Q([-\d.]+),([-\d.]+)/g)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));
    expect(corners).toEqual(route.points.slice(1, -1));

    rerender(<ProcessTransitionEdge {...makeEdgeProps({ ...props, data: BASE_EDGE_DATA })} />);
    expect(d()).toContain("C");
  });
});

describe("ProcessTransitionEdge — a comparison (#211)", () => {
  const edge = (
    state: "common" | "aOnly" | "bOnly",
    data: Partial<ProcessTransitionEdgeData> = {},
  ) =>
    makeEdgeProps({
      data: {
        ...BASE_EDGE_DATA,
        diff: {
          state,
          word: state,
          name: state,
          ...(state === "common" ? { changeText: "+180%" } : {}),
        },
        ariaLabel: `Transition from a to b, ${state}`,
        ...data,
      },
    });
  const paths = () => screen.getAllByTestId("base-edge").map((svg) => svg.querySelector("path")!);

  it("gives each state its own line body and pill glyph, with the words in the name", () => {
    const seen = (["common", "aOnly", "bOnly"] as const).map((state) => {
      const { container, unmount } = render(<ProcessTransitionEdge {...edge(state)} />);
      const pill = screen.getByRole("button", { name: `Transition from a to b, ${state}` });
      const wrapper = container.querySelector('[data-slot="process-transition-edge"]')!;
      const result = {
        state: wrapper.getAttribute("data-diff-state"),
        line: wrapper.getAttribute("data-line"),
        glyph: /content-\['(.)'\]/.exec(pill.className)?.[1],
        passes: paths().length,
        dash: paths()[0]!.style.strokeDasharray,
      };
      unmount();
      return result;
    });
    expect(seen).toEqual([
      { state: "common", line: "plain", glyph: "✓", passes: 1, dash: "" },
      { state: "aOnly", line: "hollow", glyph: "◇", passes: 2, dash: "" },
      { state: "bOnly", line: "beaded", glyph: "◆", passes: 2, dash: "" },
    ]);
  });

  it("keeps a back edge dashed underneath, and hides the second pass from assistive technology", () => {
    const { container } = render(
      <ProcessTransitionEdge {...edge("aOnly", { isBackEdge: true })} />,
    );
    const [line, body] = paths();
    expect(line!.style.strokeDasharray).toBe("6 4");
    expect(body!.style.strokeDasharray).toBe("none");
    expect(body!.getAttribute("d")).toBe(line!.getAttribute("d"));
    expect(container.querySelector('[data-slot="process-transition-edge-body"]')).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("prints the change beside the count", () => {
    render(<ProcessTransitionEdge {...edge("common")} />);
    expect(screen.getByRole("button")).toHaveTextContent("12×+180%");
  });

  it("draws both passes of a one-sided edge along the route ELK computed", () => {
    const route = {
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 50 },
        { x: 100, y: 50 },
        { x: 100, y: 100 },
      ],
    };
    const shape = () => paths().map((path) => path.getAttribute("d"));
    const { unmount } = render(<ProcessTransitionEdge {...edge("aOnly")} />);
    const [curve] = shape();
    unmount();
    render(<ProcessTransitionEdge {...edge("aOnly", { route })} />);
    const [line, body] = shape();
    expect(body).toBe(line);
    expect(line).not.toBe(curve);
  });

  it("draws one plain pass without a comparison", () => {
    const { container } = render(<ProcessTransitionEdge {...makeEdgeProps()} />);
    expect(paths()).toHaveLength(1);
    expect(container.querySelector("[data-diff-state]")).toBeNull();
  });
});
