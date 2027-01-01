/**
 * structured-spec.ts — reads the specs made of connections (`sankey`,
 * `network`, `tree` — #681): finds what is wrong with one, and turns a sound
 * one into the data shape its container takes.
 *
 * `validateChartSpec` and `AutoChart` share {@link structuredSpecIssue}, so a
 * spec that validates is a spec that draws. It matters more here than for a
 * flat spec: d3-sankey throws on a missing node and on a loop, and a tree
 * whose parents form a loop has no root to start from.
 *
 * Every walk is a loop over arrays, never recursion, and visits each node and
 * link a fixed number of times — a graph from an agent may be any size, and
 * may be circular.
 *
 * Pure: no React, no chart engine (`../test/contract.ts` depends on that).
 */
import type { SpecIssue } from "@elabs-ai/components-ui/definition";

import { itemLabels } from "../charts/chart-x-value-utils";
import type { NetworkLayout } from "../charts/network/network-types";
import type { SankeyChartSpec, StructuredChartSpec, TreeChartSpec } from "./chart-spec";

const NETWORK_LAYOUTS = ["force", "circular", "arc"] as const satisfies readonly NetworkLayout[];

/**
 * The largest spec that is drawn. A layout runs in one go on the page's own
 * thread, so past these sizes a chart would freeze it, and nobody could read
 * the picture anyway. Chosen from measurements in Chromium on a fast laptop so
 * that laying out and drawing the largest one blocks the page for less than
 * about 200 ms. A force layout is by far the slowest, so it has its own limit.
 *
 * `depth` counts the levels of a tree, its root included.
 */
export const STRUCTURED_SPEC_LIMITS = {
  sankey: { nodes: 200, links: 400 },
  network: {
    force: { nodes: 100, links: 300 },
    circular: { nodes: 500, links: 1000 },
    arc: { nodes: 500, links: 1000 },
  },
  tree: { rows: 1000, depth: 200 },
} as const;

/** How many names a loop is spelled out with before it is cut short. */
const MAX_LOOP_NAMES = 8;

type Entry = Record<string, unknown>;

