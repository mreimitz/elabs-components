/**
 * `brand-ui a2ui` (D2 — the generative-UI path) — agent tooling for A2UI surfaces v1:
 *
 *   catalog [<Type>] [--json]     the types an agent may emit: props, enums, events, children
 *   schema                        the surface JSON Schema (draft 2020-12)
 *   validate <file> [--json]      validate a surface; `path  code  message` per problem, exit 1
 *   example                       a small valid surface to start from
 *   diff <from> <to> [--json]     what changed between two versions of a profile, exit 1 when
 *                                 a stored tree can break (#655)
 *
 * `--profile site-safe` answers catalog / schema / validate for a stored website page
 * instead of the general catalog (#638). `--context <file>` gives validate the site's pages
 * and assets, so that it can report a reference to one that does not exist (#658), and
 * `--host-types <file>` the host's own blocks. `brand-ui audit --site <file>` is `validate`
 * with the site-safe profile (#652).
 *
 * The logic is NOT re-implemented here: it runs the esbuild bundle of the engine-free
 * core in `@elabs-ai/components-ai` (`a2ui.generated.mjs`, written by `pnpm gen`), so the
 * CLI, the hosted MCP and `<A2uiSurface>` can never disagree about what is valid.
 */
import {
  A2UI_CATALOG_SCHEMA,
  A2UI_CATALOG_VERSION,
  A2UI_COMMON_PROPS,
  A2UI_VERSION,
  CHARTS_A2UI_CATALOG_SCHEMA,
  SITE_SAFE_PROFILE,
  buildA2uiProfileSchema,
  buildA2uiSurfaceSchema,
  defineSiteProfile,
  diffA2uiProfiles,
  isProfileVersionStepEnough,
  validateA2uiSurface,
} from "./a2ui.generated.mjs";

/**
 * Every shipped catalog in one map: the ai package's (ui types + builtins) and the
 * charts package's. The CLI and the hosted MCP answer for the whole system; an app
 * binds the halves it installs (`createA2uiCatalog`) and an unbound type fails at render.
 */
export const FULL_CATALOG_SCHEMA = { ...A2UI_CATALOG_SCHEMA, ...CHARTS_A2UI_CATALOG_SCHEMA };

/** The stricter catalogs `--profile` can name. */
export const A2UI_PROFILES = { [SITE_SAFE_PROFILE.profile]: SITE_SAFE_PROFILE };

const catalogOf = (profile) => (profile ? A2UI_PROFILES[profile].components : FULL_CATALOG_SCHEMA);

const PKG_SHORT = {
  builtin: "builtin",
  "@elabs-ai/components-ui": "ui",
  "@elabs-ai/components-charts": "charts",
  "@elabs-ai/components-ai": "ai",
};
const short = (source) => PKG_SHORT[source] ?? source;

export const A2UI_VERB_DOCS = [
  {
    verb: "catalog",
    usage: "brand-ui a2ui catalog [<Type>] [--profile site-safe] [--json]",
    does: "Lists every type an agent may emit in a surface — props with enums and defaults, required props, events (`on.click` → the host action), whether it takes children — or the full entry for one type. `--profile site-safe` lists the blocks a stored website page may use, with slots, parents and guidance.",
  },
  {
    verb: "schema",
    usage: "brand-ui a2ui schema [--profile site-safe]",
    does: "Prints the A2UI surface v1 JSON Schema (draft 2020-12; also published as `@elabs-ai/components-ai/a2ui/schema.json`) — feed it to a structured-output mode. With `--profile site-safe`, the page schema (`@elabs-ai/components-ai/a2ui/site-safe.schema.json`).",
  },
  {
    verb: "validate",
    usage:
      "brand-ui a2ui validate <file> [--profile site-safe [--context <file>] [--host-types <file>]] [--json]",
    does: "Runs `validateA2uiSurface`: one `path code message` line per blocking error (unknown type/prop/event, enum value, missing required prop, children on a leaf) — exit 1 when any. Non-blocking issues (a deprecated prop; on a page, a missing title or language, a second level-1 heading, a skipped heading level) print separately as warnings and never fail the surface. `--context` names a JSON file with the site's `pages` and `assets`; without it the output says that page links and asset references were not checked. `--host-types` names a JSON file with the options an app passes to `defineSiteProfile` (`hostNamespace`, `hostTypes`, `allow`). `brand-ui audit --site <file>` is this command with `--profile site-safe`.",
  },
  {
    verb: "example",
    usage: "brand-ui a2ui example",
    does: "Prints a small valid surface (Card → Grid of MetricCards → Button with an `on.click` action) to start from.",
  },
  {
    verb: "diff",
    usage: "brand-ui a2ui diff <from> <to> [--json]",
    does: "Compares two versions of a profile and lists every change, each marked breaking or not for the trees stored under `<from>`, with the version step it needs — exit 1 when any is breaking. Each side is a profile file (`node_modules/@elabs-ai/components-ai/schemas/profiles/site-safe.1.0.0.json`) or `site-safe`, the one in this CLI.",
  },
];

