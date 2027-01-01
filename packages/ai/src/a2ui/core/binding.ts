/**
 * binding.ts — a data block's `binding` (#651): a reference to a table the HOST owns, in place
 * of inline rows. This file holds the closed shape, the named formats, how a catalog type
 * declares that it takes a binding, and the two rules that JSON types alone cannot say: inline
 * rows and a binding exclude each other, and one of them satisfies a required data prop.
 *
 * `resolve-bindings.ts` turns bindings into rows. No component ever sees one (D5).
 */
import type { A2uiBindingRule, A2uiError, A2uiPropSchema } from "./spec";

/** What a host table is asked for, as stored in a tree. */
export interface A2uiBinding {
  /** The host's id of the table, in up to four segments: `"ws/plans"`. */
  table: string;
  view?: string;
  /** Column ids, in the order the block shows them. */
  columns: string[];
  sort?: { column: string; dir: "asc" | "desc" }[];
  /** The most rows. Without one, more rows than the block takes are an error, not cut off. */
  limit?: number;
  /** Named formats, one pair per column. Only on a block that draws formatted columns. */
  format?: { column: string; format: string }[];
}

/** Sizes of a binding and of what comes back for one. */
export const A2UI_BINDING_LIMITS = {
  columns: 50,
  sort: 5,
  rows: 1000,
  /** Characters of a column's label. */
  label: 200,
  /** Characters of one text cell. */
  cell: 2000,
} as const;

// Each id starts with a letter or digit and has no `#`, `(` or `:`: it is never a colour value, a
// CSS function, a script link or `__proto__`.
const ID = "[A-Za-z0-9][\\w.\\-]{0,63}";
const COLUMN: A2uiPropSchema = { type: "string", pattern: `^${ID}$` };

/** `number`, `percent` and `currency:<ISO code>`, each with an optional `:<decimals>`. */
export const A2UI_NAMED_FORMAT_PATTERN =
  "^(?:number(?::[0-6])?|percent(?::[0-6])?|currency:[A-Z]{3}(?::[0-6])?)$";

/** A named format as the structured column format that the data and chart components take. */
export interface A2uiColumnFormat {
  style: "number" | "percent" | "currency";
  decimals?: number;
  currency?: string;
  /** Always `false`: a price of 1,250 is not shown as `1.3K`. */
  abbreviate: boolean;
}

/** `"currency:EUR"` → `{ style: "currency", currency: "EUR", … }`, or `null` when it is no format. */
export function parseA2uiNamedFormat(name: string): A2uiColumnFormat | null {
  if (!new RegExp(A2UI_NAMED_FORMAT_PATTERN, "u").test(name)) return null;
  const [style, ...rest] = name.split(":") as [A2uiColumnFormat["style"], ...string[]];
  const currency = style === "currency" ? rest.shift() : undefined;
  // Without `decimals` the components round a currency to one digit.
  const decimals = rest[0] ?? (currency ? "2" : undefined);
  return {
    style,
    ...(currency ? { currency } : {}),
    ...(decimals !== undefined ? { decimals: Number(decimals) } : {}),
    abbreviate: false,
  };
}

/** A column as `resolveBindings` writes it into the prop a block names in `binding.columns`. */
export interface A2uiBoundColumn {
  key: string;
  label: string;
  format?: A2uiColumnFormat;
}

/** The schema of a prop that takes `A2uiBoundColumn[]`, for a block that draws any table. */
export const A2UI_BOUND_COLUMNS_SCHEMA: A2uiPropSchema = {
  type: "array",
  maxItems: A2UI_BINDING_LIMITS.columns,
  items: {
    type: "object",
    properties: {
      key: COLUMN,
      label: { type: "text", maxLength: A2UI_BINDING_LIMITS.label },
      format: {
        type: "object",
        properties: {
          style: { type: "string", enum: ["number", "percent", "currency"] },
          decimals: { type: "number", minimum: 0, maximum: 6 },
          currency: { type: "string", pattern: "^[A-Z]{3}$" },
          abbreviate: { type: "boolean" },
        },
        requiredProperties: ["style"],
      },
    },
    requiredProperties: ["key", "label"],
  },
};

