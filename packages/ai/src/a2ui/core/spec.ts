/**
 * spec.ts — the A2UI surface protocol (D2, the generative-UI path: "the agent
 * describes a screen as DATA, validated against a catalog").
 *
 * An `A2uiSurface` is plain JSON an agent emits — a tree of catalog nodes. It is
 * NOT JSX (that is `JSXPreview`, the escape hatch) and it carries no code: every
 * `type` must exist in the catalog, every prop is checked against that type's
 * schema, and interaction is a named `on` binding the HOST app resolves
 * (`onAction`). brand-ui renders the tree; the app owns the model call and what
 * an action means (D5).
 *
 * This is brand-ui's own format; it is not wire-compatible with Google's public A2UI specification.
 *
 * Engine-free on purpose (no React import): `validateA2uiSurface` runs in the
 * browser, in Node, and — bundled by `pnpm gen` — inside the dependency-free
 * `brand-ui a2ui` CLI, so the CLI and `@elabs-ai/components-ai` can never
 * disagree about what a valid surface is.
 */

/**
 * The most levels a surface may nest, counting every child, slot, prop value, list item and
 * field. Real pages stay under 30; without a limit, a hostile tree overflows the stack of
 * whatever walks it.
 */
export const A2UI_MAX_DEPTH = 256;

/** Protocol version this module understands (`"a2ui": "1"` on the root). */
export const A2UI_VERSION = "1";

/**
 * A JSON value an agent may place in a prop. The `object` arm is there for
 * authoring: an app hands typed records (an interface for a KPI, a chart row) to
 * a spec literal without an index-signature cast; the runtime validator, not the
 * type, is what decides whether a value is acceptable.
 */
export type A2uiJson =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly A2uiJson[]
  | { readonly [key: string]: A2uiJson }
  | object;

/**
 * A node's prop value: a JSON value, or — for props the catalog types as `node`
 * (`title`, `description`, `actions`, …) — a nested node or list of nodes.
 */
export type A2uiPropValue = A2uiJson | A2uiNode | A2uiNode[];

/** What a bound event sends to the host: a NAME (the app's verb) and a payload. */
export interface A2uiAction {
  /** The host-side verb, e.g. `"approve"`, `"open-order"`. Never a code string. */
  name: string;
  /** Free JSON the agent attaches (an id, a row, a form draft). */
  payload?: A2uiJson;
}

/** An element node. Text nodes are plain strings inside `children`. */
export interface A2uiElement {
  /** A catalog type — `"Card"`, `"Button"`, `"Stack"`, … Unknown types are errors. */
  type: string;
  /** Optional stable id (→ `data-a2ui-id`), useful for the host to address a node. */
  id?: string;
  /** Props checked against the catalog entry's schema. */
  props?: Record<string, A2uiPropValue>;
  /** Child nodes — only for catalog types that accept children. */
  children?: A2uiNode[];
  /**
   * Event bindings by the catalog's event vocabulary (`click`, `change`, …) →
   * the action the host receives. The renderer wires the React handler.
   */
  on?: Record<string, A2uiAction>;
}

export type A2uiNode = string | A2uiElement;

/** The document an agent emits (the whole tool-call result / message part). */
export interface A2uiSurfaceSpec {
  /** Protocol version — currently always `"1"`. */
  a2ui: string;
  /** Optional accessible name for the surface region. */
  title?: string;
  /**
   * The profile the tree was written against, such as `"site-safe"`. A profile's catalog
   * requires and checks both stamp fields; any other catalog ignores them, whatever they hold.
   */
  profile?: string;
  /** The version of that profile's rules (`A2uiProfile.profileVersion`). */
  profileVersion?: string;
  /** The root node — usually a `Stack`, `Grid` or `Card`. */
  root: A2uiNode;
}