export const A2UI_VERBS = A2UI_VERB_DOCS.map((d) => d.verb);

export const A2UI_USAGE =
  "usage: brand-ui a2ui <catalog [<Type>]|schema|validate <file>|example|diff <from> <to>> [--profile site-safe] [--context <file>] [--host-types <file>] [--json]\n" +
  "  validate exits 1 when the surface is invalid, diff when a stored tree can break; <from>, <to>: a profile file or site-safe\n" +
  "  Agent tooling for A2UI surfaces v1 — an agent-designed screen as data, rendered by <A2uiSurface>";

/** The generated SKILL.md region: the verb table an agent reads before emitting a surface. */
export function renderA2uiSkillTable() {
  const rows = A2UI_VERB_DOCS.map((d) => `| \`${d.usage.replaceAll("|", "\\|")}\` | ${d.does} |`);
  return [
    "> **Generated** by `pnpm gen` from the CLI's a2ui module — edit there, not here.",
    "",
    "| Command | What it does |",
    "| --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

/** A small, valid surface — the shape an agent copies. */
export const A2UI_EXAMPLE = {
  a2ui: A2UI_VERSION,
  title: "Order 4711",
  root: {
    type: "Card",
    children: [
      {
        type: "CardHeader",
        children: [
          { type: "CardTitle", children: ["Order 4711"] },
          { type: "CardDescription", children: ["Placed today · awaiting approval"] },
          {
            type: "CardAction",
            children: [{ type: "StatusBadge", props: { status: "awaiting-approval" } }],
          },
        ],
      },
      {
        type: "CardContent",
        children: [
          {
            type: "Grid",
            props: { columns: 3 },
            children: [
              {
                type: "MetricCard",
                props: { label: "Total", value: 1240, valueFormat: "currency", currency: "EUR" },
              },
              { type: "MetricCard", props: { label: "Lines", value: 3 } },
              {
                type: "MetricCard",
                props: {
                  label: "Margin",
                  value: 0.31,
                  valueFormat: "percent",
                  delta: "+2.1 pts",
                  deltaDirection: "up",
                },
              },
            ],
          },
        ],
      },
      {
        type: "CardFooter",
        children: [
          {
            type: "Stack",
            props: { direction: "row", gap: "sm", justify: "end" },
            children: [
              {
                type: "Button",
                props: { variant: "outline" },
                on: { click: { name: "open-order", payload: { id: 4711 } } },
                children: ["Open"],
              },
              {
                type: "Button",
                on: { click: { name: "approve", payload: { id: 4711 } } },
                children: ["Approve"],
              },
            ],
          },
        ],
      },
    ],
  },
};

/**
 * The generated docs-page region: every catalog type as a Markdown table an agent (or a
 * developer) can scan — accepts, events, props with enums. MDX-safe: no bare `<`/`{`.
 */
export function renderA2uiCatalogTable() {
  const esc = (v) =>
    String(v)
      .replace(/\|/g, "\\|")
      .replace(/[<>{}]/g, (c) => `\\${c}`);
  const propCell = (props) =>
    Object.entries(props)
      .map(([n, p]) => `\`${n}${p.required ? "" : "?"}\`: ${esc(shapeText(p))}`)
      .join(" · ") || "—";
  const rows = Object.entries(FULL_CATALOG_SCHEMA).map(([t, e]) => {
    const accepts = [
      e.children ? "children" : "",
      ...Object.keys(e.events).map((ev) => `\`on.${ev}\``),
    ]
      .filter(Boolean)
      .join(", ");
    return `| \`${t}\` | ${accepts || "—"} | ${propCell(e.props)} |`;
  });
  return [
    "> **Generated** by `pnpm gen` from the A2UI catalog (`catalog.source.json` + the manifest) — edit there, not here.",
    "",
    `${Object.keys(A2UI_CATALOG_SCHEMA).length} types, protocol \`"a2ui": "${A2UI_VERSION}"\`. Every non-builtin type also accepts ${Object.keys(
      A2UI_COMMON_PROPS,
    )
      .map((k) => `\`${k}\``)
      .join(", ")}.`,
    "",
    "| Type | Accepts | Props |",
    "| --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

/**
 * A short, human shape string for a prop — `"number"`, `"'a' | 'b'"`, or an `anyOf`'s
 * alternatives flattened with `|` (`plotHeight` reads as its real union, never
 * collapsed to a bare `number`). Mirrors `core/validate.ts`'s `describeShape` compact style.
 */
function shapeText(p) {
  if (p.enum) return p.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (p.anyOf) return p.anyOf.map(shapeText).join(" | ");
  if (p.properties) {
    const parts = Object.keys(p.properties).map((k) =>
      p.requiredProperties?.includes(k) ? k : `${k}?`,
    );
    return `{ ${parts.join(", ")} }`;
  }
  return p.type;
}

/** The JSON Schema object (identical to `@elabs-ai/components-ai/a2ui/schema.json`). */
export function a2uiSchema(profile) {
  return profile
    ? buildA2uiProfileSchema(A2UI_PROFILES[profile])
    : buildA2uiSurfaceSchema(FULL_CATALOG_SCHEMA);
}

/** The catalog schema (per type), or one type's entry (`null` when unknown). */
export function a2uiCatalog(type, profile) {
  const catalog = catalogOf(profile);
  if (!type) return catalog;
  return catalog[type] ?? null;
}

/** `validateA2uiSurface` over a parsed value: `{ ok, errors, warnings }` (ADR 0042 §8 —
 *  `errors` is blocking-only, `warnings` (e.g. a deprecated prop) never flips `ok`). */
export function validateSurface(input, profile, context, catalog = catalogOf(profile)) {
  const { ok, errors, warnings, references } = validateA2uiSurface(input, catalog, { context });
  return { ok, errors, warnings, ...(references ? { references } : {}) };
}

/**
 * The catalog of `profile` with a host's own blocks: `options` is a parsed `--host-types` file,
 * what an app passes to `defineSiteProfile`. It is data, so nothing of the host runs here.
 * Throws for a block that the library refuses too.
 */
export function hostCatalog(profile, options) {
  const keys = ["hostNamespace", "hostTypes", "allow"];
  const known =
    typeof options === "object" && options !== null && !Array.isArray(options)
      ? Object.keys(options).every((key) => keys.includes(key))
      : false;
  if (!known) throw new Error(`takes only ${keys.map((key) => `"${key}"`).join(", ")}`);
  return defineSiteProfile(A2UI_PROFILES[profile], options).components;
}

/** What is wrong with a parsed `--context` file, or null. */
export function contextProblem(context) {
  const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === "string");
  const isPage = (p) => isRecord(p) && typeof p.id === "string" && isStrings(p.anchors);
  if (!isRecord(context) || !Array.isArray(context.pages) || !context.pages.every(isPage))
    return 'needs "pages": [{ "id": "…", "anchors": ["…"] }]';
  if (!isRecord(context.assets)) return 'needs "assets": { "<asset id>": {} }';
  const { tables = {} } = context;
  const isTable = (t) => isRecord(t) && (t.views === undefined || isStrings(t.views));
  return isRecord(tables) && Object.values(tables).every(isTable)
    ? null
    : 'needs "tables": { "<table id>": { "views": ["…"] } }';
}

const propLine = (name, p) => {
  const bits = [shapeText(p)];
  if (p.requiredUnless) bits.push(`required unless ${p.requiredUnless}`);
  if (p.default !== undefined) bits.push(`default ${JSON.stringify(p.default)}`);
  return `      ${name}${p.required ? "" : "?"}: ${bits.join(" · ")}${p.description ? ` — ${p.description}` : ""}`;
};

/** One line per type, or the full entry for one type. */
export function renderCatalogText(catalog, type, profile) {
  if (type) {
    const entry = catalog[type];
    if (!entry) {
      return `a2ui: unknown type "${type}". Types: ${Object.keys(catalog).join(", ")}`;
    }
    const lines = [`${type}  (${entry.source}${entry.children ? " · takes children" : ""})`];
    if (entry.status === "deprecated") lines.push(`  deprecated: use ${entry.replacedBy}`);
    if (entry.summary) lines.push(`  ${entry.summary}`);
    const props = Object.entries(entry.props);
    lines.push(`  props${props.length ? ":" : ": none beyond the common DOM props"}`);
    for (const [name, p] of props) lines.push(propLine(name, p));
    for (const [name, slot] of Object.entries(entry.slots ?? {})) {
      const bits = [`slot for ${slot.accepts.join(" | ")}`];
      if (slot.max !== undefined) bits.push(`at most ${slot.max}`);
      lines.push(
        `      ${name}${slot.required ? "" : "?"}: ${bits.join(" · ")}${slot.description ? ` — ${slot.description}` : ""}`,
      );
    }
    if (entry.childTypes) lines.push(`  children: ${entry.childTypes.join(", ")}`);
    if (entry.parents) lines.push(`  sits in: ${entry.parents.join(", ") || "the root only"}`);
    for (const { from, level } of entry.headings ?? [])
      lines.push(`  heading: ${from}, level ${level}`);
    if (entry.rendering) lines.push(`  rendering: ${entry.rendering}`);
    if (entry.guidance) {
      lines.push(`  use: ${entry.guidance.use}`);
      lines.push(`  avoid: ${entry.guidance.avoid.join("; ")}`);
      for (const rule of entry.guidance.rules ?? []) lines.push(`  rule: ${rule}`);
      if (entry.guidance.example)
        lines.push(`  example: ${JSON.stringify(entry.guidance.example)}`);
    }
    if (!entry.builtin && entry.commonProps !== false) {
      lines.push(`  also: ${Object.keys(A2UI_COMMON_PROPS).join(", ")}`);
    }
    const events = Object.entries(entry.events);
    if (events.length) {
      lines.push(
        `  events (bind with "on": { "<event>": { "name": "<host action>", "payload"?: … } }):`,
      );
      for (const [ev, handler] of events) lines.push(`      ${ev} → ${handler}`);
    }
    return lines.join("\n");
  }
  const width = Math.max(...Object.keys(catalog).map((t) => t.length));
  const rows = Object.entries(catalog).map(([t, e]) => {
    const props = Object.keys(e.props);
    const marks = [e.children ? "children" : "", ...Object.keys(e.events).map((ev) => `on.${ev}`)]
      .filter(Boolean)
      .join(", ");
    const shown = props.slice(0, 6).join(", ") + (props.length > 6 ? `, +${props.length - 6}` : "");
    return `  ${t.padEnd(width)}  ${short(e.source).padEnd(8)}  ${(marks || "—").padEnd(28)}  ${shown || "—"}`;
  });
  if (profile) {
    const { profileVersion } = A2UI_PROFILES[profile];
    return [
      `A2UI ${profile} profile ${profileVersion} — ${Object.keys(catalog).length} blocks a stored page may use. Nothing else is accepted.`,
      `A page is { "a2ui": "${A2UI_VERSION}", "profile": "${profile}", "profileVersion": "${profileVersion}", "title"?, "root": <element> }. The stamp is required.`,
      "",
      `  ${"type".padEnd(width)}  ${"package".padEnd(8)}  ${"accepts".padEnd(28)}  props (first six)`,
      ...rows,
      "",
      `Details: brand-ui a2ui catalog <Type> --profile ${profile} · schema: brand-ui a2ui schema --profile ${profile}`,
    ].join("\n");
  }
  return [
    `A2UI catalog v${A2UI_CATALOG_VERSION} — ${Object.keys(catalog).length} types an agent may emit (protocol "a2ui": "${A2UI_VERSION}").`,
    `Packages: ui + builtins render with <A2uiSurface>'s default catalog (@elabs-ai/components-ai); charts types need the app to merge CHARTS_A2UI_BINDINGS (@elabs-ai/components-charts) via createA2uiCatalog.`,
    `A surface is { "a2ui": "1", "title"?, "root": <node> }; a node is a string or { "type", "id"?, "props"?, "children"?, "on"? }.`,
    `Interaction: "on": { "click": { "name": "approve", "payload": { … } } } → the host's onAction. No code, no className, no style.`,
    "",
    `  ${"type".padEnd(width)}  ${"package".padEnd(8)}  ${"accepts".padEnd(28)}  props (first six)`,
    ...rows,
    "",
    "Details: brand-ui a2ui catalog <Type> · schema: brand-ui a2ui schema · start: brand-ui a2ui example",
  ].join("\n");
}

