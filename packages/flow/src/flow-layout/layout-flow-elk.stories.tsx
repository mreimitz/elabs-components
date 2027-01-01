import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import "@xyflow/react/dist/style.css";
import { applyNodeChanges, type Edge } from "@xyflow/react";
import { expect, waitFor } from "storybook/test";
import { CanvasShell } from "../canvas-shell";
import { FlowNode, type BrandFlowNode } from "../flow-node";
import { FlowSelfLoopEdge } from "../flow-self-loop-edge";
import { FlowWeightedEdge } from "../flow-weighted-edge";
import { edgePaths, endpointsOffHandles, labelsOverNodes, waitForSettledCanvas } from "../testing";
import { ZoomControls } from "../zoom-controls";
import { pinBackbone } from "./backbone";
import {
  layoutFlowElk,
  type FlowLayoutElkOptions,
  type FlowLayoutElkResult,
} from "./layout-flow-elk";

const nodeTypes = { brand: FlowNode };
const edgeTypes = { weighted: FlowWeightedEdge, "self-loop": FlowSelfLoopEdge };

/** A small order-to-cash process with a skip path, a rework loop and a repeated step. */
const processNodes: BrandFlowNode[] = [
  { id: "start", title: "Order received", emphasis: "featured" as const },
  { id: "check", title: "Check credit" },
  { id: "info", title: "Request info" },
  { id: "approve", title: "Approve order" },
  { id: "ship", title: "Ship goods" },
  { id: "invoice", title: "Send invoice", tone: "success" as const },
].map(({ id, title, tone, emphasis }) => ({
  id,
  type: "brand",
  position: { x: 0, y: 0 },
  data: { kind: "Activity", title, ...(tone ? { tone } : {}), ...(emphasis ? { emphasis } : {}) },
}));

const processEdges: Edge[] = (
  [
    ["start", "check", 240],
    ["check", "approve", 180],
    ["approve", "ship", 205],
    ["ship", "invoice", 205],
    ["start", "approve", 25],
    ["check", "info", 42],
    ["info", "check", 42],
    ["ship", "ship", 17],
  ] as const
).map(([source, target, count]) => ({
  id: `${source}-${target}`,
  source,
  target,
  type: source === target ? "self-loop" : "weighted",
  data: { weight: count, label: String(count) },
}));

/** Room for a three-digit count. */
const edgeLabelSize = { width: 48, height: 24 };

/** Draw every edge along the route ELK computed, and the ones running backwards dashed. */
function toRoutedEdges({ edges, edgeRoutes, backEdges }: FlowLayoutElkResult<BrandFlowNode, Edge>) {
  return edges.map((edge) => ({
    ...edge,
    data: {
      ...edge.data,
      route: edgeRoutes[edge.id],
      ...(backEdges.includes(edge.id) ? { variant: "back" } : {}),
    },
  }));
}

type Options = Omit<FlowLayoutElkOptions, "backbone"> & { pinTopVariant?: boolean };

function ElkLayoutDemo({ pinTopVariant, ...options }: Options) {
  const [result, setResult] = useState<FlowLayoutElkResult<BrandFlowNode, Edge> | null>(null);

  useEffect(() => {
    let current = true;
    const backbone = pinTopVariant
      ? pinBackbone(processNodes, processEdges, ["start", "check", "approve", "ship", "invoice"])
      : undefined;
    void layoutFlowElk(processNodes, processEdges, {
      edgeLabelSize,
      ...options,
      ...(backbone ? { backbone } : {}),
    }).then((next) => {
      if (current) setResult(next);
    });
    return () => {
      current = false;
    };
    // The story's args never change after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- args are static per story
  }, []);

  return (
    <div className="flex h-[500px] flex-col gap-2 p-4">
      <p role="status" aria-live="polite" className="text-caption text-muted-foreground">
        {result ? `Laid out by ${result.engine}` : "Laying out…"}
      </p>
      <div className="min-h-0 flex-1" data-engine={result?.engine}>
        {result ? (
          <CanvasShell
            nodes={result.nodes}
            edges={toRoutedEdges(result)}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={(changes) =>
              setResult(
                (current) =>
                  current && { ...current, nodes: applyNodeChanges(changes, current.nodes) },
              )
            }
            fitView
          >
            <ZoomControls />
          </CanvasShell>
        ) : null}
      </div>
    </div>
  );
}

const meta = {
  title: "Flow/FlowLayoutElk",
  component: ElkLayoutDemo,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "`layoutFlowElk` lays a graph out with ELK’s layered algorithm — same result " +
          "shape as `layoutFlow`, plus the engine that answered and the route of every edge. " +
          "Put `edgeRoutes[edge.id]` in the edge’s `data.route` and `FlowWeightedEdge` or " +
          "`FlowSelfLoopEdge` draws it; an edge whose node is dragged away goes back to its " +
          "usual path. elkjs is an optional peer loaded with `import()` on first call and " +
          "run on the calling thread. To keep a large layout off the main thread, pass a " +
          "`loadEngine` that starts your own web worker. Without elkjs the call falls back " +
          "to dagre with a development-only warning.",
      },
    },
  },
} satisfies Meta<typeof ElkLayoutDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** ELK, left to right: every edge follows ELK’s orthogonal route. */
export const ElkLayout: Story = {
  args: { direction: "LR", edgeRouting: "orthogonal" },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-engine="elk"]')).toBeTruthy(), {
      timeout: 10_000,
    });
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".react-flow__node")).toHaveLength(processNodes.length),
    );
    await waitForSettledCanvas(canvasElement);
    const forward = edgePaths(canvasElement, "flow-weighted-edge");
    const loops = edgePaths(canvasElement, "flow-self-loop-edge");
    await expect(forward).toHaveLength(processEdges.length - 1);
    await expect(loops).toHaveLength(1);
    for (const path of [...forward, ...loops]) expect(path.getAttribute("d")).not.toContain("C");
    expect(endpointsOffHandles(canvasElement, "flow-weighted-edge")).toEqual([]);
    expect(endpointsOffHandles(canvasElement, "flow-self-loop-edge")).toEqual([]);
    expect(labelsOverNodes(canvasElement)).toEqual([]);
  },
};

/** ELK’s splines: the same routes around the nodes, drawn as curves. */
export const Splines: Story = {
  args: { direction: "LR", edgeRouting: "splines" },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-engine="elk"]')).toBeTruthy(), {
      timeout: 10_000,
    });
    await waitForSettledCanvas(canvasElement);
    expect(endpointsOffHandles(canvasElement, "flow-weighted-edge")).toEqual([]);
  },
};

/** The most frequent variant pinned to one straight row with `pinBackbone`. */
export const Backbone: Story = {
  args: { direction: "LR", pinTopVariant: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-engine="elk"]')).toBeTruthy(), {
      timeout: 10_000,
    });
  },
};

/**
 * elkjs unavailable: the engine loader rejects the way a missing optional peer does, and
 * the graph is laid out by dagre instead — a console warning in development, never a crash.
 */
export const DagreFallback: Story = {
  args: {
    direction: "LR",
    loadEngine: () => Promise.reject(new Error("Cannot find module 'elkjs'")),
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-engine="dagre"]')).toBeTruthy());
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".react-flow__node")).toHaveLength(processNodes.length),
    );
  },
};