/** The value shape of one prop in a catalog entry. */
export type A2uiPropType =
  | "string"
  /** Plain text a reader sees, or a data field's name — never markup, a link or a style. */
  | "text"
  | "number"
  | "boolean"
  | "null"
  | "node"
  | "array"
  | "object"
  | "any";

/** What a marked prop points at. An anchor is an element's `id` on a page. */
export type A2uiReferenceKind = "page" | "anchor" | "asset" | "table" | "view";

export interface A2uiPropSchema {
  type: A2uiPropType;
  /** Closed set of allowed values (strings or numbers); `type` is then informational. */
  enum?: (string | number)[];
  required?: boolean;
  /**
   * On a prop of a type: required, unless the boolean prop of this name beside it is `true`.
   * An image needs its `alt`, unless it is `decorative`.
   */
  requiredUnless?: string;
  default?: A2uiJson;
  description?: string;
  /**
   * Kept in the catalog until 7.0.0 (ADR 0042 §8, `DEPRECATION.md`): still validates and
   * still renders. The replacement name lives in `description`, never a second field —
   * a stored or model-generated surface that names this prop must keep working.
   */
  deprecated?: boolean;
  /**
   * A set of alternative shapes a value may take (e.g. `Responsive<T>`, `charts/responsive.ts`:
   * the plain value, or the per-breakpoint `{ base, medium?, narrow? }` object) — valid when
   * it matches AT LEAST ONE. `type` is then informational. Deliberately `anyOf`, not `oneOf`:
   * the JSON Schema `oneOf` keyword rejects a value matching MORE than one alternative, which
   * misfires the moment two alternatives are structurally similar (a published-schema bug,
   * confirmed with ajv — every alternative here is checked independently, overlap and all).
   */
  anyOf?: A2uiPropSchema[];
  /**
   * For `type: "object"`: a closed set of named sub-fields — anything else on the value is
   * rejected, like the surface's own `additionalProperties: false`. Absent, an object-typed
   * prop is checked only shallowly (is it an object?), same as everywhere else in this catalog.
   */
  properties?: Record<string, A2uiPropSchema>;
  /** Names from `properties` that must be present. */
  requiredProperties?: string[];
  /**
   * For `type: "object"`: the schema of every key `properties` does not name — an object
   * keyed by data (a row's columns). Without it, `properties` is a closed set.
   */
  additionalProperties?: A2uiPropSchema;
  /** For `type: "array"`: the schema of every item. Absent, only "is it an array?" is checked. */
  items?: A2uiPropSchema;
  /** For `type: "array"`: the fewest items. */
  minItems?: number;
  /** For `type: "array"`: the most items. */
  maxItems?: number;
  /** For `"string"` and `"text"`: a regular expression (JSON Schema `pattern`) to match. */
  pattern?: string;
  /**
   * The value is also parsed. `"https-url"`, on a `"string"`: an `https` address without
   * credentials. `"site-markdown-1"`, on a `"text"`: rich text (`A2UI_RICH_TEXT_SCHEMA`). Only
   * the validator checks it; the `pattern` beside it is what JSON Schema sees.
   */
  format?: "https-url" | "site-markdown-1";
  /** For `type: "string"` and `"text"`: the most characters. */
  maxLength?: number;
  /**
   * The string names something outside the value: with a `context`, `validateA2uiSurface`
   * reports one that does not exist. An anchor is on the page named by the `"page"` prop
   * beside it (in the same object, not further out), or on the page being checked when there
   * is none. A view is of the table named by the `"table"` prop beside it. In a list, mark the
   * `items`.
   */
  refersTo?: A2uiReferenceKind;
  /** For `type: "number"`: the smallest value. */
  minimum?: number;
  /** For `type: "number"`: the largest value. */
  maximum?: number;
}

/** In `accepts` and `childTypes`: a plain string is welcome, beside the listed types. */
export const A2UI_TEXT_CHILD = "text";

/**
 * A named place for nodes. Its content is stored in the element's `props` under the slot's
 * name: one node, or a list.
 */
