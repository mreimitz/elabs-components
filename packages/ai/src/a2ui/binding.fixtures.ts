import {
  A2UI_BOUND_CELLS_SCHEMA,
  A2UI_BOUND_COLUMNS_SCHEMA,
  type A2uiHostType,
  defineSiteProfile,
  SITE_SAFE_PROFILE,
} from "./core-entry";

const shared = {
  parents: ["Page", "AssetFrame"],
  rendering: "server",
  guidance: { use: "Show data of the workspace.", avoid: ["Data nobody reads"] },
} satisfies Partial<A2uiHostType>;

/** Blocks that take a `binding` (#651), one for each row layout a closed type can have. */
export const DATA_TYPES = {
  // Any table: a list of columns, and rows as lists of cells.
  "atlas:Table": {
    ...shared,
    props: {
      columns: { ...A2UI_BOUND_COLUMNS_SCHEMA, required: true },
      rows: { ...A2UI_BOUND_CELLS_SCHEMA, required: true },
    },
    binding: { rows: "rows", columns: "columns" },
  },
  // Rows with fixed keys, as `StatsBand` (#641) and `PricingTable` (#650) have.
  "atlas:Figures": {
    ...shared,
    props: {
      stats: {
        type: "array",
        required: true,
        maxItems: 4,
        items: {
          type: "object",
          properties: {
            value: {
              type: "text",
              anyOf: [{ type: "text", maxLength: 40 }, { type: "number" }],
            },
            label: { type: "text", maxLength: 40 },
            note: { type: "text", maxLength: 80 },
          },
          requiredProperties: ["value", "label"],
        },
      },
    },
    binding: { rows: "stats", fields: ["value", "label", "note"] },
  },
  // Required rows one level down, and optional slots that hold bound blocks.
  "atlas:Panel": {
    ...shared,
    props: {
      spec: {
        type: "object",
        properties: { title: { type: "text", maxLength: 40 }, rows: A2UI_BOUND_CELLS_SCHEMA },
        requiredProperties: ["rows"],
      },
    },
    slots: { lead: { accepts: ["atlas:Lead"], max: 2 } },
    binding: { rows: "spec.rows" },
  },
  "atlas:Lead": {
    ...shared,
    parents: ["atlas:Panel"],
    props: { rows: A2UI_BOUND_CELLS_SCHEMA },
    binding: { rows: "rows" },
  },
} satisfies Record<string, A2uiHostType>;

export const DATA_PROFILE = defineSiteProfile(SITE_SAFE_PROFILE, {
  hostNamespace: "atlas:",
  hostTypes: DATA_TYPES,
});
