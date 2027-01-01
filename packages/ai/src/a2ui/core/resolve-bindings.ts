/**
 * resolve-bindings.ts — `resolveBindings`: the pass that turns every `binding` of a tree into
 * inline rows before anything renders (#651). The host implements the resolver and owns the
 * query, the permissions and the cache; the library checks what comes back, because a cell is
 * as untrusted as the tree. A component never fetches (D5), and every renderer draws the same
 * resolved tree.
 */
import { A2UI_BINDING_LIMITS, type A2uiBinding, parseA2uiNamedFormat } from "./binding";
import type {
  A2uiBindingRule,
  A2uiCatalogSchema,
  A2uiElement,
  A2uiError,
  A2uiNode,
  A2uiPropValue,
  A2uiSurfaceSpec,
} from "./spec";
import { type A2uiSiteContext, isA2uiElement, validateA2uiSurface } from "./validate";

/** What the resolver is asked: a binding without `format`, which is the block's business. */
export type A2uiBindingQuery = Omit<A2uiBinding, "format">;

/** One cell. It is shown as plain text or a number, never as markup, a link or a node. */
export type A2uiCell = string | number | boolean | null;

export interface A2uiBindingData {
  /** At least the columns asked for; any other is dropped, with its cells. */
  columns: readonly { key: string; label?: string }[];
  /** Rows by column key, in the order of `sort`. A missing cell counts as `null`. */
  rows: readonly Readonly<Record<string, A2uiCell | undefined>>[];
}

/** Implemented by the host. Throw or reject when the data is missing or may not be read. */
export interface A2uiBindingResolver {
  resolve(query: A2uiBindingQuery): Promise<A2uiBindingData> | A2uiBindingData;
}

/** For the host's log. The message may quote a cell, so do not print it on the page. */
export interface A2uiBindingError extends A2uiError {
  /** What the resolver threw. */
  cause?: unknown;
}

export type A2uiResolvedBindings =
  | { ok: true; tree: A2uiSurfaceSpec; errors: [] }
  /**
   * `tree` is `null` when the input did not validate: nothing was asked, and `errors` are the
   * validator's. Otherwise some blocks failed. Each keeps its `binding` in `tree` and has an
   * error with its path; every other block has its rows.
   */
  | { ok: false; tree: A2uiSurfaceSpec | null; errors: A2uiBindingError[] };

export interface A2uiResolveOptions {
  /** As for `validateA2uiSurface`. A table or view it does not list is not asked for. */
  context?: A2uiSiteContext;
}

/** Why a result was refused, in words made here rather than by the host. */
class Refused extends Error {}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** References the pass does not use: a dead link is no reason to hold back a table. */
const OTHER_REFERENCES = new Set(["unknown-page", "unknown-anchor", "unknown-asset"]);

function queryOf({ table, view, columns, sort, limit }: A2uiBinding): A2uiBindingQuery {
  return {
    table,
    ...(view !== undefined ? { view } : {}),
    columns: [...new Set(columns)],
    ...(sort?.length ? { sort: sort.map(({ column, dir }) => ({ column, dir })) } : {}),
    ...(limit !== undefined ? { limit: Math.floor(limit) } : {}),
  };
}

/** A checked result: the labels, and each row's cells by column id. */
interface Data {
  labels: Map<string, string>;
  rows: Map<string, A2uiCell>[];
}

function readCell(value: unknown, where: string): A2uiCell {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Refused(`${where} is no finite number`);
    return value;
  }
  if (typeof value !== "string")
    throw new Refused(`${where} is no text, number, boolean or null; got ${typeof value}`);
  if (value.length > A2UI_BINDING_LIMITS.cell)
    throw new Refused(`${where} is longer than ${A2UI_BINDING_LIMITS.cell} characters`);
  return value;
}

/** Copies out only what was asked for. Nothing of the result itself ends up in the tree. */
function readData(result: unknown, { columns, limit }: A2uiBindingQuery): Data {
  if (!isRecord(result) || !Array.isArray(result.columns) || !Array.isArray(result.rows))
    throw new Refused('the resolver must return { "columns": […], "rows": […] }');
  const labels = new Map<string, string>();
  for (const column of result.columns as unknown[]) {
    if (!isRecord(column) || typeof column.key !== "string" || !columns.includes(column.key))
      continue;
    const { key, label = key } = column;
    if (typeof label !== "string" || label.length > A2UI_BINDING_LIMITS.label)
      throw new Refused(
        `the label of column "${key as string}" is no text of at most ${A2UI_BINDING_LIMITS.label} characters`,
      );
    labels.set(key as string, label);
  }
  const missing = columns.find((column) => !labels.has(column));
  if (missing !== undefined) throw new Refused(`the table has no column "${missing}"`);
  if (limit === undefined && result.rows.length > A2UI_BINDING_LIMITS.rows)
    throw new Refused(
      `${result.rows.length} rows, more than ${A2UI_BINDING_LIMITS.rows}; set a "limit"`,
    );
  const rows = Array.from((result.rows as unknown[]).slice(0, limit), (row, i) => {
    if (!isRecord(row)) throw new Refused(`rows[${i}] is no object`);
    return new Map(
      columns.map((column) => [
        column,
        readCell(Object.hasOwn(row, column) ? row[column] : null, `rows[${i}].${column}`),
      ]),
    );
  });
  return { labels, rows };
}

