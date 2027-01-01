import { CHARTS_A2UI_BINDINGS } from "@elabs-ai/components-charts";
import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it, vi } from "vitest";

import { A2uiSurface } from "./a2ui-surface";
import { DATA_PROFILE, DATA_TYPES } from "./binding.fixtures";
import {
  A2UI_BINDING_LIMITS,
  type A2uiBindingData,
  type A2uiBindingDeclaration,
  type A2uiBindingQuery,
  type A2uiHostType,
  buildA2uiSurfaceSchema,
  defineSiteProfile,
  parseA2uiNamedFormat,
  resolveBindings,
  SITE_SAFE_PROFILE,
  stampProfileVersion,
  validateA2uiSurface,
} from "./core-entry";
import { closedProp } from "./core/profile-rules";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/**
 * Bindings (#651). Random trees over `DATA_PROFILE` run in `site-safe.test.tsx`, where the
 * validator and the published schema are compared.
 */
const DATA = DATA_PROFILE.components;

const page = (...children: unknown[]) =>
  stampProfileVersion({ a2ui: "1", root: { type: "Page", children } }, SITE_SAFE_PROFILE);
const problems = (tree: unknown) =>
  validateA2uiSurface(tree, DATA).errors.map((e) => `${e.code}@${e.path}`);
const accepts = new Ajv2020({ strict: false }).compile(buildA2uiSurfaceSchema(DATA));

const plans = { table: "ws/plans", columns: ["plan", "price"] };
const table = (binding: object = plans, more: object = {}) => ({
  type: "atlas:Table",
  props: { binding, ...more },
});
const chart = (binding?: object, spec: object = {}) => ({
  type: "AutoChart",
  props: { spec: { x: "plan", series: ["price"], ...spec }, ...(binding ? { binding } : {}) },
});

const DATASET: A2uiBindingData = {
  columns: [
    { key: "plan", label: "Plan" },
    { key: "price", label: "Price" },
    { key: "margin", label: "Secret margin" },
  ],
  rows: [
    { plan: "Team", price: 12.5, margin: 0.8 },
    { plan: "Business", price: 1250, margin: 0.9 },
  ],
};
const gives = (data: unknown) => ({ resolve: vi.fn(async () => data as A2uiBindingData) });
const propsAt = (tree: unknown, index = 0) =>
  (tree as { root: { children: { props: Record<string, unknown> }[] } }).root.children[index]!
    .props;

describe("the shape", () => {
  const at = "root.children[0].props";
  it.each<[string, unknown, string[]]>([
    ["the smallest binding", table(), []],
    [
      "everything set",
      table({
        ...plans,
        view: "public",
        sort: [{ column: "price", dir: "asc" }],
        limit: 12,
        format: [{ column: "price", format: "currency:EUR" }],
      }),
      [],
    ],
    ["a chart of the shipped profile", chart(plans), []],
    ["no columns", table({ ...plans, columns: [] }), [`invalid-value@${at}.binding.columns`]],
    ["no table", table({ columns: ["a"] }), [`invalid-value@${at}.binding.table`]],
    ["an unknown key", table({ ...plans, sql: "x" }), [`invalid-value@${at}.binding.sql`]],
    [
      "a format map, which has free keys",
      table({ ...plans, format: { price: "currency:EUR" } }),
      [`invalid-value@${at}.binding.format`],
    ],
    [
      "a limit over the maximum",
      table({ ...plans, limit: 1001 }),
      [`invalid-value@${at}.binding.limit`],
    ],
    [
      "a format on a block that draws no formatted columns",
      chart({ ...plans, format: [] }),
      [`invalid-value@${at}.binding.format`],
    ],
    [
      "more columns than the block has fields",
      { type: "atlas:Figures", props: { binding: { ...plans, columns: ["a", "b", "c", "d"] } } },
      [`invalid-value@${at}.binding.columns`],
    ],
    [
      "fewer columns than the block needs",
      { type: "atlas:Figures", props: { binding: { ...plans, columns: ["a"] } } },
      [`invalid-value@${at}.binding.columns`],
    ],
    ["neither rows nor a binding", { type: "atlas:Lead" }, [`parent-violation@root.children[0]`]],
    [
      "nothing where data is required",
      { type: "atlas:Table" },
      [`missing-prop@${at}.rows`, `missing-prop@${at}.columns`],
    ],
    [
      "nested data missing",
      { type: "atlas:Panel", props: { spec: { title: "T" } } },
      [`missing-prop@${at}.spec.rows`],
    ],
    ["nested data bound", { type: "atlas:Panel", props: { spec: {}, binding: plans } }, []],
    ["rows and a binding", table(plans, { rows: [] }), [`binding-conflict@${at}.binding`]],
    ["columns and a binding", table(plans, { columns: [] }), [`binding-conflict@${at}.binding`]],
    [
      "nested rows and a binding",
      chart(plans, { data: [{ plan: "x" }] }),
      [`binding-conflict@${at}.binding`],
    ],
    [
      "a binding on a block that takes none",
      { type: "Page" },
      ["parent-violation@root.children[0]"],
    ],
  ])("%s: the validator and the schema agree", (_name, node, expected) => {
    expect(problems(page(node))).toEqual(expected);
    expect(accepts(page(node))).toBe(!expected.length);
  });

  const HOSTILE = [
    "#f00",
    "rgb(1,2,3)",
    "url(//x.example)",
    "var(--chart-1)",
    "javascript:alert(1)",
    "//x.example",
    "ws/../secret",
    "__proto__",
    "a b",
    "a\n",
    "<b>",
    "",
    "a".repeat(65),
  ];
  it.each(HOSTILE)("refuses %j as an id or a format", (word) => {
    for (const binding of [
      { ...plans, table: word },
      { ...plans, view: word },
      { ...plans, columns: [word] },
      { ...plans, sort: [{ column: word, dir: "asc" }] },
      { ...plans, format: [{ column: "price", format: word }] },
      { ...plans, format: [{ column: word, format: "number" }] },
    ]) {
      expect(problems(page(table(binding))), JSON.stringify(binding)).toHaveLength(1);
      expect(accepts(page(table(binding))), JSON.stringify(binding)).toBe(false);
    }
  });

  it("the prop obeys the rules of every other prop", () => {
    const refuse = (path: string, why: string): never => {
      throw new Error(`${path} ${why}`);
    };
    for (const type of ["AutoChart", ...Object.keys(DATA_TYPES)])
      expect(() => closedProp("binding", DATA[type]!.props.binding!, refuse)).not.toThrow();
  });
});