export interface A2uiSlotSchema {
  /** Catalog types the slot takes, and `"text"` for a plain string. */
  accepts: string[];
  /** The most nodes. */
  max?: number;
  /** The most characters of a plain string in the slot. */
  maxLength?: number;
  required?: boolean;
  description?: string;
}

/** When an author or an assistant should pick a type, and when not. */
export interface A2uiGuidance {
  use: string;
  avoid: string[];
  /**
   * How to put it together well, beyond what the validator checks. Where the type may sit and
   * what its slots take are `parents` and `slots`, never a sentence here.
   */
  rules?: string[];
  /** One small element of this type. It is valid inside one of the type's `parents`. */
  example?: A2uiElement;
}

/** One catalog type — what an agent may emit for it. */
export interface A2uiCatalogTypeSchema {
  /** Drawn by the renderer itself (`Stack`, `Grid`), not a library component. */
  builtin?: boolean;
  /** May carry `children`. */
  children: boolean;
  /** One line for the agent (rendered by `brand-ui a2ui catalog`). */
  summary?: string;
  /** Prop name → schema. Anything not listed (and not in `A2UI_COMMON_PROPS`) is an error. */
  props: Record<string, A2uiPropSchema>;
  /** Event vocabulary → React handler prop (`click` → `onClick`). */
  events: Record<string, string>;
  /** Where the component comes from (`@elabs-ai/components-ui`) or `"builtin"`. */
  source: string;

  /** Takes a `binding`. Written by `pnpm gen` and `defineSiteProfile`, with the prop itself. */
  binding?: A2uiBindingRule;

  // Composition rules. A profile (`A2uiProfile`) sets them on every type; the general
  // catalog sets none, and a type without them is checked as before.

  /** Named places for nodes, by the prop they are stored under. */
  slots?: Record<string, A2uiSlotSchema>;
  /** What `children` may hold: catalog types, and `"text"` for a plain string. */
  childTypes?: string[];
  /** The types this one may sit in, in `children` or in a slot. Empty: only the root. */
  parents?: string[];
  /** `false`: `props` is the whole list, without `A2UI_COMMON_PROPS`. */
  commonProps?: false;
  /** The most characters of an element's `id`. */
  idMaxLength?: number;
  /** On a root type: the most characters of the surface's `title`. */
  titleMaxLength?: number;
  /** On a root type: the stamp a surface must carry. Without one, a stamp is not checked. */
  stamp?: A2uiProfileStamp;
  /**
   * On a root type: the tree is the content of one document. The validator then warns about a
   * missing title or language and about the order of the headings.
   */
  page?: true;
  /** The headings it draws itself, in reading order, before those of its slots and children. */
  headings?: A2uiHeadingRule[];
  /** `"server"`: complete as static HTML. `"client"`: needs JavaScript to draw. */
  rendering?: "server" | "client";
  /** `"deprecated"`: still valid and still drawn, with a `deprecated-type` warning. */
  status?: "approved" | "deprecated";
  /** On a deprecated type: the type to use instead. */
  replacedBy?: string;
  /** The release phase that needs the type. */
  phase?: "mvp" | "v1";
  guidance?: A2uiGuidance;
}

/** A heading a type draws, for the outline of a page (`core/page.ts`). */
export interface A2uiHeadingRule {
  /**
   * The text prop it shows: `"title"`, or `"features[].title"` for one heading per item. Where
   * there is no text, there is no heading.
   */
  from: string;
  /** From 1 to 6, or the name of the number prop that says it (its `default` when left out). */
  level: number | string;
}