type Props = Record<string, A2uiPropValue>;

/** `props` with `value` at `"rows"` or `"spec.data"`. */
function withValue(props: Props, path: string, value: A2uiPropValue): Props {
  const [name, field] = path.split(".") as [string, string?];
  if (field === undefined) return { ...props, [name]: value };
  return { ...props, [name]: { ...(props[name] as object | undefined), [field]: value } };
}

/** The bound node with its data inline, in the row layout its item schema asks for. */
function inlined(
  node: A2uiElement,
  binding: A2uiBinding,
  { labels, rows }: Data,
  catalog: A2uiCatalogSchema,
): A2uiElement {
  const entry = catalog[node.type]!;
  const rule: A2uiBindingRule = entry.binding!;
  const { fields } = rule;
  // A column named twice fills two fields; anywhere else it is one column.
  const columns = fields ? binding.columns : [...new Set(binding.columns)];
  const [name, field] = rule.rows.split(".") as [string, string?];
  const target = field === undefined ? entry.props[name] : entry.props[name]?.properties?.[field];
  const asCells = target?.items?.type === "array";

  const row = (cells: Map<string, A2uiCell>): A2uiPropValue => {
    if (asCells) return columns.map((column) => cells.get(column)!);
    const pairs = columns.map((column, i) => [fields?.[i] ?? column, cells.get(column)!] as const);
    // In a closed item an empty cell is an absent field.
    return Object.fromEntries(fields ? pairs.filter(([, cell]) => cell !== null) : pairs);
  };

  const { binding: _binding, ...props } = node.props ?? {};
  let out = withValue(props, rule.rows, rows.map(row) as A2uiPropValue);
  if (rule.columns !== undefined) {
    const formats = new Map(binding.format?.map((f) => [f.column, parseA2uiNamedFormat(f.format)]));
    out = withValue(
      out,
      rule.columns,
      columns.map((key) => {
        const format = formats.get(key);
        return { key, label: labels.get(key)!, ...(format ? { format } : {}) };
      }),
    );
  }
  return { ...node, props: out };
}

/** The nodes directly inside `node`, with the paths the validator gives them. */
function* nested(
  node: A2uiElement,
  path: string,
  catalog: A2uiCatalogSchema,
): Generator<{ child: A2uiNode; path: string; prop?: string; index?: number }> {
  for (const [index, child] of (node.children ?? []).entries())
    yield { child, path: `${path}.children[${index}]`, index };
  const entry = catalog[node.type];
  for (const [prop, value] of Object.entries(node.props ?? {})) {
    const holdsNodes =
      (entry?.slots && Object.hasOwn(entry.slots, prop)) ||
      (entry && Object.hasOwn(entry.props, prop) && entry.props[prop]!.type === "node");
    if (!holdsNodes) continue;
    if (!Array.isArray(value))
      yield { child: value as A2uiNode, path: `${path}.props.${prop}`, prop };
    else
      for (const [index, child] of value.entries())
        yield { child, path: `${path}.props.${prop}[${index}]`, prop, index };
  }
}

/** Calls `visit` for every element, a parent before what is inside it. */
export function walkElements(
  node: A2uiNode,
  path: string,
  catalog: A2uiCatalogSchema,
  visit: (node: A2uiElement, path: string) => void,
): void {
  if (!isA2uiElement(node)) return;
  visit(node, path);
  for (const inner of nested(node, path, catalog))
    walkElements(inner.child, inner.path, catalog, visit);
}

/** `node` with `replaced` nodes put in by path. An untouched subtree is the same object. */
function replaceNodes(
  node: A2uiNode,
  path: string,
  catalog: A2uiCatalogSchema,
  replaced: ReadonlyMap<string, A2uiElement>,
): A2uiNode {
  if (!isA2uiElement(node)) return node;
  let out = replaced.get(path) ?? node;
  for (const { child, path: at, prop, index } of nested(node, path, catalog)) {
    const next = replaceNodes(child, at, catalog, replaced);
    if (next === child) continue;
    const put = (list: readonly A2uiNode[]) => list.map((item, i) => (i === index ? next : item));
    out =
      prop === undefined
        ? { ...out, children: put(out.children!) }
        : {
            ...out,
            props: {
              ...out.props,
              [prop]: index === undefined ? next : put(out.props![prop] as A2uiNode[]),
            },
          };
  }
  return out;
}