/** One `path  code  message` row per problem, aligned within its own list. */
const problemRows = (list) => {
  const width = Math.max(...list.map((e) => e.path.length));
  const codeWidth = Math.max(...list.map((e) => e.code.length));
  return list.map((e) => `  ${e.path.padEnd(width)}  ${e.code.padEnd(codeWidth)}  ${e.message}`);
};

/**
 * `errors` (blocking — exit 1 when any) and `warnings` (e.g. a deprecated prop; a valid
 * surface can still carry these) print as separate sections — ADR 0042 §8, never merged:
 * a surface with only warnings is still "valid".
 */
export function renderValidationText(file, result) {
  const warnings = result.warnings ?? [];
  const warningBlock = warnings.length
    ? [
        `${warnings.length} ${warnings.length === 1 ? "warning" : "warnings"}:`,
        ...problemRows(warnings),
      ]
    : [];
  if (result.references === "not-run")
    warningBlock.push("page links and asset references were not checked: pass --context <file>");
  if (result.ok) {
    if (!warningBlock.length) return `${file}: valid A2UI surface v${A2UI_VERSION}`;
    return [`${file}: valid A2UI surface v${A2UI_VERSION}`, ...warningBlock].join("\n");
  }
  const noun = result.errors.length === 1 ? "error" : "errors";
  return [
    `${file}: ${result.errors.length} ${noun}`,
    ...problemRows(result.errors),
    ...warningBlock,
  ].join("\n");
}

