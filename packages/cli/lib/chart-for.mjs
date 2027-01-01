/**
 * @elabs-ai/components-cli — `chart-for` : rank chart containers by data shape (RM-040).
 *
 * The engine behind `brand-ui chart-for "<data shape>"` (bin/brand-ui.mjs) and the
 * `chart_for` MCP tool (lib/mcp.mjs). Both are thin renderers over
 * {@link matchChartFor}, which is a PURE function over the manifest — no
 * filesystem, no network, no LLM call, so it is unit-testable without either
 * caller and its ranking is reproducible from the manifest alone.
 *
 * WHERE THE DATA COMES FROM: `dataShapes` / `avoidWhen` / `targets` are NOT
 * authored here or anywhere in `@elabs-ai/components-cli` — they are generated
 * at `pnpm gen` time. For a component ADR 0042 §5 gives a `ComponentDefinition`
 * (a chart/part/surface kind), all three are read off that definition's entry
 * in the committed snapshot (`packages/cli/lib/definitions.generated.json`,
 * joined into the manifest's `intent` map by `collectChartDataShapes` in
 * `./core.mjs`); `targets` (RM-199) is what the snapshot alone can answer —
 * dataShapes/avoidWhen are still authored as `@dataShape`/`@avoidWhen` JSDoc,
 * which `gen-definitions.mjs` extracts (`extractChartDataShapes`) when it
 * builds the snapshot, so this module never re-parses source itself. A
 * component with no definition yet (a cross-cutting device, not a chart/part/
 * surface kind) still gets its docblock parsed directly, so it is never
 * silently dropped for lacking one. This module only READS
 * `manifest.packages[pkg].intent[Name]` — it has no way to invent a candidate
 * a container's own source doesn't declare. See
 * `skills/brand-ui/reference/chart-selection.md` for the authored shape →
 * container table this mechanism is meant to serve (its "key props" cell is
 * generated from the same snapshot, `packages/cli/lib/chart-selection-docs.mjs`).
 *
 * RANKING, deliberately legible — two kinds of point, both reproducible by hand:
 *   1. a LITERAL point: a word the caller typed that the container's own
 *      `@dataShape` also uses (singular/plural folded);
 *   2. a ROLE point: callers describe their DATA ("revenue by month by region"),
 *      docblocks describe SHAPES ("measures over continuous time"). {@link ROLES}
 *      names the five roles both vocabularies share — measure, time, category,
 *      geography, part-to-whole. A query word that did not match literally still
 *      earns one point when it and the shape speak of the same role. Without this
 *      the example above returned ONE candidate (ChoroplethChart, on "region") and
 *      no time-series chart at all.
 *   A role point is 1 when the shape names the role outright ("time", "measure"),
 *   0.75 when it only implies it ("periods", "metric") — general charts lead,
 *   specialists follow.
 *   Two structural rules:
 *   - when the query has a time dimension and a shape has none, that candidate
 *     is scaled by 0.75 — a chart that cannot show time should not outrank one
 *     that can;
 *   - when the query reads as measure × time, a shape whose own statement NAMES
 *     both ("measures over continuous time") is the general time-series chart
 *     and earns +0.5, so it leads the specialists it would otherwise tie with
 *     (two time points per category, a calendar grid).
 * The roles read out of the query are printed ("read as: …") so the ranking is
 * never a black box.
 *
 * The literal pass, as before: a query is tokenized into lowercase words, stop-
 * words dropped; each candidate's SCORE is the count of query tokens that also
 * appear as whole tokens in its best-matching `dataShape` string. No fuzzy
 * matching, no stemming, no weighting by field length — every point in a
 * candidate's score is a word the caller typed and the container's own
 * docblock also uses, so the ranking is legible from the query and the source
 * text alone, never a black box. Ties break on component name (alphabetical)
 * so the order is stable across a manifest regeneration that reorders packages.
 *
 * REGISTRY BLOCKS (#572): {@link matchBlocksFor} scores copy-own blocks with the same
 * function, over the `dataShapes` authored in `registry/registry.items.json`. They are a
 * SEPARATE list with its own limit, never merged into the chart candidates: a block is
 * installed and owned, not imported, and it must not push a chart out of the top five.
 */

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "for",
  "and",
  "or",
  "by",
  "per",
  "in",
  "on",
  "to",
  "with",
  "is",
  "are",
  "vs",
]);

const singular = (w) =>
  w.length > 4 && w.endsWith("ies")
    ? `${w.slice(0, -3)}y`
    : w.length > 3 && w.endsWith("s") && !w.endsWith("ss")
      ? w.slice(0, -1)
      : w;

/** Lowercase word tokens (letters/digits only), stopwords + single chars dropped, plurals folded. */
function meaningfulTokens(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(singular);
}

