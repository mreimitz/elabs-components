/**
 * The map's words in another language (#414): the table twin's Role and Shape cells, and the
 * accessible names of the canvas's nodes and edges.
 *
 * React Flow draws no edges under jsdom, so `CanvasShell` is replaced by a probe that keeps
 * the nodes and edges `ProcessMap` hands it. The `Localized` story reads the same names off
 * the real canvas in a browser.
 */
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, useLocale } from "@elabs-ai/components-ui";
import { fromOcel } from "../core/adapters/ocel";
import { discoverObjectCentricGraph } from "../core/discover-object-centric-graph";
import { OCEL_SAMPLE } from "../core/fixtures/ocel-sample";
import type { DurationStats, ProcessGraph, TransitionStats } from "../core/types";
import {
  PROCESS_ACTIVITY_ROLE_MESSAGE_KEYS,
  PROCESS_TRANSITION_SHAPE_MESSAGE_KEYS,
} from "./map-message-keys";
import {
  activityAriaLabel,
  activityRole,
  processEdgeId,
  transitionAriaLabel,
  transitionShape,
  type ProcessActivityNodeData,
  type ProcessMapEdge,
  type ProcessMapNode,
  type ProcessTransitionEdgeData,
} from "./map-model";
import { ProcessMap, type ProcessMapProps } from "./process-map";

const canvas = vi.hoisted(() => ({ nodes: [] as unknown[], edges: [] as unknown[] }));
vi.mock("@elabs-ai/components-flow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@elabs-ai/components-flow")>()),
  CanvasShell: ({ nodes, edges }: { nodes: unknown[]; edges: unknown[] }) => {
    Object.assign(canvas, { nodes, edges });
    return null;
  },
}));

beforeEach(() => Object.assign(canvas, { nodes: [], edges: [] }));
afterEach(cleanup);

// Word order differs from English on purpose ("Von A nach B: Übergang"), which only works
// when each name is one whole message.
const GERMAN = {
  "process.map.roleStartEnd": "Anfang und Schluss",
  "process.map.roleStart": "Anfang",
  "process.map.roleEnd": "Schluss",
  "process.map.roleStep": "Schritt",
  "process.map.shapeSelfLoop": "Schleife",
  "process.map.shapeBackEdge": "Rücksprung",
  "process.map.shapeForward": "Vorwärts",
  "process.map.activityNameStartEnd": "Anfang und Schluss: {activity}",
  "process.map.activityNameStart": "Anfang: {activity}",
  "process.map.activityNameEnd": "Schluss: {activity}",
  "process.map.activityNameStep": "Schritt: {activity}",
  "process.map.transitionNameSelfLoop": "{activity} wiederholt sich",
  "process.map.transitionNameBackEdge": "Von {source} zurück nach {target}",
  "process.map.transitionNameForward": "Von {source} nach {target}: Übergang",
  "process.map.nameMetric": "{metric}: {value}",
  "process.map.nameRework": { one: "{count} Wiederholung", other: "{count} Wiederholungen" },
  "process.map.nameSelected": "ausgewählt",
  "process.map.nameExcluded": "ausgeschlossen",
};
const ENGLISH =
  /start|\bend\b|step|self-loop|back edge|forward|transition from| from | to |repeated|selected|excluded/i;

const duration: DurationStats = {
  min: 0,
  max: 0,
  mean: 0,
  median: 0,
  p90: 0,
  sum: 0,
  trimmedMean: 0,
};
const activity = (id: string, isStart = false, isEnd = false) => ({
  id,
  label: id,
  instances: 9,
  cases: 5,
  isStart,
  isEnd,
  duration,
});
const transition = (source: string, target: string): TransitionStats => ({
  source,
  target,
  count: 4,
  caseCount: 3,
  duration,
  isSelfLoop: source === target,
  isBackEdge: false,
});
/** A → B → C with B repeating and C going back to A; D stands alone. */
const graph: ProcessGraph = {
  activities: [
    activity("A", true),
    activity("B"),
    activity("C", false, true),
    activity("D", true, true),
  ],
  transitions: [
    transition("A", "B"),
    transition("B", "B"),
    transition("B", "C"),
    transition("C", "A"),
  ],
  startActivities: { A: 4, D: 1 },
  endActivities: { C: 4, D: 1 },
  totals: { cases: 5, events: 36, variants: 2 },
};
const metric = { node: "absolute_case", edge: "absolute" } as const;
const rework = {
  selfLoops: 2,
  loops: 2,
  caseReworkRate: 0.6,
  perActivity: { A: { selfLoops: 0, loops: 1 }, B: { selfLoops: 2, loops: 1 } },
};

function renderGerman(props: Partial<ProcessMapProps>) {
  return render(
    <LocaleProvider locale="de-DE" messages={GERMAN}>
      <ProcessMap metric={metric} {...props} />
    </LocaleProvider>,
  );
}
const nodeNames = () =>
  Object.fromEntries((canvas.nodes as ProcessMapNode[]).map((n) => [n.id, n.ariaLabel]));
const edgeNames = () =>
  Object.fromEntries((canvas.edges as ProcessMapEdge[]).map((e) => [e.id, e.ariaLabel]));
const columnText = (table: HTMLElement, index: number) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[index]!.textContent);