describe("named formats", () => {
  it.each([
    ["number", { style: "number", abbreviate: false }],
    ["number:0", { style: "number", decimals: 0, abbreviate: false }],
    ["percent:1", { style: "percent", decimals: 1, abbreviate: false }],
    ["currency:EUR", { style: "currency", currency: "EUR", decimals: 2, abbreviate: false }],
    ["currency:JPY:0", { style: "currency", currency: "JPY", decimals: 0, abbreviate: false }],
    ["currency", null],
    ["currency:eur", null],
    ["number:9", null],
    ["date", null],
    ["constructor", null],
  ])("%s", (name, expected) => {
    expect(parseA2uiNamedFormat(name)).toEqual(expected);
  });
});

describe("what a declaration may say", () => {
  const declare = (
    binding: unknown,
    props: A2uiHostType["props"] = DATA_TYPES["atlas:Table"].props,
  ) =>
    defineSiteProfile(SITE_SAFE_PROFILE, {
      hostNamespace: "atlas:",
      hostTypes: {
        "atlas:X": {
          ...DATA_TYPES["atlas:Table"],
          props,
          binding: binding as A2uiBindingDeclaration,
        },
      },
    });
  const figures = DATA_TYPES["atlas:Figures"].props;
  it.each<[string, () => unknown, RegExp]>([
    ["no rows", () => declare({}), /"atlas:X\.binding" needs "rows"/],
    ["null", () => declare(null), /needs "rows"/],
    ["a typo", () => declare({ rows: "rows", row: 1 }), /has unknown key "row"/],
    ["an unknown prop", () => declare({ rows: "nope" }), /names "nope", which is no list/],
    ["a name of Object", () => declare({ rows: "constructor" }), /which is no list/],
    ["an unknown field", () => declare({ rows: "rows.x" }), /names "rows\.x", which is no list/],
    [
      "its own binding prop",
      () => declare({ rows: "rows" }, { ...figures, binding: { type: "boolean" } }),
      /is both declared and listed/,
    ],
    ["no fields", () => declare({ rows: "stats" }, figures), /needs "fields"/],
    [
      "an unknown field name",
      () => declare({ rows: "stats", fields: ["value", "label", "href"] }, figures),
      /has the field "href", which an item lacks/,
    ],
    [
      "a required field left out",
      () => declare({ rows: "stats", fields: ["value"] }, figures),
      /leaves out "label"/,
    ],
    ["fields on open rows", () => declare({ rows: "rows", fields: ["a"] }), /has "fields", but/],
    ["the same prop twice", () => declare({ rows: "rows", columns: "rows" }), /the same prop/],
    ["columns without a label", () => declare({ rows: "columns", columns: "rows" }), /needs|has/],
  ])("refuses %s", (_name, act, message) => {
    expect(act).toThrow(message);
  });

  it("leaves the declaration as it was", () => {
    expect(DATA_TYPES["atlas:Table"].props.rows.required).toBe(true);
    expect(DATA["atlas:Table"]!.binding).toEqual({
      rows: "rows",
      columns: "columns",
      required: ["rows", "columns"],
    });
  });
});