/** What is wrong with a parsed profile file, or null. */
export function profileProblem(profile) {
  const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  const isEntry = (e) => isRecord(e) && isRecord(e.props) && isRecord(e.events);
  if (!isRecord(profile) || typeof profile.profile !== "string" || !isRecord(profile.components))
    return 'is no profile: it needs "profile", "profileVersion" and "components"';
  if (!/^\d+\.\d+\.\d+$/.test(profile.profileVersion))
    return 'needs "profileVersion": MAJOR.MINOR.PATCH';
  const broken = Object.entries(profile.components).find(([, entry]) => !isEntry(entry));
  return broken ? `has no "props" or "events" on "${broken[0]}"` : null;
}

/** `diffA2uiProfiles`, and whether the version number went up far enough for the changes. */
export function diffProfiles(from, to) {
  const diff = diffA2uiProfiles(from, to);
  return { ...diff, versionOk: isProfileVersionStepEnough(diff) };
}

/** Breaking changes first, one row each: where, what kind, what it means. */
export function renderProfileDiffText(diff) {
  const { profile, from, to, changes, requiredStep, versionStep, versionOk } = diff;
  const head = `${profile} ${from} → ${to}`;
  if (!changes.length) return `${head}: no changes`;
  const where = (c) => [c.type, c.prop].filter(Boolean).join(".") || "(surface)";
  const rows = (title, list) => {
    if (!list.length) return [];
    const width = Math.max(...list.map((c) => where(c).length));
    const kindWidth = Math.max(...list.map((c) => c.kind.length));
    return [
      `${title}:`,
      ...list.map((c) => `  ${where(c).padEnd(width)}  ${c.kind.padEnd(kindWidth)}  ${c.message}`),
    ];
  };
  const breaking = changes.filter((c) => c.breaking);
  const step = { none: "the same version", backward: "an older version" }[versionStep];
  return [
    `${head}: ${changes.length} ${changes.length === 1 ? "change" : "changes"}, ${breaking.length} breaking`,
    ...rows("breaking (a stored tree can stop validating)", breaking),
    ...rows(
      "not breaking",
      changes.filter((c) => !c.breaking),
    ),
    `needs a ${requiredStep} version${versionOk ? "" : `, but ${to} is ${step ?? `only a ${versionStep}`}`}`,
  ].join("\n");
}