/** The schema of a prop that takes rows as lists of cells, one cell per column. */
export const A2UI_BOUND_CELLS_SCHEMA: A2uiPropSchema = {
  type: "array",
  maxItems: A2UI_BINDING_LIMITS.rows,
  items: {
    type: "array",
    maxItems: A2UI_BINDING_LIMITS.columns,
    items: {
      type: "text",
      anyOf: [
        { type: "text", maxLength: A2UI_BINDING_LIMITS.cell },
        { type: "number" },
        { type: "boolean" },
        { type: "null" },
      ],
    },
  },
};

/** The `binding` prop of one type. It offers only what the type can use. */
function bindingSchema(
  { minColumns, maxColumns, maxRows }: Record<"minColumns" | "maxColumns" | "maxRows", number>,
  formats: boolean,
): A2uiPropSchema {
  const pairs = (properties: Record<string, A2uiPropSchema>, maxItems: number): A2uiPropSchema => ({
    type: "array",
    maxItems,
    items: { type: "object", properties, requiredProperties: Object.keys(properties) },
  });
  return {
    type: "object",
    description: "A table of the host application, in place of inline data.",
    properties: {
      table: { type: "string", pattern: `^${ID}(?:/${ID}){0,3}$`, refersTo: "table" },
      view: { type: "string", pattern: `^${ID}$`, refersTo: "view" },
      columns: { type: "array", minItems: minColumns, maxItems: maxColumns, items: COLUMN },
      sort: pairs(
        { column: COLUMN, dir: { type: "string", enum: ["asc", "desc"] } },
        A2UI_BINDING_LIMITS.sort,
      ),
      limit: { type: "number", minimum: 1, maximum: maxRows },
      ...(formats
        ? {
            format: pairs(
              { column: COLUMN, format: { type: "string", pattern: A2UI_NAMED_FORMAT_PATTERN } },
              A2UI_BINDING_LIMITS.columns,
            ),
          }
        : {}),
    },
    requiredProperties: ["table", "columns"],
  };
}

/** What a catalog type says to take a binding; the build adds `required`. */
export type A2uiBindingDeclaration = Omit<A2uiBindingRule, "required">;

type Props = Record<string, A2uiPropSchema>;

/**
 * `props` with the `binding` prop that `declared` asks for, and the finished rule. A data prop
 * that was required moves into `rule.required`: a binding may now stand in for it. Refuses a
 * target that cannot take what `resolveBindings` writes.
 */
