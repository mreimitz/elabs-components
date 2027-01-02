import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FlowNode, type BrandFlowNode } from "../flow-node/flow-node";
import {
  FlowWeightedEdge,
  type BrandFlowWeightedEdge,
} from "../flow-weighted-edge/flow-weighted-edge";
import { DEFAULT_EDGE_WIDTH_RANGE } from "../flow-weighted-edge/weight-scale";
import { CanvasShell } from "./canvas-shell";

/*
 * Issue 377 lock, on the REAL React Flow engine: every other edge test in this package
 * mocks it. React Flow drops the edges of a node it could not measure without an error, so
 * only an assertion on a drawn edge notices. If this fails with no edges at all, look at
 * the layout stand-ins in `vitest.setup.ts` first.
 */
afterEach(cleanup);

const nodes: BrandFlowNode[] = [
  { id: "a", type: "brand", position: { x: 0, y: 0 }, data: { title: "Ingest" } },
  { id: "b", type: "brand", position: { x: 0, y: 200 }, data: { title: "Clean" } },
  { id: "c", type: "brand", position: { x: 0, y: 400 }, data: { title: "Publish" } },
];
const edges: BrandFlowWeightedEdge[] = [
  { id: "a-b", source: "a", target: "b", type: "weighted", data: { weight: 1, label: "1×" } },
  { id: "b-c", source: "b", target: "c", type: "weighted", data: { weight: 9, label: "9×" } },
];

it("draws weighted edges between measured nodes, with their width and label", async () => {
  const { container, findByText } = render(
    <CanvasShell
      nodes={nodes}
      edges={edges}
      nodeTypes={{ brand: FlowNode }}
      edgeTypes={{ weighted: FlowWeightedEdge }}
    />,
  );

  await waitFor(() =>
    expect(container.querySelectorAll(".react-flow__edge-path")).toHaveLength(edges.length),
  );
  const width = (id: string) =>
    Number(
      container.querySelector<SVGPathElement>(
        `.react-flow__edge[data-id="${id}"] .react-flow__edge-path`,
      )!.style.strokeWidth,
    );
  expect([width("a-b"), width("b-c")]).toEqual(DEFAULT_EDGE_WIDTH_RANGE);
  expect(await findByText("9×")).toBeInTheDocument();
});