/** One bound node on its way through the pass. */
interface Bound {
  node: A2uiElement;
  path: string;
  binding: A2uiBinding;
  error?: A2uiBindingError;
}

/**
 * A copy of `tree` in which every `binding` is replaced by its rows, as if they had been
 * written inline. It validates against the same `catalog`. The input is not changed.
 *
 * ```ts
 * const { tree: resolved, errors } = await resolveBindings(tree, SITE_SAFE_PROFILE.components, {
 *   resolve: async ({ table, columns, sort, limit }) => readTable(table, { columns, sort, limit }),
 * });
 * ```
 *
 * Equal bindings are asked for once per call. It never rejects: a block whose data could not be
 * had keeps its `binding`, and `errors` says why (`unknown-table` and `unknown-view` with a
 * `context`, `resolver-failed`, `invalid-result`). `A2uiSurface` draws such a block as
 * unavailable, or as loading while `isStreaming` is set.
 */
export async function resolveBindings(
  tree: unknown,
  catalog: A2uiCatalogSchema,
  resolver: A2uiBindingResolver,
  { context }: A2uiResolveOptions = {},
): Promise<A2uiResolvedBindings> {
  const checked = validateA2uiSurface(tree, catalog, { context });
  const missing = new Map<string, A2uiError>();
  const invalid: A2uiError[] = [];
  for (const e of checked.errors) {
    if (e.code === "unknown-table" || e.code === "unknown-view") missing.set(e.node, e);
    else if (!OTHER_REFERENCES.has(e.code)) invalid.push(e);
  }
  if (invalid.length || !checked.spec) return { ok: false, tree: null, errors: invalid };
  const spec = checked.spec;

  const bound: Bound[] = [];
  walkElements(spec.root, "root", catalog, (node, path) => {
    const binding = node.props?.binding as A2uiBinding | undefined;
    if (!catalog[node.type]?.binding || binding === undefined) return;
    bound.push({ node, path, binding, error: missing.get(path) });
  });
  if (!bound.length) return { ok: true, tree: spec, errors: [] };

  const fail = (block: Bound, code: A2uiError["code"], message: string, cause?: unknown) => {
    block.error = {
      path: `${block.path}.props.binding`,
      node: block.path,
      code,
      message,
      ...(cause !== undefined ? { cause } : {}),
    };
  };

  // One promise per distinct query. It settles to what every block that asked should do.
  const asked = new Map<string, Promise<(block: Bound) => A2uiElement | undefined>>();
  const ask = async (query: A2uiBindingQuery) => {
    let result: unknown;
    try {
      // A copy: what the resolver does to it must not change what its answer is checked against.
      result = await resolver.resolve(structuredClone(query));
    } catch (cause) {
      return (block: Bound) =>
        void fail(block, "resolver-failed", "the resolver gave no data", cause);
    }
    try {
      const data = readData(result, query);
      return (block: Bound) => inlined(block.node, block.binding, data, catalog);
    } catch (cause) {
      const known = cause instanceof Refused;
      const message = known ? cause.message : "the result could not be read";
      return (block: Bound) =>
        void fail(block, "invalid-result", message, known ? undefined : cause);
    }
  };

  const resolved = new Map<string, A2uiElement>();
  await Promise.all(
    bound.map(async (block) => {
      if (block.error) return;
      const query = queryOf(block.binding);
      const key = JSON.stringify(query);
      if (!asked.has(key)) asked.set(key, ask(query));
      const node = (await asked.get(key)!)(block);
      if (node) resolved.set(block.path, node);
    }),
  );

  const build = (): A2uiSurfaceSpec => ({
    ...spec,
    root: replaceNodes(spec.root, "root", catalog, resolved),
  });
  let out = build();
  // The rows now obey the rules of inline data. The tree was valid before, so an error belongs
  // to a block that got rows: it goes back to its binding.
  const refused = new Map<string, A2uiError>();
  for (const e of validateA2uiSurface(out, catalog).errors)
    if (!refused.has(e.node)) refused.set(e.node, e);
  if (refused.size) {
    for (const block of bound) {
      const e = refused.get(block.path);
      if (!e || !resolved.delete(block.path)) continue;
      fail(block, "invalid-result", `${e.path.slice(block.path.length + 1)}: ${e.message}`);
    }
    out = build();
  }

  const errors = bound.flatMap(({ error }) => error ?? []);
  return errors.length ? { ok: false, tree: out, errors } : { ok: true, tree: out, errors: [] };
}