describe("ProcessMap — the table twin's Role and Shape cells in another language (#414)", () => {
  it("prints the translated role and shape of every row", () => {
    renderGerman({ graph, tableView: true });
    expect(columnText(screen.getByRole("table", { name: /Activities/ }), 1)).toEqual([
      "Anfang",
      "Schritt",
      "Schluss",
      "Anfang und Schluss",
    ]);
    const shapes = columnText(screen.getByRole("table", { name: /Transitions/ }), 2);
    expect(shapes).toHaveLength(4);
    expect(shapes).toEqual(expect.arrayContaining(["Vorwärts", "Schleife", "Rücksprung"]));
    for (const shape of shapes) expect(shape).not.toMatch(ENGLISH);
  });
});

describe("ProcessMap — canvas accessible names in another language (#414)", () => {
  it("names every node from whole translated messages", () => {
    renderGerman({
      graph,
      rework,
      selectionStates: { activities: { A: "excluded", C: "selected" } },
    });
    expect(nodeNames()).toEqual({
      A: "Anfang: A, Cases: 5, 1 Wiederholung, ausgeschlossen",
      B: "Schritt: B, Cases: 5, 3 Wiederholungen",
      C: "Schluss: C, Cases: 5, ausgewählt",
      D: "Anfang und Schluss: D, Cases: 5",
    });
  });

  it("names every edge from whole translated messages, on the edge and on its pill", () => {
    renderGerman({
      graph,
      selectionStates: { transitions: { [processEdgeId("A", "B")]: "excluded" } },
    });
    const names = edgeNames();
    expect(names[processEdgeId("A", "B")]).toBe(
      "Von A nach B: Übergang, Transitions: 4, ausgeschlossen",
    );
    expect(names[processEdgeId("B", "B")]).toBe("B wiederholt sich, Transitions: 4");
    expect(Object.values(names).filter((name) => name?.includes("zurück"))).toHaveLength(1);
    for (const edge of canvas.edges as ProcessMapEdge[]) {
      expect(edge.ariaLabel).not.toMatch(ENGLISH);
      expect(edge.data?.ariaLabel).toBe(edge.ariaLabel);
    }
  });

  it("keeps the translation when a comparison adds its words", () => {
    renderGerman({
      graph,
      comparison: {
        aLabel: "Vorher",
        bLabel: "Nachher",
        activities: new Map([["B", { state: "bOnly" }]]),
        transitions: new Map([[processEdgeId("A", "B"), { state: "bOnly" }]]),
      },
    });
    expect(nodeNames().B).toMatch(/^Schritt: B, Cases: 5, Nachher/);
    expect(edgeNames()[processEdgeId("A", "B")]).toMatch(/^Von A nach B: Übergang, .*Nachher/);
  });

  it("translates the per-type edges of an object-centric map", () => {
    const parsed = fromOcel(OCEL_SAMPLE);
    if (!parsed.ok) throw new Error("fixture must parse");
    renderGerman({
      objectCentric: discoverObjectCentricGraph(parsed.logs, { objectTypes: parsed.objectTypes }),
    });
    const names = Object.values(edgeNames());
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(name).toMatch(/: Übergang|wiederholt sich|zurück nach/);
      expect(name).not.toMatch(/Transition from|Back edge|Self-loop/);
    }
  });
});

describe("the canonical English stays what the shipped dictionary says (#414)", () => {
  const nodes = [
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ].flatMap(([isStart, isEnd]) =>
    ([0, 1, 5] as const).map(
      (reworkCount) =>
        ({
          title: "Pack",
          metricLabel: "Cases",
          primaryLabel: "12",
          secondaryLabel: "3.4 d",
          isStart,
          isEnd,
          reworkCount,
          selectionState: reworkCount === 1 ? "selected" : "excluded",
        }) as ProcessActivityNodeData,
    ),
  );
  const edges = [
    { isSelfLoop: true, isBackEdge: false },
    { isSelfLoop: false, isBackEdge: true },
    { isSelfLoop: false, isBackEdge: false },
  ].map(
    (shape) =>
      ({
        ...shape,
        source: "Pack",
        target: "Ship",
        label: "7",
        selectionState: "selected",
      }) as ProcessTransitionEdgeData,
  );

  it("reads the same with the default locale's t and with none", () => {
    const { t } = renderHook(() => useLocale()).result.current;
    for (const data of nodes) {
      expect(activityAriaLabel(data, t)).toBe(activityAriaLabel(data));
      expect(t(PROCESS_ACTIVITY_ROLE_MESSAGE_KEYS[activityRole(data)])).toBe(activityRole(data));
    }
    for (const data of edges) {
      expect(transitionAriaLabel(data, "Transitions", t)).toBe(
        transitionAriaLabel(data, "Transitions"),
      );
      expect(t(PROCESS_TRANSITION_SHAPE_MESSAGE_KEYS[transitionShape(data)])).toBe(
        transitionShape(data),
      );
    }
  });

  it("keeps the English wording", () => {
    expect(nodes.filter((_, i) => i % 3 === 2).map((data) => activityAriaLabel(data))).toEqual(
      ["start and end", "start", "end", "step"].map(
        (role) => `Pack — ${role}, Cases 12, 3.4 d, 5 repeated executions, excluded`,
      ),
    );
    expect(activityAriaLabel(nodes[1]!)).toContain("1 repeated execution, selected");
    expect(edges.map((data) => transitionAriaLabel(data, "Transitions"))).toEqual([
      "Self-loop on Pack, Transitions 7, selected",
      "Back edge from Pack to Ship, Transitions 7, selected",
      "Transition from Pack to Ship, Transitions 7, selected",
    ]);
  });
});