/** The five roles a data description and a chart-shape description share. */
export const ROLES = {
  measure:
    "measure metric value numeric revenue sale count volume amount cost profit spend price rate total number kpi score quantity margin budget order user",
  time: "time date day daily week weekly weekday month monthly quarter quarterly year yearly annual hour hourly minute period timeline trend calendar",
  category:
    "category categorical segment group grouped product team customer channel department type status region country state city entity named",
  geography: "geographic geography geo region country state city map territory location postcode",
  "part-to-whole": "part whole share proportion percentage percent breakdown composition mix",
};
/** The word(s) that NAME each role outright. */
const ROLE_NAMES = {
  measure: ["measure"],
  time: ["time"],
  category: ["category", "categorical"],
  geography: ["geographic", "geography"],
  "part-to-whole": ["whole", "part"],
};
const ROLE_SETS = Object.entries(ROLES).map(([role, words]) => [role, new Set(words.split(" "))]);

/** The roles a token list speaks of. */
function rolesOf(tokens) {
  const out = new Set();
  for (const [role, set] of ROLE_SETS) if (tokens.some((t) => set.has(t))) out.add(role);
  return out;
}

/** Roles read out of a query — exported for the renderers' "read as:" line. */
export function queryRoles(query) {
  return [...rolesOf(meaningfulTokens(query))];
}

/**
 * Literal overlap + role overlap (module docblock). A role scores only through
 * query words that did NOT match literally, so a word is never counted twice.
 */
function overlapScore(queryTokens, shapeText) {
  const shapeList = meaningfulTokens(shapeText);
  const shapeTokens = new Set(shapeList);
  let score = 0;
  const unmatched = [];
  for (const t of new Set(queryTokens)) {
    if (shapeTokens.has(t)) score++;
    else unmatched.push(t);
  }
  // Roles are read from the shape's own statement, not from its illustrations:
  // "(weekday by hour, for example)" and "— ticket volume, event counts" are
  // examples of a two-category grid, they do not make a heatmap a time series.
  const head = String(shapeText || "")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s[—–]\s/)[0];
  // In a SHAPE, "region" means a map, not just another category.
  const geo = ROLE_SETS.find(([role]) => role === "geography")[1];
  const categorySet = ROLE_SETS.find(([role]) => role === "category")[1];
  const headTokens = meaningfulTokens(head);
  const shapeRoles = rolesOf(headTokens);
  if (!headTokens.some((t) => !geo.has(t) && categorySet.has(t))) shapeRoles.delete("category");
  // A shape that NAMES the role ("measures over continuous time") states the
  // general case and earns the full point; one that only implies it ("rank of
  // entities over ordered periods") is a specialisation and earns 0.75 — so the
  // general-purpose chart leads and the specialist follows.
  for (const role of rolesOf(unmatched))
    if (shapeRoles.has(role))
      score += headTokens.some((t) => ROLE_NAMES[role].includes(t)) ? 1 : 0.75;
  // The time rule: the query's time words found no home in this shape at all.
  const timeSet = ROLE_SETS.find(([role]) => role === "time")[1];
  const timeWords = [...new Set(queryTokens)].filter((t) => timeSet.has(t));
  if (
    score &&
    timeWords.length &&
    timeWords.every((t) => unmatched.includes(t)) &&
    !shapeRoles.has("time")
  )
    score *= 0.75;
  // The general time-series rule (module docblock): measure × time in the query,
  // and a shape that names both outright.
  const asked = rolesOf([...new Set(queryTokens)]);
  if (
    score &&
    asked.has("measure") &&
    asked.has("time") &&
    headTokens.includes("measure") &&
    headTokens.includes("time")
  )
    score += 0.5;
  return { score, density: score / Math.max(shapeList.length, 1) };
}

/**
 * @typedef {object} ChartForTarget
 * @property {string} id     the target's id, e.g. "x"
 * @property {string} label  a human label, e.g. "Column"
 * @property {string} role   "dimension" | "measure"
 */

/**
 * @typedef {object} ChartForCandidate
 * @property {"component"} kind      an importable component (a block carries `"block"`)
 * @property {string} name           the chart container's export name, e.g. "HeatmapChart"
 * @property {string} pkg            the package it ships from, e.g. "@elabs-ai/components-charts"
 * @property {number} score          overlap score (see module docblock) — always > 0
 * @property {string} matchedShape   the container's OWN `@dataShape` text that scored highest
 * @property {string|null} avoidWhen the container's `@avoidWhen` text, when it declared one
 * @property {ChartForTarget[]|null} targets
 *   what the container can bind data to (ADR 0042 §5, RM-199) — read straight off the
 *   component's own definition in the snapshot, `null` for a container with no definition
 *   yet. The exact PROP names to set are `skills/brand-ui/reference/chart-selection.md`'s
 *   job (generated from the same snapshot); this is the shape-matching half — which data
 *   ROLES the container needs, so a candidate's fit is legible without opening the source.
 */