export function closedBinding(
  declared: A2uiBindingDeclaration,
  props: Props,
  slots: Record<string, unknown>,
  refuse: (path: string, why: string) => never,
): { props: Props; binding: A2uiBindingRule } {
  const at = "binding";
  if (typeof declared !== "object" || declared === null || typeof declared.rows !== "string")
    refuse(at, 'needs "rows": the prop the rows go to, such as "rows" or "spec.data"');
  for (const key of Object.keys(declared))
    if (!["rows", "columns", "fields"].includes(key)) refuse(at, `has unknown key "${key}"`);
  if (Object.hasOwn(props, at) || Object.hasOwn(slots, at))
    refuse(at, "is both declared and listed as a prop or slot");
  const { rows, columns, fields } = declared;
  const out = { ...props };
  const required: string[] = [];

  /** The array schema at `path`, which stops being required in `out`. */
  const target = (path: string): A2uiPropSchema => {
    const [name, field, ...deeper] = path.split(".") as [string, ...string[]];
    const prop = Object.hasOwn(out, name) ? out[name] : undefined;
    const inner = field === undefined ? prop : prop?.properties;
    const schema =
      field === undefined
        ? prop
        : inner && Object.hasOwn(inner, field)
          ? prop?.properties?.[field]
          : undefined;
    if (!prop || deeper.length || schema?.type !== "array" || !schema.items || schema.anyOf)
      return refuse(at, `names "${path}", which is no list among the props`);
    if (field === undefined) {
      if (prop.required) required.push(path);
      const { required: _required, ...rest } = prop;
      out[name] = rest;
    } else if (prop.requiredProperties?.includes(field)) {
      required.push(path);
      out[name] = {
        ...prop,
        requiredProperties: prop.requiredProperties.filter((key) => key !== field),
      };
    }
    return schema;
  };

  const { items: row, maxItems: maxRows = Infinity } = target(rows);
  let [minColumns, maxColumns] = [1, A2UI_BINDING_LIMITS.columns as number];
  const byField = row?.type === "object" && !row.additionalProperties;
  if (byField) {
    const known = row.properties ?? {};
    if (!Array.isArray(fields) || !fields.length)
      refuse(at, `needs "fields": which key of a "${rows}" item each column fills, in order`);
    const wrong = fields!.find((name) => !Object.hasOwn(known, name));
    if (wrong !== undefined) refuse(at, `has the field "${wrong}", which an item lacks`);
    if (new Set(fields).size !== fields!.length) refuse(at, 'names a field twice in "fields"');
    for (const name of row.requiredProperties ?? [])
      if (!fields!.includes(name)) refuse(at, `leaves out "${name}", which an item requires`);
    maxColumns = fields!.length;
    minColumns = Math.max(
      1,
      ...(row.requiredProperties ?? []).map((name) => fields!.indexOf(name) + 1),
    );
  } else {
    if (row?.type !== "object" && (row?.type !== "array" || !row.items))
      refuse(at, `needs items of "${rows}" that are objects or lists of cells`);
    if (fields !== undefined) refuse(at, `has "fields", but the items of "${rows}" are open`);
    if (row?.type === "array") maxColumns = Math.min(maxColumns, row.maxItems ?? maxColumns);
  }

  let formats = false;
  if (columns !== undefined) {
    if (columns === rows) refuse(at, 'has the same prop for "rows" and "columns"');
    const keys = target(columns).items?.properties;
    if (!keys?.key || !keys.label)
      refuse(at, `needs items of "${columns}" with a "key" and a "label"`);
    formats = Boolean(keys!.format);
  }
  const limits = {
    minColumns,
    maxColumns,
    maxRows: Math.min(A2UI_BINDING_LIMITS.rows, maxRows),
  };
  out[at] = bindingSchema(limits, formats);
  return {
    props: out,
    binding: {
      rows,
      ...(columns !== undefined ? { columns } : {}),
      ...(fields ? { fields: [...fields] } : {}),
      ...(required.length ? { required } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// The rules between props. The validator and the JSON Schema state them side by side here.
// ---------------------------------------------------------------------------

const inlineTargets = ({ rows, columns }: A2uiBindingRule) => [
  rows,
  ...(columns !== undefined ? [columns] : []),
];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The prop around a nested target is absent, so the target itself is not missed. */
const parentAbsent = (props: Record<string, unknown>, path: string): boolean =>
  path.includes(".") && !isRecord(props[path.split(".")[0]!]);

function isSet(props: Record<string, unknown>, path: string): boolean {
  const [name, field] = path.split(".") as [string, string?];
  const value = props[name];
  if (field === undefined) return value !== undefined;
  return isRecord(value) && value[field] !== undefined;
}

/** Inline data beside a binding, or neither where one is needed. `path` is that of the node. */
export function checkBinding(
  type: string,
  rule: A2uiBindingRule,
  props: Record<string, unknown>,
  path: string,
  report: (e: Omit<A2uiError, "node">) => void,
): void {
  if (props.binding !== undefined) {
    for (const inline of inlineTargets(rule))
      if (isSet(props, inline))
        report({
          path: `${path}.props.binding`,
          code: "binding-conflict",
          message: `"${type}" takes "${inline}" or "binding", not both`,
        });
    return;
  }
  for (const needed of rule.required ?? [])
    if (!isSet(props, needed) && !parentAbsent(props, needed))
      report({
        path: `${path}.props.${needed}`,
        code: "missing-prop",
        message: `"${type}" requires "${needed}" or "binding"`,
      });
}

/** The same rules as JSON Schema keywords of the `props` object; empty without a binding. */
export function bindingKeywords(rule: A2uiBindingRule | undefined): Record<string, unknown> {
  if (!rule) return {};
  const has = (path: string) => {
    const [name, field] = path.split(".") as [string, string?];
    return {
      required: [name],
      ...(field === undefined
        ? {}
        : { properties: { [name]: { type: "object", required: [field] } } }),
    };
  };
  const bound = has("binding");
  return {
    allOf: [
      { not: { allOf: [bound, { anyOf: inlineTargets(rule).map(has) }] } },
      ...(rule.required ?? []).map((path) => ({
        anyOf: [
          bound,
          has(path),
          ...(path.includes(".") ? [{ not: { required: [path.split(".")[0]!] } }] : []),
        ],
      })),
    ],
  };
}