function isEntry(value: unknown): value is Entry {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function issue(path: string, code: string, message: string): SpecIssue {
  return { path, code, message };
}

function isWeight(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** `a → b → c → a`, cut short for a loop nobody would read to the end of. */
function describeLoop(names: readonly string[]): string {
  const shown = names.slice(0, MAX_LOOP_NAMES).map((name) => `"${name}"`);
  if (names.length > MAX_LOOP_NAMES) shown.push(`… (${names.length} in all)`);
  return [...shown, `"${names[0]}"`].join(" → ");
}

/**
 * The first problem that would stop `spec` from being drawn, or `null`.
 * Takes the fields as unknown: the spec may be any JSON that named the type.
 */
export function structuredSpecIssue(spec: StructuredChartSpec): SpecIssue | null {
  const fields = spec as unknown as Entry;
  // Size first: it is the one check that costs nothing on a huge spec.
  return (
    sizeIssue(spec.type, fields) ??
    (spec.type === "tree" ? treeIssue(fields) : graphIssue(spec.type, fields))
  );
}

function tooLarge(path: string, kind: string, limit: number, what: string, got: number): SpecIssue {
  return issue(
    path,
    "too-large",
    `a ${kind} spec draws at most ${limit} ${what} — got ${got}; group or filter them first`,
  );
}

function sizeIssue(type: StructuredChartSpec["type"], fields: Entry): SpecIssue | null {
  const over = (path: string, what: string, limit: number, kind = `"${type}"`) => {
    const list = fields[path];
    return Array.isArray(list) && list.length > limit
      ? tooLarge(path, kind, limit, what, list.length)
      : null;
  };
  if (type === "tree") return over("data", "rows", STRUCTURED_SPEC_LIMITS.tree.rows);
  if (type === "sankey") {
    const { nodes, links } = STRUCTURED_SPEC_LIMITS.sankey;
    return over("nodes", "nodes", nodes) ?? over("links", "links", links);
  }
  // An unknown layout is reported later; until then it has the default's limit.
  const layout = NETWORK_LAYOUTS.find((name) => name === fields.layout) ?? "force";
  const { nodes, links } = STRUCTURED_SPEC_LIMITS.network[layout];
  const kind = `"network" (layout "${layout}")`;
  return over("nodes", "nodes", nodes, kind) ?? over("links", "links", links, kind);
}

/**
 * True while the part of a spec that carries the drawing is absent or empty: an
 * agent is still writing it, or there is nothing to show. Not a mistake.
 */
export function isStructuredSpecEmpty(spec: StructuredChartSpec): boolean {
  const { nodes, links, data, idKey, parentKey } = spec as unknown as Entry;
  const empty = (value: unknown) => !Array.isArray(value) || value.length === 0;
  if (spec.type === "tree") {
    return empty(data) || idKey === undefined || parentKey === undefined;
  }
  // A network of unconnected things is a picture; a sankey with no flow is not.
  return empty(nodes) || (spec.type === "sankey" ? empty(links) : !Array.isArray(links));
}

// ── Nodes and links ──────────────────────────────────────────────────────────

function graphIssue(type: "sankey" | "network", fields: Entry): SpecIssue | null {
  const { nodes, links } = fields;
  if (!Array.isArray(nodes)) {
    return issue("nodes", "wrong-type", `a "${type}" spec needs "nodes", an array of { id }`);
  }
  if (!Array.isArray(links)) {
    return issue(
      "links",
      "wrong-type",
      `a "${type}" spec needs "links", an array of { source, target }`,
    );
  }

  const ids = new Set<string>();
  for (const [i, node] of nodes.entries()) {
    const path = `nodes[${i}]`;
    if (!isEntry(node)) return issue(path, "wrong-type", "every node must be an object");
    if (typeof node.id !== "string" || node.id === "") {
      return issue(`${path}.id`, "missing-id", `every node needs an "id" (text, not empty)`);
    }
    if (ids.has(node.id)) {
      return issue(
        `${path}.id`,
        "duplicate-id",
        `two nodes have the id "${node.id}" — a link to it would be ambiguous`,
      );
    }
    ids.add(node.id);
    for (const key of ["label", "group"]) {
      if (node[key] !== undefined && typeof node[key] !== "string") {
        return issue(`${path}.${key}`, "wrong-type", `"${key}" must be text`);
      }
    }
    if (type === "network" && node.value !== undefined && !isWeight(node.value)) {
      return issue(`${path}.value`, "invalid-value", `"value" must be a number, zero or more`);
    }
  }

  let total = 0;
  for (const [i, link] of links.entries()) {
    const path = `links[${i}]`;
    if (!isEntry(link)) return issue(path, "wrong-type", "every link must be an object");
    for (const end of ["source", "target"]) {
      if (!ids.has(link[end] as string)) {
        return issue(
          `${path}.${end}`,
          "missing-node",
          `"${end}" is ${JSON.stringify(link[end])}, which is not the id of any node`,
        );
      }
    }
    // A sankey link IS its value; a network link without one is a plain line.
    if (!isWeight(link.value) && (type === "sankey" || link.value !== undefined)) {
      return issue(`${path}.value`, "invalid-value", `"value" must be a number, zero or more`);
    }
    if (isWeight(link.value)) total += link.value;
  }

  if (type === "network") {
    if (
      fields.layout !== undefined &&
      !(NETWORK_LAYOUTS as readonly unknown[]).includes(fields.layout)
    ) {
      return issue(
        "layout",
        "invalid-value",
        `"layout" must be one of ${NETWORK_LAYOUTS.join(" | ")}`,
      );
    }
    return null;
  }

  if (links.length === 0) return null;
  const loop = findFlowLoop([...ids], links as SankeyChartSpec["links"]);
  if (loop) {
    return issue(
      "links",
      "cycle",
      `a sankey flows one way, but these links form a loop: ${describeLoop(loop)}`,
    );
  }
  if (total === 0) {
    return issue("links", "no-flow", "every link has the value 0, so there is no flow to draw");
  }
  return null;
}

/** The node ids of one loop in flow order, or `null`. Takes nodes away from the sources down. */
function findFlowLoop(ids: readonly string[], links: SankeyChartSpec["links"]): string[] | null {
  const targets = new Map<string, string[]>();
  const incoming = new Map<string, number>();
  for (const { source, target } of links) {
    const list = targets.get(source);
    if (list) list.push(target);
    else targets.set(source, [target]);
    incoming.set(target, (incoming.get(target) ?? 0) + 1);
  }
  const ready = ids.filter((id) => !incoming.has(id));
  const removed = new Set<string>();
  while (ready.length > 0) {
    const id = ready.pop() as string;
    removed.add(id);
    for (const target of targets.get(id) ?? []) {
      const left = (incoming.get(target) ?? 0) - 1;
      incoming.set(target, left);
      if (left === 0) ready.push(target);
    }
  }
  if (removed.size === ids.length) return null;

  // Every node left is fed by another node left, so walking upstream must repeat.
  const feeder = new Map<string, string>();
  for (const { source, target } of links) {
    if (!removed.has(source) && !removed.has(target)) feeder.set(target, source);
  }
  const start = ids.find((id) => !removed.has(id)) as string;
  return loopFrom(start, (id) => feeder.get(id))?.reverse() ?? null;
}

/** Follows `next` from `start`; the ids of the loop it runs into, or `null` at an end. */
function loopFrom(start: string, next: (id: string) => string | undefined): string[] | null {
  const seen = new Map<string, number>();
  const path: string[] = [];
  let id: string | undefined = start;
  while (id !== undefined) {
    const at = seen.get(id);
    if (at !== undefined) return path.slice(at);
    seen.set(id, path.length);
    path.push(id);
    id = next(id);
  }
  return null;
}

/** `SankeyChart`'s own data: nodes by position, links by index. Only for a spec with no issue. */
export function sankeyData(nodes: SankeyChartSpec["nodes"], links: SankeyChartSpec["links"]) {
  const indexOf = new Map(nodes.map((node, i) => [node.id, i]));
  return {
    nodes: nodes.map((node) => ({ name: node.label ?? node.id })),
    links: links.map((link) => ({
      source: indexOf.get(link.source) as number,
      target: indexOf.get(link.target) as number,
      value: link.value,
    })),
  };
}

// ── Rows with a parent column ────────────────────────────────────────────────

/** An id as text, so a parent written `"2"` finds the row numbered `2`. */
function idOf(value: unknown): string | undefined {
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function treeIssue(fields: Entry): SpecIssue | null {
  const { data } = fields;
  if (!Array.isArray(data)) {
    return issue("data", "wrong-type", `a "tree" spec needs "data", an array of rows`);
  }
  for (const key of ["idKey", "parentKey", "labelKey"]) {
    const column = fields[key];
    if (key === "labelKey" && column === undefined) continue;
    if (typeof column !== "string" || column === "") {
      return issue(key, "wrong-type", `"${key}" must name a column in the rows`);
    }
  }
  const badRow = data.findIndex((row) => !isEntry(row));
  if (badRow !== -1) return issue(`data[${badRow}]`, "wrong-type", "every row must be an object");
  if (data.length === 0) return null;

  const rows = data as Entry[];
  for (const key of ["idKey", "parentKey", "labelKey"]) {
    const column = fields[key];
    // A single row is its own root, so it may leave the parent column out.
    if (key === "parentKey" && rows.length === 1) continue;
    if (typeof column === "string" && !rows.some((row) => column in row)) {
      return issue(key, "unknown-column", `"${key}" names a column that no row has`);
    }
  }
  const idKey = fields.idKey as string;
  const parentKey = fields.parentKey as string;

  const rowOf = new Map<string, number>();
  for (const [i, row] of rows.entries()) {
    const id = idOf(row[idKey]);
    if (id === undefined) {
      return issue(`data[${i}].${idKey}`, "missing-id", "every row needs an id (text or a number)");
    }
    if (rowOf.has(id)) {
      return issue(`data[${i}].${idKey}`, "duplicate-id", `two rows have the id "${id}"`);
    }
    rowOf.set(id, i);
    const label = typeof fields.labelKey === "string" ? row[fields.labelKey] : undefined;
    if (typeof label === "object" && label !== null) {
      return issue(
        `data[${i}].${fields.labelKey}`,
        "wrong-type",
        "a label must be text or a number, not an object",
      );
    }
  }

  const parents = new Map<string, string>();
  const roots: number[] = [];
  for (const [id, i] of rowOf) {
    const value = rows[i]?.[parentKey];
    if (isBlank(value)) {
      roots.push(i);
      continue;
    }
    const parent = idOf(value);
    if (parent === undefined || !rowOf.has(parent)) {
      return issue(
        `data[${i}].${parentKey}`,
        "missing-node",
        `the parent is ${JSON.stringify(value)}, which is not the id of any row`,
      );
    }
    parents.set(id, parent);
  }

  const loop = findParentLoop(rowOf.keys(), parents);
  if (loop) {
    return issue(
      `data[${rowOf.get(loop[0] as string)}].${parentKey}`,
      "cycle",
      `these rows are each other's parents, so none is the top: ${describeLoop(loop)}`,
    );
  }
  if (roots.length > 1) {
    return issue(
      `data[${roots[1]}].${parentKey}`,
      "multiple-roots",
      `${roots.length} rows have no parent — a tree has one root; add a row above them`,
    );
  }
  const depth = treeDepth(rowOf.keys(), parents);
  const { depth: deepest } = STRUCTURED_SPEC_LIMITS.tree;
  return depth > deepest ? tooLarge("data", `"tree"`, deepest, "levels", depth) : null;
}

/** How many levels the rows make, root included. Only for parents without a loop. */
function treeDepth(ids: Iterable<string>, parents: ReadonlyMap<string, string>): number {
  const level = new Map<string, number>();
  let deepest = 0;
  for (const start of ids) {
    const chain: string[] = [];
    let id: string | undefined = start;
    while (id !== undefined && !level.has(id)) {
      chain.push(id);
      id = parents.get(id);
    }
    let above = id === undefined ? 0 : (level.get(id) as number);
    for (const below of chain.reverse()) level.set(below, ++above);
    deepest = Math.max(deepest, above);
  }
  return deepest;
}

/** One loop of parents, or `null`. A row known to reach the root is never walked twice. */
function findParentLoop(
  ids: Iterable<string>,
  parents: ReadonlyMap<string, string>,
): string[] | null {
  const settled = new Set<string>();
  for (const start of ids) {
    const visited: string[] = [];
    const loop = loopFrom(start, (id) => {
      visited.push(id);
      const parent = parents.get(id);
      return parent !== undefined && settled.has(parent) ? undefined : parent;
    });
    if (loop) return loop;
    for (const id of visited) settled.add(id);
  }
  return null;
}

/** A nested node, structurally `TreeChart`'s own `TreeNode` (not imported: this file is engine-free). */
export interface StructuredTreeNode {
  id: string;
  name: string;
  children?: StructuredTreeNode[];
  /** The host's own row, handed back on `onDatapointClick`. */
  data: Record<string, unknown>;
}

/** The rows nested under their root, siblings in row order. Only for a spec with no issue. */
export function treeRoot(
  rows: TreeChartSpec["data"],
  keys: Pick<TreeChartSpec, "idKey" | "parentKey" | "labelKey">,
  locale?: string,
): StructuredTreeNode {
  const { idKey, parentKey, labelKey } = keys;
  const nodes = new Map<string, StructuredTreeNode>();
  const label = (row: Entry) => {
    const own = labelKey === undefined ? undefined : row[labelKey];
    return isBlank(own) ? row[idKey] : own;
  };
  const names = itemLabels(rows.map(label), locale);
  for (const [i, row] of rows.entries()) {
    const id = idOf(row[idKey]) as string;
    nodes.set(id, { id, name: names[i] as string, data: row });
  }
  let root: StructuredTreeNode | undefined;
  for (const node of nodes.values()) {
    const parent = nodes.get(idOf(node.data[parentKey]) ?? "");
    if (!parent) root = node;
    else if (parent.children) parent.children.push(node);
    else parent.children = [node];
  }
  return root as StructuredTreeNode;
}
