import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import { layoutFlow } from "./flow-layout";
import { layoutFlowElk } from "./layout-flow-elk";

function chainNodes(): Node[] {
  return ["a", "b", "c"].map((id) => ({
    id,
    type: "brand",
    position: { x: 0, y: 0 },
    data: { title: id.toUpperCase() },
  }));
}

/** RM-044's canonical rework fixture: A → B → C, C loops back to B, and B repeats itself. */
function reworkEdges(): Edge[] {
  return [
    { id: "e-ab", source: "a", target: "b" },
    { id: "e-bc", source: "b", target: "c" },
    { id: "e-cb", source: "c", target: "b" },
    { id: "e-bb", source: "b", target: "b" },
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("layoutFlowElk", () => {
  it("lays the rework fixture out with ELK: no NaN, same node order as dagre", async () => {
    const nodes = chainNodes();
    const edges = reworkEdges();
    const elk = await layoutFlowElk(nodes, edges);
    const dagre = layoutFlow(nodes, edges);

    expect(elk.engine).toBe("elk");
    for (const node of elk.nodes) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
    const order = (list: Node[]) =>
      [...list].sort((p, q) => p.position.y - q.position.y).map((n) => n.id);
    expect(order(elk.nodes)).toEqual(order(dagre.nodes));
    expect(elk.backEdges).toEqual(dagre.backEdges);
    expect(elk.selfLoops).toEqual(["e-bb"]);
    expect(elk.edges).toBe(edges);
  });

  it("classifies the back edge in every direction and moves handles with it", async () => {
    for (const direction of ["TB", "BT", "LR", "RL"] as const) {
      const result = await layoutFlowElk(chainNodes(), reworkEdges(), { direction });
      expect(result.backEdges).toEqual(["e-cb"]);
    }
    const lr = await layoutFlowElk(chainNodes(), reworkEdges(), { direction: "LR" });
    expect(lr.nodes[0]!.sourcePosition).toBe("right");
    expect(lr.nodes[0]!.targetPosition).toBe("left");
  });

  it("reports dagre's back edges when the nodes come in another order than the flow", async () => {
    const [a, b, c] = chainNodes();
    const nodes = [b!, a!, c!];
    const elk = await layoutFlowElk(nodes, reworkEdges());
    expect(elk.backEdges).toEqual(["e-cb"]);
    expect(elk.backEdges).toEqual(layoutFlow(nodes, reworkEdges()).backEdges);
  });

  it("round-trips groups to parentId + relative positions, sizing the group", async () => {
    const nodes: Node[] = [
      { id: "g", type: "group", position: { x: 0, y: 0 }, data: {} },
      ...chainNodes(),
    ];
    const result = await layoutFlowElk(nodes, reworkEdges(), {
      edgeRouting: "orthogonal",
      groups: [{ id: "g", children: ["b", "c"] }],
    });
    const byId = new Map(result.nodes.map((n) => [n.id, n]));
    expect(byId.get("b")!.parentId).toBe("g");
    expect(byId.get("c")!.parentId).toBe("g");
    expect(byId.get("a")!.parentId).toBeUndefined();
    expect(byId.get("g")!.width).toBeGreaterThan(172);
    expect(byId.get("b")!.position.x).toBeGreaterThanOrEqual(0);
  });

  it("falls back to dagre with a warning when the engine cannot load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const nodes = chainNodes();
    const edges = reworkEdges();
    const result = await layoutFlowElk(nodes, edges, {
      loadEngine: () => Promise.reject(new Error("Cannot find module 'elkjs'")),
    });
    expect(result.engine).toBe("dagre");
    expect(result.nodes).toEqual(layoutFlow(nodes, edges).nodes);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("falls back to dagre when ELK itself throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await layoutFlowElk(chainNodes(), reworkEdges(), {
      loadEngine: async () => ({ layout: () => Promise.reject(new Error("bad graph")) }),
    });
    expect(result.engine).toBe("dagre");
  });
});