/** How a type takes a `binding` in place of inline data (`binding.ts`, `resolveBindings`). */
export interface A2uiBindingRule {
  /**
   * The prop the rows go to, or a field of one: `"rows"`, `"spec.data"`. Its item schema decides
   * the row: an object keyed by column id, a list of cells, or a closed object (see `fields`).
   */
  rows: string;
  /** The prop that takes the columns as `{ key, label, format? }[]`. */
  columns?: string;
  /** For rows with fixed keys: the key that each column of the binding fills, in order. */
  fields?: string[];
  /** Set by the build: the props above that were required. A binding stands in for them. */
  required?: string[];
}

export type A2uiCatalogSchema = Record<string, A2uiCatalogTypeSchema>;

/** Which rules a stored tree was written against: the two stamp fields of a surface. */
export interface A2uiProfileStamp {
  profile: string;
  /**
   * Semver (`MAJOR.MINOR.PATCH`) of the RULES, not of the package:
   * - major: some tree that validated before no longer does;
   * - minor: every tree that validated before still does, and some new ones do too;
   * - patch: the same trees validate (a description or guidance changed).
   */
  profileVersion: string;
}

/**
 * A named, stricter catalog. `components` is an ordinary catalog schema, so
 * `validateA2uiSurface(tree, profile.components)` checks a tree against it, stamp included.
 */
export interface A2uiProfile extends A2uiProfileStamp {
  components: A2uiCatalogSchema;
}

/**
 * The types that may be a surface's root, or `null` when no type declares `parents` (the
 * general catalog: any node may be the root).
 *
 * Once one type declares `parents` the answer is always a list, so a profile that lost its
 * root type (a host left `Page` out) refuses every tree instead of accepting any root.
 */
export function a2uiRootTypes(catalog: A2uiCatalogSchema): string[] | null {
  const entries = Object.entries(catalog);
  if (!entries.some(([, entry]) => entry.parents)) return null;
  const roots = entries.filter(([, entry]) => entry.parents?.length === 0);
  return (roots.length ? roots : entries.filter(([, entry]) => !entry.parents)).map(([t]) => t);
}

/** The most characters of a surface's `title` under `catalog`: its root types say. */
export function a2uiTitleMaxLength(catalog: A2uiCatalogSchema): number | undefined {
  const limits = (a2uiRootTypes(catalog) ?? []).flatMap((t) => catalog[t]?.titleMaxLength ?? []);
  return limits.length ? Math.min(...limits) : undefined;
}

/** The stamp a surface must carry under `catalog`: its root types say. */
export function a2uiRequiredStamp(catalog: A2uiCatalogSchema): A2uiProfileStamp | undefined {
  return (a2uiRootTypes(catalog) ?? []).flatMap((t) => catalog[t]?.stamp ?? [])[0];
}

const VERSION_PART = "(?:0|[1-9][0-9]*)";

/** Any `MAJOR.MINOR.PATCH`, as a regular expression. */
export const A2UI_PROFILE_VERSION_PATTERN = `^${VERSION_PART}\\.${VERSION_PART}\\.${VERSION_PART}$`;

/**
 * The stamps that rules of `version` can judge, as a regular expression: every version up to
 * its major. The validator and the published schema share it, so they cannot disagree.
 */
export function a2uiReadableVersionPattern(version: string): string {
  const majors = Array.from({ length: Number(version.split(".")[0]) + 1 }, (_, major) => major);
  return `^(?:${majors.join("|")})\\.${VERSION_PART}\\.${VERSION_PART}$`;
}

/**
 * `tree` with the stamp of `profile`, for a host to call before it validates and writes. The
 * input is not changed.
 *
 * Fills in a missing stamp and brings an older one up to date. A stamp that `profile` refuses
 * (another profile, a newer major version, a malformed version) stays as it is, so validation
 * still reports it. A value that is no object is returned as it is.
 */