/**
 * @typedef {object} ChartForBlock
 * @property {"block"} kind          a copy-own registry block: `shadcn add` it, never import it
 * @property {string} name           the registry item name, e.g. "kpi-movers-01"
 * @property {string} title          the item's human title
 * @property {number} score          same overlap score as a chart candidate — always > 0
 * @property {string} matchedShape   the block's own `dataShapes` text that scored highest
 */

/**
 * The ONE shape that matches the query best — never an average across shapes the query
 * didn't ask about — so the text quoted back is exactly why the entry ranked where it did.
 */
function bestShape(queryTokens, shapes) {
  let best = null;
  shapes.forEach((shape, index) => {
    const { score, density } = overlapScore(queryTokens, shape);
    if (score > 0 && (!best || score > best.score)) best = { shape, score, density, index };
  });
  return best;
}

/**
 * Equal scores: the shape that is MORE ABOUT the query (points per shape word) leads —
 * "measures over continuous time" beats a long docblock that merely mentions time — then
 * the name, so the order is stable.
 */
const byRank = (a, b) => b.score - a.score || b.density - a.density || a.name.localeCompare(b.name);

/**
 * Rank chart containers against a free-text data-shape query.
 *
 * @param {object|null} manifest       `loadManifest(root)` — reads `packages[*].intent`
 * @param {string} query               free text or shape keywords, e.g. "weekday by hour ticket volume"
 * @param {{ limit?: number }} [opts]  `limit` — max candidates returned (default 5)
 * @returns {ChartForCandidate[]}      ranked, highest score first; empty when the
 *   query has no meaningful tokens, the manifest is absent, or nothing scored.
 */
export function matchChartFor(manifest, query, { limit = 5 } = {}) {
  const queryTokens = meaningfulTokens(query);
  if (!manifest || typeof manifest !== "object" || !queryTokens.length) return [];
  const candidates = [];
  for (const [pkgName, pkg] of Object.entries(manifest.packages || {})) {
    const intent = pkg?.intent || {};
    for (const [name, meta] of Object.entries(intent)) {
      const shapes = meta?.dataShapes;
      if (!Array.isArray(shapes) || !shapes.length) continue;
      const best = bestShape(queryTokens, shapes);
      if (best) {
        // avoidWhens is index-paired with dataShapes; a container with fewer
        // avoid-whens than shapes falls back to its last declared one, never to a
        // sibling shape's criterion by accident.
        const avoidWhens = Array.isArray(meta.avoidWhens) ? meta.avoidWhens : null;
        candidates.push({
          kind: "component",
          name,
          pkg: pkgName,
          score: best.score,
          matchedShape: best.shape,
          avoidWhen: avoidWhens?.[best.index] ?? avoidWhens?.at(-1) ?? meta.avoidWhen ?? null,
          targets: Array.isArray(meta.targets) && meta.targets.length ? meta.targets : null,
          density: best.density,
        });
      }
    }
  }
  candidates.sort(byRank);
  return candidates.slice(0, limit).map(({ density: _density, ...c }) => c);
}

/**
 * Rank copy-own registry blocks against the same query, by the same score.
 *
 * @param {object|null} manifest       `loadManifest(root)` — reads `registry[].dataShapes`
 * @param {string} query               free text or shape keywords
 * @param {{ limit?: number }} [opts]  `limit` — max blocks returned (default 5)
 * @returns {ChartForBlock[]}          ranked, highest score first; empty when nothing scored
 */
export function matchBlocksFor(manifest, query, { limit = 5 } = {}) {
  const queryTokens = meaningfulTokens(query);
  if (!Array.isArray(manifest?.registry) || !queryTokens.length) return [];
  const blocks = [];
  for (const { name, title, dataShapes } of manifest.registry) {
    if (!Array.isArray(dataShapes)) continue;
    const best = bestShape(queryTokens, dataShapes);
    if (best)
      blocks.push({
        kind: "block",
        name,
        title: title || "",
        score: best.score,
        matchedShape: best.shape,
        density: best.density,
      });
  }
  return blocks
    .sort(byRank)
    .slice(0, limit)
    .map(({ density: _density, ...b }) => b);
}

/**
 * DEVICE hints (ADR 0040, RM-146): after the SHAPE picks a container, a query that names a
 * norm, a direction, a forecast, a crowd of categories or a selection is asking for one of the
 * cross-cutting props, not for a different chart. Same legibility rule as the ranking: a hint
 * fires only on a word the caller typed (plurals folded), listed here in full; it never changes
 * the ranking. The advice behind each line is `skills/brand-ui/reference/chart-selection.md`
 * § "Analytics, scrolling and selection".
 */