describe("resolveBindings", () => {
  it("writes the rows inline, in the layout of each block; only the columns asked for", async () => {
    const input = page(
      table({ ...plans, format: [{ column: "price", format: "currency:EUR" }] }),
      chart(plans),
      { type: "atlas:Figures", props: { binding: { ...plans, columns: ["price", "plan"] } } },
      { type: "atlas:Panel", props: { binding: { ...plans, columns: ["plan"] } } },
    );
    const { ok, tree } = await resolveBindings(input, DATA, gives(DATASET));
    expect(ok).toBe(true);
    expect(propsAt(tree, 0)).toEqual({
      columns: [
        { key: "plan", label: "Plan" },
        {
          key: "price",
          label: "Price",
          format: { style: "currency", currency: "EUR", decimals: 2, abbreviate: false },
        },
      ],
      rows: [
        ["Team", 12.5],
        ["Business", 1250],
      ],
    });
    expect(propsAt(tree, 1)).toEqual({
      spec: {
        x: "plan",
        series: ["price"],
        data: [
          { plan: "Team", price: 12.5 },
          { plan: "Business", price: 1250 },
        ],
      },
    });
    expect(propsAt(tree, 2)).toEqual({
      stats: [
        { value: 12.5, label: "Team" },
        { value: 1250, label: "Business" },
      ],
    });
    expect(propsAt(tree, 3)).toEqual({ spec: { rows: [["Team"], ["Business"]] } });
    expect(JSON.stringify(tree)).not.toMatch(/margin|binding/i);
    expect(problems(tree)).toEqual([]);
    expect(accepts(tree)).toBe(true);
  });

  it("reaches children and slots, and leaves the input and untouched parts alone", async () => {
    const freeze = <T,>(v: T): T => {
      if (typeof v === "object" && v !== null) Object.values(Object.freeze(v)).forEach(freeze);
      return v;
    };
    const lead = { type: "atlas:Lead", props: { binding: plans } };
    const still = { type: "AssetFrame", props: { caption: "c", state: "ready" } };
    const input = freeze(
      page(still, {
        type: "AssetFrame",
        props: { caption: "c", state: "ready" },
        children: [
          table(),
          { type: "atlas:Panel", props: { binding: plans, lead: [lead, { type: "atlas:Lead" }] } },
          { type: "atlas:Panel", props: { lead } },
        ],
      }),
    );
    const before = JSON.stringify(input);
    const { ok, tree } = await resolveBindings(input, DATA, gives(DATASET));
    expect(ok).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
    expect(JSON.stringify(tree)).not.toContain("binding");
    const children = (tree!.root as unknown as { children: unknown[] }).children;
    expect(children[0]).toBe((input.root as { children: unknown[] }).children[0]);
    const inner = (children[1] as { children: { props: Record<string, unknown> }[] }).children;
    expect(inner[1]!.props.lead).toEqual([
      {
        type: "atlas:Lead",
        props: {
          rows: [
            ["Team", 12.5],
            ["Business", 1250],
          ],
        },
      },
      { type: "atlas:Lead" },
    ]);
  });

  it("asks once for equal bindings, whatever the key order or the format", async () => {
    const resolver = gives(DATASET);
    const format = [{ column: "price", format: "number" }];
    await resolveBindings(
      page(
        table({ ...plans, limit: 2 }),
        table({ limit: 2, columns: plans.columns, table: plans.table, format }),
        chart({ ...plans, limit: 2.9, sort: [] }),
        table({ ...plans, limit: 1 }),
      ),
      DATA,
      resolver,
    );
    expect(resolver.resolve.mock.calls).toEqual([
      [{ ...plans, limit: 2 }],
      [{ ...plans, limit: 1 }],
    ]);
  });

  it("without a binding, returns the tree and asks nothing", async () => {
    const resolver = gives(DATASET);
    const input = page(chart(undefined, { data: [] }));
    expect((await resolveBindings(input, DATA, resolver)).tree).toBe(input);
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it("a tree that does not validate is not resolved", async () => {
    const resolver = gives(DATASET);
    for (const input of [page(table(plans, { rows: [] })), "x", null]) {
      const { ok, tree, errors } = await resolveBindings(input, DATA, resolver);
      expect([ok, tree, errors.length]).toEqual([false, null, 1]);
    }
    expect(resolver.resolve).not.toHaveBeenCalled();
  });
});

describe("what the resolver returns is not trusted", () => {
  const PROPS = "root.children[0].props.binding";
  const run = (data: unknown, node: unknown = table()) =>
    resolveBindings(page(node), DATA, gives(data));

  it("hostile text stays text, and hostile keys stay out", async () => {
    const evil = ["<img src=x onerror=alert(1)>", "javascript:alert(1)", "#ff0000"];
    const row = JSON.parse(
      '{"plan":"<img src=x onerror=alert(1)>","price":1,"__proto__":{"polluted":1},"className":"x","type":"Page","children":["y"]}',
    );
    const { ok, tree } = await run({
      columns: [
        { key: "plan", label: evil[1], className: "x" },
        { key: "price", label: evil[2] },
        { key: "__proto__", label: "p" },
      ],
      rows: [row],
    });
    expect(ok).toBe(true);
    expect(propsAt(tree)).toEqual({
      columns: [
        { key: "plan", label: evil[1] },
        { key: "price", label: evil[2] },
      ],
      rows: [[evil[0], 1]],
    });
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it("names every object already has are columns only when the row has them", async () => {
    const binding = { table: "t", columns: ["constructor", "toString"] };
    const columns = binding.columns.map((key) => ({ key, label: key }));
    const { tree } = await run({ columns, rows: [{ constructor: "c" }] }, chart(binding));
    expect((propsAt(tree).spec as { data: object[] }).data).toEqual([
      { constructor: "c", toString: null },
    ]);
  });

  it("a limit is kept, and a missing cell is empty", async () => {
    const rows = [{ plan: "A" }, { plan: "B", price: 2 }, { plan: "C", price: 3 }];
    const { tree } = await run({ ...DATASET, rows }, table({ ...plans, limit: 2 }));
    expect(propsAt(tree).rows).toEqual([
      ["A", null],
      ["B", 2],
    ]);
  });

  it.each<[string, unknown, RegExp]>([
    ["nothing", undefined, /must return/],
    ["rows that are no list", { columns: [], rows: {} }, /must return/],
    ["a missing column", { ...DATASET, columns: [{ key: "plan" }] }, /has no column "price"/],
    ["a label that is no text", { ...DATASET, columns: [{ key: "plan", label: {} }] }, /label/],
    ["a row that is no object", { ...DATASET, rows: ["x"] }, /rows\[0\] is no object/],
    ["a hole in the rows", { ...DATASET, rows: new Array(1) }, /rows\[0\] is no object/],
    ["a node as a cell", { ...DATASET, rows: [{ plan: { type: "Page" } }] }, /rows\[0\]\.plan/],
    ["a list as a cell", { ...DATASET, rows: [{ plan: ["x"] }] }, /rows\[0\]\.plan/],
    ["a function as a cell", { ...DATASET, rows: [{ plan: () => "x" }] }, /got function/],
    ["a date as a cell", { ...DATASET, rows: [{ plan: new Date(0) }] }, /got object/],
    ["no number", { ...DATASET, rows: [{ plan: "x", price: NaN }] }, /no finite number/],
    ["a very long text", { ...DATASET, rows: [{ plan: "x".repeat(2001) }] }, /longer than 2000/],
    [
      "too many rows without a limit",
      { ...DATASET, rows: new Array(A2UI_BINDING_LIMITS.rows + 1).fill({}) },
      /1001 rows, more than 1000; set a "limit"/,
    ],
  ])("%s fails that block", async (_name, data, message) => {
    const input = page(table());
    const { ok, tree, errors } = await resolveBindings(input, DATA, gives(data));
    expect(ok).toBe(false);
    expect(errors).toMatchObject([
      { path: PROPS, node: "root.children[0]", code: "invalid-result" },
    ]);
    expect(errors[0]!.message).toMatch(message);
    expect(tree).toEqual(input);
  });

  it("data that breaks a rule of the block fails it, and the other blocks stay", async () => {
    const figures = {
      type: "atlas:Figures",
      props: { binding: { ...plans, columns: ["price", "plan"] } },
    };
    const long = { ...DATASET, rows: [{ plan: "x".repeat(41), price: 1 }] };
    const many = { ...DATASET, rows: new Array(5).fill({ plan: "x", price: 1 }) };
    const empty = { ...DATASET, rows: [{ plan: "x" }] };
    for (const [data, message] of [
      [long, /stats\[0\]\.label: at most 40/],
      [many, /stats: expected 0 to 4 items; got 5/],
      [empty, /stats\[0\]\.value: "value" is required/],
    ] as const) {
      const { tree, errors } = await resolveBindings(page(figures, table()), DATA, gives(data));
      expect(errors).toMatchObject([{ path: PROPS, code: "invalid-result" }]);
      expect(errors[0]!.message).toMatch(message);
      expect(propsAt(tree, 0)).toEqual(figures.props);
      expect(propsAt(tree, 1)).toHaveProperty("rows");
      expect(problems(tree)).toEqual([]);
    }
  });

  it("a resolver that rejects or throws fails its blocks only, and the cause is kept", async () => {
    const cause = new Error("no permission");
    const input = page(table({ ...plans, table: "ws/secret" }), table());
    for (const refuse of [
      () => Promise.reject(cause),
      () => {
        throw cause;
      },
    ]) {
      const resolve = (q: A2uiBindingQuery) => (q.table === "ws/secret" ? refuse() : DATASET);
      const { tree, errors } = await resolveBindings(input, DATA, { resolve });
      expect(errors).toEqual([
        {
          path: PROPS,
          node: "root.children[0]",
          code: "resolver-failed",
          message: "the resolver gave no data",
          cause,
        },
      ]);
      expect(propsAt(tree, 0)).toEqual({ binding: { ...plans, table: "ws/secret" } });
      expect(propsAt(tree, 1)).toHaveProperty("rows");
      expect(problems(tree)).toEqual([]);
    }
  });

  it("a resolver that changes its query changes nothing else", async () => {
    const input = page(table());
    const { ok } = await resolveBindings(input, DATA, {
      resolve: (query) => {
        query.columns.length = 0;
        return DATASET;
      },
    });
    expect(ok).toBe(true);
    expect(input).toEqual(page(table()));
  });
});

describe("tables and views in the context", () => {
  const context = { pages: [], assets: {}, tables: { "ws/plans": { views: ["public"] } } };
  const B = "root.children[0].props.binding";
  it.each<[string, object, string[]]>([
    ["both there", { view: "public" }, []],
    ["no view named", {}, []],
    ["an unknown view", { view: "draft" }, [`unknown-view@${B}.view`]],
    ["an unknown table", { table: "ws/nope", view: "public" }, [`unknown-table@${B}.table`]],
    ["a name of Object", { table: "constructor" }, [`unknown-table@${B}.table`]],
  ])("%s", async (_name, over, expected) => {
    const input = page(table({ ...plans, ...over }), table());
    const found = validateA2uiSurface(input, DATA, { context });
    expect(found.errors.map((e) => `${e.code}@${e.path}`)).toEqual(expected);
    expect(found.references).toBe("checked");
    const resolver = gives(DATASET);
    const result = await resolveBindings(input, DATA, resolver, { context });
    expect(result.errors.map((e) => `${e.code}@${e.path}`)).toEqual(expected);
    expect(propsAt(result.tree, 1)).toHaveProperty("rows");
    for (const [query] of resolver.resolve.mock.calls as unknown as [A2uiBindingQuery][])
      expect(query.table).toBe("ws/plans");
  });

  it("a context without tables knows none", () => {
    const found = validateA2uiSurface(page(table()), DATA, { context: { pages: [], assets: {} } });
    expect(found.errors.map((e) => e.code)).toEqual(["unknown-table"]);
  });
});

describe("rendering", () => {
  const AtlasTable = ({ rows }: { rows: unknown[][] }) => (
    <table>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>{String(cell)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  const catalog = createA2uiCatalog(
    {
      ...SITE_SAFE_UI_BINDINGS,
      ...MARKETING_A2UI_BINDINGS,
      ...CHARTS_A2UI_BINDINGS,
      ...Object.fromEntries(Object.keys(DATA_TYPES).map((type) => [type, AtlasTable])),
    },
    DATA,
  );
  const input = page(table({ ...plans, table: "ws/secret" }), table());

  it("loading while pending, then rows as text and a message where there are none", async () => {
    const { rerender, container } = render(
      <A2uiSurface surface={input as never} catalog={catalog} isStreaming />,
    );
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();

    const html = "<b>Team</b>";
    const { tree } = await resolveBindings(input, DATA, {
      resolve: ({ table: id }) => {
        if (id === "ws/secret") throw new Error("no permission for ws/secret");
        return { ...DATASET, rows: [{ plan: html, price: 1 }] };
      },
    });
    rerender(<A2uiSurface surface={tree} catalog={catalog} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("cell", { name: html })).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("This data isn’t available right now.");
    expect(alert).not.toHaveTextContent("ws/secret");
  });
});