export function stampProfileVersion<T>(tree: T, { profile, profileVersion }: A2uiProfileStamp): T {
  if (typeof tree !== "object" || tree === null || Array.isArray(tree)) return tree;
  const now = tree as { profile?: unknown; profileVersion?: unknown };
  const readable = new RegExp(a2uiReadableVersionPattern(profileVersion));
  if (now.profile !== undefined && now.profile !== profile) return tree;
  if (
    now.profileVersion !== undefined &&
    !(typeof now.profileVersion === "string" && readable.test(now.profileVersion))
  )
    return tree;
  return { ...tree, profile, profileVersion };
}

/**
 * Props every non-builtin element accepts on top of its own schema: the DOM
 * attributes that are safe for an agent to set. Deliberately NO `className` or
 * `style` — a surface inherits the app's theme and tokens; it never restyles.
 */
export const A2UI_COMMON_PROPS: Record<string, A2uiPropSchema> = {
  id: { type: "string" },
  title: { type: "string" },
  role: { type: "string" },
  hidden: { type: "boolean" },
  lang: { type: "string" },
  dir: { type: "string", enum: ["ltr", "rtl", "auto"] },
  "aria-label": { type: "string" },
  "aria-labelledby": { type: "string" },
  "aria-describedby": { type: "string" },
  "aria-hidden": { type: "boolean" },
};

/** Machine-readable problem codes from `validateA2uiSurface`. */
export type A2uiErrorCode =
  | "invalid-root"
  /** `a2ui`, or a `profileVersion` with a newer major version than this library knows. */
  | "unsupported-version"
  /** `profile` or `profileVersion` is absent where the catalog requires it (`stampProfileVersion`). */
  | "missing-stamp"
  /** The surface was written against another profile. */
  | "wrong-profile"
  | "invalid-node"
  | "unknown-type"
  | "unknown-prop"
  | "missing-prop"
  | "invalid-value"
  | "children-not-allowed"
  | "unknown-event"
  | "invalid-action"
  /** A node or text where its parent does not take it. */
  | "parent-violation"
  /** A node or text a slot does not accept. */
  | "slot-violation"
  | "too-many-in-slot"
  /** Nested deeper than `A2UI_MAX_DEPTH`; nothing below the path was checked. */
  | "too-deep"
  /** An element `id` used before on the page. Only under a catalog with composition rules. */
  | "duplicate-id"
  /** A reference (`refersTo`) the `context` does not know. */
  | "unknown-page"
  | "unknown-anchor"
  | "unknown-asset"
  | "unknown-table"
  | "unknown-view"
  /** Inline data and a `binding` on one node. */
  | "binding-conflict"
  /** From `A2uiSurface`: a link is drawn as plain text, because its target has no address. */
  | "unresolved-link"
  /** From `A2uiSurface`: an image is drawn as its placeholder, because it has no address. */
  | "unresolved-image"
  /** From `renderSurfaceToHtml`: a block is drawn as unavailable, because it has no rows yet. */
  | "unresolved-binding"
  /** From `renderSurfaceToHtml`: a block draws only in a browser, so its place in the HTML is empty. */
  | "not-static"
  /** From `resolveBindings`: the host's resolver threw or rejected. */
  | "resolver-failed"
  /** From `resolveBindings`: the data does not fit the binding or the block. */
  | "invalid-result"
  /** A type marked `status: "deprecated"`. A warning, never an error. */
  | "deprecated-type"
  | "deprecated-prop"
  // Findings about a page that is valid and drawn all the same: warnings, never errors.
  /** The surface has no `title`, or a blank one. Only under a root type marked `page`, like the next. */
  | "missing-title"
  /** The page does not say its language. */
  | "missing-lang"
  | "second-h1"
  /** A heading more than one level below the one before it. */
  | "skipped-heading"
  /** A `role` that only the frame of a document may have, such as `"main"`. */
  | "stray-landmark";

export interface A2uiError {
  /** JSON-pointer-ish path: `root.children[2].props.variant`. */
  path: string;
  /** The path of the NODE that owns the problem (`root.children[2]`) — what a streaming renderer prunes. */
  node: string;
  code: A2uiErrorCode;
  message: string;
}