export const DEVICE_HINTS = [
  {
    words: ["target", "benchmark", "average", "mean", "median", "goal", "plan", "quota", "norm"],
    hint: 'analytics={[{ kind: "line", value: "mean" }]} — a computed reference line (a number for a fixed target)',
  },
  {
    words: ["spread", "percentile", "quartile", "variability", "band"],
    hint: 'analytics={[{ kind: "band", spread: { percentiles: [25, 75] } }]} — the normal spread as a band',
  },
  {
    words: ["trend", "trending", "direction", "regression", "fit"],
    hint: 'analytics={[{ kind: "trend", model: "linear" }]} — a fitted trend line with a legend entry',
  },
  {
    words: ["moving", "rolling", "smooth", "smoothed", "noisy", "noise"],
    hint: 'analytics={[{ kind: "window", k: 7 }]} — a rolling mean over noisy rows',
  },
  {
    words: ["forecast", "projection", "predict", "prediction", "outlook", "next"],
    hint: 'analytics={[{ kind: "forecast", horizon: 6, season: 12 }]} — needs at least 2 seasons of rows',
  },
  {
    words: ["many", "scroll", "scrolling", "hundred", "hundreds", "long"],
    hint: 'scrollbar="auto" maxVisibleItems={16} — scroll a long category axis (facet instead past 6 series)',
  },
  {
    words: ["select", "selection", "lasso", "brush", "linked", "filter", "drill"],
    hint: 'selectionGestures={["range"]} on axes, ["lasso", "rect"] on points + onSelectionIntent',
  },
];

/** The device hints a query asks for, in {@link DEVICE_HINTS} order. */
export function deviceHints(query) {
  const tokens = new Set(meaningfulTokens(query));
  return DEVICE_HINTS.filter((d) => d.words.some((w) => tokens.has(singular(w)))).map(
    (d) => d.hint,
  );
}

/**
 * One target's prop text for the `binds:` line — a container prop, a child part's
 * (`Part.prop`), or a data-row field path (`data[].label`) for a `{ field }` target.
 * Every `{ field }` target in the package today binds against the
 * default-named `data` array prop; this module reads no `contract.dataProp` because it
 * takes no imports at all (see the module docblock) — a future family with a
 * differently-named array prop and `{ field }` targets would need that threaded through
 * the manifest first.
 */
function targetPropText(target) {
  const from = target?.from ?? {};
  if (from.part && from.prop) return `${from.part}.${from.prop}`;
  if (from.prop) return from.prop;
  if (from.field) return `data[].${from.field}`;
  return null;
}

/** The copy-own block section: how to install one, then the ranked blocks. */
function blockLines(blocks, registryBase) {
  if (!blocks.length) return [];
  return [
    "",
    "copy-own registry blocks (not importable — you install and own the code):",
    `  npx shadcn@latest add ${registryBase}/<block>.json`,
    ...blocks.flatMap((b) => [
      `  - ${b.name}  (registry block, score ${b.score}) — ${b.title}`,
      `     shape: ${b.matchedShape}`,
    ]),
  ];
}

/**
 * Render {@link matchChartFor}'s and {@link matchBlocksFor}'s output as the compact text both
 * the CLI and the MCP tool print. `registryBase` is where the caller's registry is served.
 */
export function renderChartForText(
  query,
  candidates,
  { blocks = [], registryBase = "<registry-url>" } = {},
) {
  if (!candidates.length) {
    return [
      `chart-for "${query}": no chart container declared a matching @dataShape.`,
      `Try different keywords, or see skills/brand-ui/reference/chart-selection.md for the full table.`,
      ...blockLines(blocks, registryBase),
    ].join("\n");
  }
  const lines = [`chart-for "${query}" — ${candidates.length} candidate(s), ranked:`];
  const roles = queryRoles(query);
  if (roles.length) lines.push(`  read as: ${roles.join(" × ")}`);
  candidates.forEach((c, i) => {
    lines.push(`  ${i + 1}. ${c.name}  (${c.pkg}, score ${c.score})`);
    lines.push(`     shape: ${c.matchedShape}`);
    if (c.targets?.length)
      lines.push(
        `     binds: ${c.targets
          .map((t) => {
            const prop = targetPropText(t);
            return prop ? `${t.label} → ${prop} (${t.role})` : `${t.label} (${t.role})`;
          })
          .join(", ")}`,
      );
    if (c.avoidWhen) lines.push(`     avoid when: ${c.avoidWhen}`);
  });
  const hints = deviceHints(query);
  if (hints.length) {
    lines.push("", "also consider (props, not other charts):");
    for (const hint of hints) lines.push(`  + ${hint}`);
  }
  lines.push(...blockLines(blocks, registryBase));
  lines.push(
    "",
    "Per the chart-selection rules: compare at least 3 candidates and write down why the",
    "others lost — see skills/brand-ui/reference/chart-selection.md.",
  );
  return lines.join("\n");
}