describe("layoutFlowElk — edgeRoutes", () => {
  const center = (node: Node) => ({ x: node.position.x + 86, y: node.position.y + 20 });

  it("returns an orthogonal route for every edge, from handle dot to handle dot", async () => {
    for (const direction of ["TB", "LR"] as const) {
      const { nodes, edges, edgeRoutes } = await layoutFlowElk(chainNodes(), reworkEdges(), {
        direction,
        edgeRouting: "orthogonal",
      });
      const byId = new Map(nodes.map((node) => [node.id, node]));
      expect(Object.keys(edgeRoutes).sort()).toEqual(edges.map((edge) => edge.id).sort());
      for (const edge of edges) {
        const { points, kind } = edgeRoutes[edge.id]!;
        expect(kind).toBe("orthogonal");
        const source = center(byId.get(edge.source)!);
        const target = center(byId.get(edge.target)!);
        expect(points[0]).toEqual(
          direction === "TB"
            ? { x: source.x, y: source.y + 20 }
            : { x: source.x + 86, y: source.y },
        );
        expect(points.at(-1)).toEqual(
          direction === "TB"
            ? { x: target.x, y: target.y - 20 }
            : { x: target.x - 86, y: target.y },
        );
        for (let i = 1; i < points.length; i += 1) {
          const a = points[i - 1]!;
          const b = points[i]!;
          expect(a.x === b.x || a.y === b.y).toBe(true);
        }
      }
    }
  });

  it("attaches parallel edges at their own offset, each with its own label", async () => {
    const offsets: Record<string, number> = { p: -20, q: 20 };
    const nodes = ["a", "b"].map((id) => ({
      id,
      position: { x: 0, y: 0 },
      data: {},
      measured: { width: 160, height: 80 },
    }));
    const edges = ["p", "q"].map((id) => ({ id, source: "a", target: "b" }));
    const { edgeRoutes, nodes: placed } = await layoutFlowElk(nodes, edges, {
      edgeRouting: "orthogonal",
      edgeLabelSize: { width: 60, height: 24 },
      edgeEndOffset: (edge) => offsets[edge.id]!,
    });
    const at = (id: string) => placed.find((n) => n.id === id)!.position.x + 80;
    for (const id of ["p", "q"]) {
      expect(edgeRoutes[id]!.points[0]!.x).toBeCloseTo(at("a") + offsets[id]!);
      expect(edgeRoutes[id]!.points.at(-1)!.x).toBeCloseTo(at("b") + offsets[id]!);
    }
    expect(Math.abs(edgeRoutes.p!.label!.x - edgeRoutes.q!.label!.x)).toBeGreaterThanOrEqual(60);
  });

  it("gives routes inside a group in absolute coordinates", async () => {
    const nodes: Node[] = [
      { id: "g", type: "group", position: { x: 0, y: 0 }, data: {} },
      ...chainNodes(),
    ];
    const result = await layoutFlowElk(nodes, reworkEdges(), {
      edgeRouting: "orthogonal",
      groups: [{ id: "g", children: ["b", "c"] }],
    });
    const byId = new Map(result.nodes.map((node) => [node.id, node]));
    const group = byId.get("g")!.position;
    const b = center(byId.get("b")!);
    expect(result.edgeRoutes["e-bc"]!.points[0]).toEqual({
      x: group.x + b.x,
      y: group.y + b.y + 20,
    });
  });

  it("keeps the labels it made room for off the nodes and off each other", async () => {
    const size = { width: 60, height: 24 };
    const { nodes, edgeRoutes } = await layoutFlowElk(chainNodes(), reworkEdges(), {
      edgeRouting: "orthogonal",
      edgeLabelSize: size,
    });
    const boxes = [
      ...nodes.map((node) => ({ ...node.position, width: 172, height: 40 })),
      ...Object.values(edgeRoutes).map(({ label }) => ({
        x: label!.x - size.width / 2,
        y: label!.y - size.height / 2,
        ...size,
      })),
    ];
    expect(boxes).toHaveLength(7);
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    });
  });

  it("returns no routes when dagre answered, or when a backbone moved nodes off them", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fallback = await layoutFlowElk(chainNodes(), reworkEdges(), {
      loadEngine: () => Promise.reject(new Error("missing")),
    });
    expect(fallback.edgeRoutes).toEqual({});

    const engine = (bY: number) => async () => ({
      layout: async () => ({
        id: "root",
        children: [
          { id: "a", x: 0, y: 0, width: 172, height: 40 },
          { id: "b", x: 300, y: bY, width: 172, height: 40 },
        ],
        edges: [
          {
            id: "e-ab",
            sources: ["a"],
            targets: ["b"],
            sections: [{ startPoint: { x: 172, y: 20 }, endPoint: { x: 300, y: bY + 20 } }],
          },
        ],
      }),
    });
    const run = (bY: number) =>
      layoutFlowElk(chainNodes(), reworkEdges(), {
        direction: "LR",
        backbone: { nodeIds: ["a", "b"], edgeIds: ["e-ab"] },
        loadEngine: engine(bY),
      });
    expect(Object.keys((await run(0)).edgeRoutes)).toEqual(["e-ab"]);
    expect((await run(30)).edgeRoutes).toEqual({});
  });
});

describe("elkjs lazy boundary (RM-067)", () => {
  const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

  /** Every non-test, non-story source file statically reachable from the package barrel. */
  function staticGraph(entry: string): Set<string> {
    const seen = new Set<string>();
    const queue = [entry];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      const re = /^\s*(?:import|export)\s+(?!type\s)(?:[\s\S]*?\sfrom\s*)?["'](\.[^"']*)["']/gm;
      for (const match of source.matchAll(re)) {
        const base = join(dirname(file), match[1]!);
        const hit = [
          `${base}.ts`,
          `${base}.tsx`,
          join(base, "index.ts"),
          join(base, "index.tsx"),
        ].find((candidate) => {
          try {
            return statSync(candidate).isFile();
          } catch {
            return false;
          }
        });
        if (hit) queue.push(hit);
      }
    }
    return seen;
  }

  it("never imports elkjs statically from anything the barrel reaches", () => {
    const reachable = staticGraph(join(srcDir, "index.ts"));
    expect(reachable.has(join(srcDir, "flow-layout", "layout-flow-elk.ts"))).toBe(true);
    const offenders = [...reachable].filter((file) =>
      /^\s*(?:import|export)\s+(?!type\s)(?:[\s\S]*?\sfrom\s*)?["']elkjs(?:\/[^"']*)?["']/m.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("ships no worker entry the tsup build would not emit", () => {
    // A `new Worker(new URL("./x", import.meta.url))` to an unemitted file breaks some
    // consumer bundlers; off-thread layout is the host's `loadEngine` instead.
    expect(readdirSync(join(srcDir, "flow-layout"))).not.toContain("elk-worker.ts");
    expect(readFileSync(join(srcDir, "flow-layout", "layout-flow-elk.ts"), "utf8")).not.toMatch(
      /new Worker\(new URL\("\.\//,
    );
  });
});
