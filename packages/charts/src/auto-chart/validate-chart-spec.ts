/**
 * validate-chart-spec.ts — checks an untrusted `ChartSpec` (an agent's JSON, a
 * saved dashboard tile) the way `@elabs-ai/components-ui/definition`'s
 * `validateProps` checks a component's props: it never throws, and every
 * problem becomes a `SpecIssue`.
 *
 * MOST field applicability is read off the chart definition registry
 * (`../definitions/registry`), never restated as a second, hand-kept table: a
 * `ChartType` maps to the ONE `CHART_DEFINITIONS` entry whose own `specTypes`
 * names it (already how `chart_for`/the docs manifest resolve a spec type —
 * RM-175/176), and the family-specific rules below (does this type carry its
 * rows in `hierarchy`, does it need a second categorical column, which row
 * keys an OHLC series needs, which types share `histogram`'s own definition,
 * the minimum series count) read that entry's `contract`/`targets` rather
 * than a duplicate list. A defect in one of those checks is therefore a
 * defect in the definition's own `contract`/`targets`, fixed once, not a
 * drift between two descriptions of the same chart.
 *
 * Three checks stay literal, deliberately — none of the three has a correct
 * registry-derived equivalent:
 * - The `type === "candlestick"` gate itself: there is exactly one OHLC spec
 *   type (the FIELDS it needs, `CANDLESTICK_MEASURE_FIELDS`, ARE derived).
 * - `"calendar"`'s exclusion from `SECOND_DIMENSION_SPEC_TYPES`: its own `y`
 *   target is conditionally required, on a `propNamedKeys.onlyWhen` the
 *   registry does not expose as a queryable set — see that constant's own
 *   doc for the full reasoning.
 * - `paletteType !== "treemap"`: `spec.palette` reaches exactly one
 *   container, `TreemapChart`, through `AutoChart`'s own render switch — a
 *   fact about THAT prop-forwarding, not one `CHART_DEFINITIONS` records.
 *   Checked and rejected: "does the definition declare a `palette` field" —
 *   `DumbbellChart`, `BumpChart`, `DistributionChart` and others ALSO have
 *   their own, unrelated `palette` prop (their own colour ramp, nothing to do
 *   with `ChartSpec.palette`), so that signal is a false positive, not a
 *   narrower phrasing of the same rule.
 *
 * `assertChartSpecContract` (`../test/contract.ts`) wraps this module: it
 * throws on the first issue that is not a warning, for the test double's
 * "never silently swallow a bad spec" contract.
 *
 * Pure: no React, no `@visx`/`d3`, no chart engine — only types, the
 * `infer-chart-type` decision tree (itself pure) and the (pure, data-only)
 * definition registry.
 */

import type { SpecIssue, ValidationResult } from "@elabs-ai/components-ui/definition";

import type {
  AnyChartSpec,
  AnyChartType,
  ChartSeriesSpec,
  ChartSpec,
  ChartSpecHighlight,
  ChartType,
  StructuredChartSpec,
} from "./chart-spec";
import {
  CHART_SPEC_PALETTES,
  CHART_TYPES,
  explainChartType,
  isChartSpecPalette,
  isChartType,
  isStructuredChartType,
  secondCategoricalField,
  STRUCTURED_CHART_TYPES,
  WATERFALL_ROW_KINDS,
} from "./infer-chart-type";
import { malformedView, viewNotApplicable, viewWarnings } from "./validate-chart-spec-view"; // View — #678
import { FILL_BETWEEN_TYPES, replacedSeriesKeys } from "./chart-spec-fill";
import {
  chartDateFormatProblem,
  chartLocaleStatus,
  sharedDateOptions,
} from "../charts/chart-locale-tag";
import { dateOnlyX, mixedDatesMessage } from "../charts/chart-x-value-utils";
import {
  type ChartGeoCollection,
  joinGeoRows,
  knownGeoNames,
  unknownGeoMessage,
  duplicateRowsMessage,
  unmatchedRowsMessage,
} from "../charts/choropleth/geo-sets";
import { VIEW_TYPES } from "./chart-spec-view";
import { parallelSpecIssue, parallelSpecWarnings } from "./parallel-spec";
import { structuredSpecIssue } from "./structured-spec";
import {
  drawnMarks,
  drawnSteps,
  HIGHLIGHT_CATEGORY_TYPES,
  HIGHLIGHT_ROW_TYPES,
  HIGHLIGHT_SERIES_TYPES,
  HIGHLIGHT_TYPES,
} from "./chart-spec-highlight";
import {
  FACET_TITLE_VALUES,
  FACETED_CHART_TYPES,
  drawablePanelKeys,
  FACET_TYPES_WITHOUT_BASELINE,
  facetPanelKeys,
  isFacetApplied,
} from "./chart-spec-facet";
import { CHART_TONES, isChartSeriesToken, isChartTone } from "../charts/chart-tone";
import { CHART_DEFINITIONS } from "../definitions/registry";
import type { AnyChartDefinition } from "../definitions/define-chart";

// ── Field applicability, read off the registry (never a second hand-kept table) ─

const CHART_DEFINITION_LIST: readonly AnyChartDefinition[] = Object.values(CHART_DEFINITIONS);

/** The one `CHART_DEFINITIONS` entry whose `specTypes` names `type`, or `undefined`. */
function definitionForSpecType(type: ChartType): AnyChartDefinition | undefined {
  return CHART_DEFINITION_LIST.find((def) =>
    (def.specTypes as readonly AnyChartType[]).includes(type),
  );
}

/**
 * Spec types whose definition carries its rows in `hierarchy` rather than
 * `data` — `TreemapChart`'s `contract.dataKind === "hierarchy"` today; a
 * future hierarchy-shaped family joins this set with no edit here.
 */
export const HIERARCHY_SPEC_TYPES: ReadonlySet<AnyChartType> = new Set(
  CHART_DEFINITION_LIST.filter((def) => def.contract.dataKind === "hierarchy").flatMap(
    (def) => def.specTypes,
  ),
);

/**
 * Spec types whose definition needs TWO required categorical (`role:
 * "dimension"`) columns — `HeatmapChart` (`x`, `y`) and `BumpChart` (`period`,
 * `entity`) today. `"calendar"` shares `HeatmapChart`'s target list but is
 * excluded: its own `contract.propNamedKeys` makes `y` required only
 * `onlyWhen: { prop: "variant", equals: "matrix" }` — a calendar spec's one
 * date column is a complete spec, matching `HeatmapChart`'s own "calendar"
 * variant rule instead of the shared target COUNT.
 */
const TWO_DIMENSION_DEFINITIONS: readonly AnyChartDefinition[] = CHART_DEFINITION_LIST.filter(
  (def) => def.targets.filter((t) => t.role === "dimension" && t.min > 0).length >= 2,
);

const SECOND_DIMENSION_SPEC_TYPES: ReadonlySet<AnyChartType> = new Set(
  TWO_DIMENSION_DEFINITIONS.flatMap((def) => def.specTypes.filter((type) => type !== "calendar")),
);

/**
 * Spec types `"y2"` is actually READ for — the same definitions
 * {@link SECOND_DIMENSION_SPEC_TYPES} derives from, but WITHOUT excluding
 * `"calendar"`: a calendar spec's `"matrix"` variant reads `y2` too, it is
 * simply never REQUIRED (see {@link SECOND_DIMENSION_SPEC_TYPES}'s own doc).
 * Plus `"dumbbell"`, added explicitly rather than derived: its `y2` names a
 * second MEASURE (the "after" value, standing in for a second `series` entry
 * — `{ series: ["2024"], y2: "2025" }`, per `y2`'s own TSDoc in
 * `chart-spec.ts`), not a second categorical DIMENSION, so it is not a member
 * of `TWO_DIMENSION_DEFINITIONS` the way the row-key readings above are.
 * Used only by the field-applicability warning below — never by the
 * REQUIRED-column check above, which stays keyed on the narrower set.
 */
export const Y2_APPLICABLE_SPEC_TYPES: ReadonlySet<AnyChartType> = new Set<AnyChartType>([
  ...TWO_DIMENSION_DEFINITIONS.flatMap((def) => def.specTypes),
  "dumbbell",
]);

/**
 * The row keys a `"candlestick"` spec's series must name — read off
 * `CandlestickChart`'s own `measure` targets (`open`/`high`/`low`/`close`)
 * instead of a hand-typed list, so a future renamed/added OHLC target changes
 * this automatically.
 */
export const CANDLESTICK_MEASURE_FIELDS: readonly string[] = (
  definitionForSpecType("candlestick")?.targets ?? []
)
  .filter((t) => t.role === "measure" && "field" in t.from)
  .map((t) => (t.from as { field: string }).field);

/**
 * Spec types sharing `"histogram"`'s own definition (`DistributionChart`) —
 * `histogram`/`box`/`strip` today. `spec.group` is only ever read for these.
 */
export const DISTRIBUTION_SPEC_TYPES: ReadonlySet<AnyChartType> = new Set(
  definitionForSpecType("histogram")?.specTypes ?? [],
);

/**
 * The fewest series a `type` spec needs, read off its definition's own
 * `role: "measure"` targets (`sum(min)`) — never a second hand-kept number.
 * `TargetDescriptor` has no conditional ("only when some other field is set")
 * gate today, so there is nothing to honour beyond the plain sum; a type with
 * no matching definition (nothing in `CHART_DEFINITIONS` names it) needs 0.
 *
 * Exported for this module's own tests (the per-`ChartType` "fixture minus
 * one series" coverage in `validate-chart-spec.test.ts`) — not part of
 * this package's public surface (`auto-chart/index.ts` re-exports only
 * `validateChartSpec` from this module).
 */
export function minSeriesFor(type: ChartType): number {
  const targets = definitionForSpecType(type)?.targets ?? [];
  return targets.filter((t) => t.role === "measure").reduce((sum, t) => sum + t.min, 0);
}

/**
 * Types where AutoChart renders a real, non-empty chart today even with
 * fewer series than `minSeriesFor` derives — so a spec that already renders
 * must not start failing. Each entry names the reason AutoChart still
 * draws something: the render branch fills a missing measure from the one
 * series it does have, rather than refusing to draw. Exported alongside
 * `minSeriesFor`, for the same per-type test.
 */
export const UNDER_MIN_SERIES_IS_WARNING_ONLY: ReadonlySet<ChartType> = new Set([
  // `dumbbellKeys` falls back to the SAME key for both ends of a one-series
  // spec — a degenerate (start === end) dumbbell, but a real, drawn one.
  "dumbbell",
]);

// ── Issue builders ───────────────────────────────────────────────────────────

function issue(path: string, code: string, message: string, severity?: "warning"): SpecIssue {
  return severity ? { path, code, message, severity } : { path, code, message };
}

/** A real row: a non-null, non-array object — never a bare value like `1`/`"abc"`. */
function isPlainRow(row: unknown): row is Record<string, unknown> {
  return typeof row === "object" && row !== null && !Array.isArray(row);
}

export interface ValidateChartSpecOptions {
  /**
   * The region sets the app registers through `ChartConfigProvider`'s `geo`
   * (`Object.keys(geo)`). With it, a `geo` name that is neither bundled nor listed is an
   * error. Without it the name can only be a warning: this function cannot see the app.
   */
  geoNames?: readonly string[];
}

/** Spec types that draw a series as bars, so `series[].fillStyle` can hatch it (#674). */
export const FILL_STYLE_SPEC_TYPES: ReadonlySet<ChartType> = new Set([
  "bar",
  "diverging-bar",
  "dual-axis",
]);

const isText = (value: unknown) => typeof value === "string";
const isName = (value: unknown) => typeof value === "string" || typeof value === "number";

/** The lists `highlight` has: what an entry may be, and what it names. */
const HIGHLIGHT_LISTS = {
  series: { holds: isText, lists: "series keys" },
  categories: { holds: isName, lists: `values of the "x" field` },
  rows: { holds: isName, lists: "row values of the heatmap" },
  panels: { holds: isText, lists: "facet panels" },
} as const;

/** The first defect in the SHAPE of a highlight: the spec's own (#674) or its view's (#678). */
function malformedHighlight(
  highlight: unknown,
  path: "highlight" | "view.highlight",
): SpecIssue | null {
  if (highlight !== undefined) {
    if (!isPlainRow(highlight)) {
      return issue(
        path,
        "wrong-type",
        `"${path}" must be an object: { series?: string[], categories?: (string | number)[], rows?: (string | number)[], panels?: string[] }`,
      );
    }
    for (const [key, { holds, lists }] of Object.entries(HIGHLIGHT_LISTS)) {
      const names = highlight[key];
      if (names !== undefined && !(Array.isArray(names) && names.every(holds))) {
        return issue(`${path}.${key}`, "wrong-type", `"${path}.${key}" must list ${lists}`);
      }
    }
  }
  return null;
}

/** The first defect in the SHAPE of a mark field (#674): `highlight`, `series[].fillStyle`. */
function malformedMarkField(s: ChartSpec): SpecIssue | null {
  const malformed = malformedHighlight(s.highlight, "highlight");
  if (malformed) return malformed;
  for (const [i, entry] of (Array.isArray(s.series) ? s.series : []).entries()) {
    const fillStyle: unknown = isPlainRow(entry) ? entry.fillStyle : undefined;
    if (fillStyle !== undefined && fillStyle !== "solid" && fillStyle !== "hatch") {
      return issue(
        `series[${i}].fillStyle`,
        "invalid-value",
        `"fillStyle" must be solid | hatch — got ${JSON.stringify(fillStyle)}`,
      );
    }
  }
  return null;
}

const STEP_TONE_KEYS = ["increase", "decrease", "total"] as const;
const STEP_LABEL_VALUES: Record<string, readonly unknown[]> = {
  totals: ["all", "totalsOnly"],
  differences: ["absolute", "percent", "none"],
  placement: ["inside", "outside"],
  matchColor: [true, false],
};

/** The first defect in the SHAPE of a waterfall or heatmap option (#679). */
function malformedOption(s: ChartSpec): SpecIssue | null {
  if (s.kindKey !== undefined && typeof s.kindKey !== "string") {
    return issue("kindKey", "wrong-type", `"kindKey" must name a column of "data"`);
  }
  for (const key of ["xOrder", "yOrder"] as const) {
    const order: unknown = s[key];
    if (order !== undefined && !(Array.isArray(order) && order.every(isText))) {
      return issue(key, "wrong-type", `"${key}" must list labels, as text`);
    }
  }
  for (const key of ["start", "end"] as const) {
    const column: unknown = s[key];
    if (column === undefined) continue;
    if (
      !isPlainRow(column) ||
      !["undefined", "boolean"].includes(typeof column.show) ||
      !["undefined", "string"].includes(typeof column.label)
    ) {
      return issue(key, "wrong-type", `"${key}" must be { show?: boolean, label?: string }`);
    }
  }
  const callouts: unknown = s.callouts;
  if (
    callouts !== undefined &&
    !(
      Array.isArray(callouts) &&
      callouts.every((c) => isPlainRow(c) && isText(c.label) && isText(c.note))
    )
  ) {
    return issue("callouts", "wrong-type", `"callouts" must list { label: string, note: string }`);
  }
  const connectors: unknown = s.connectors;
  if (connectors !== undefined && ![true, false, "thin", "thick"].some((v) => v === connectors)) {
    return issue(
      "connectors",
      "invalid-value",
      `"connectors" must be true | false | "thin" | "thick" — got ${JSON.stringify(connectors)}`,
    );
  }
  const steps: unknown = isPlainRow(s.labels) ? s.labels.steps : undefined;
  if (steps !== undefined) {
    if (!isPlainRow(steps)) {
      return issue("labels.steps", "wrong-type", `"labels.steps" must be an object`);
    }
    for (const [key, values] of Object.entries(STEP_LABEL_VALUES)) {
      const value = steps[key];
      if (value === undefined ? key === "totals" : !values.some((known) => known === value)) {
        return issue(
          `labels.steps.${key}`,
          "invalid-value",
          `"labels.steps.${key}" must be ${values.join(" | ")} — got ${JSON.stringify(value)}`,
        );
      }
    }
  }
  const tones: unknown = s.stepTones;
  if (tones !== undefined && !isPlainRow(tones)) {
    return issue(
      "stepTones",
      "wrong-type",
      `"stepTones" must be an object: { ${STEP_TONE_KEYS.join(", ")} }`,
    );
  }
  for (const [key, tone] of Object.entries(isPlainRow(tones) ? tones : {})) {
    if (!STEP_TONE_KEYS.some((known) => known === key)) {
      return issue(
        `stepTones.${key}`,
        "unknown-field",
        `"stepTones" has no "${key}": it reads ${STEP_TONE_KEYS.join(", ")}`,
      );
    }
    if (tone !== undefined && !isChartTone(tone)) {
      return issue(
        `stepTones.${key}`,
        "invalid-value",
        `"stepTones.${key}" is refused: it must be one of ${CHART_TONES.join(" | ")} — got ${JSON.stringify(tone)}`,
      );
    }
  }
  return null;
}

/** The one chart type that reads each waterfall or heatmap option (#679). */
export const OPTION_SPEC_TYPES = {
  kindKey: "waterfall",
  stepTones: "waterfall",
  connectors: "waterfall",
  start: "waterfall",
  end: "waterfall",
  callouts: "waterfall",
  "labels.steps": "waterfall",
  xOrder: "heatmap",
  yOrder: "heatmap",
} as const satisfies Record<string, ChartType>;

/** The one chart type that reads `palette`: see this module's own header. */
export const PALETTE_SPEC_TYPE = "treemap" satisfies ChartType;

/** Warnings for a well-formed option (#679) that `type` ignores, or that names nothing here. */
function optionWarnings(s: ChartSpec, type: ChartType, rows: readonly unknown[]): SpecIssue[] {
  const out: SpecIssue[] = [];
  const { kindKey } = s;
  const onlyOn = (path: keyof typeof OPTION_SPEC_TYPES, value: unknown) => {
    const owner = OPTION_SPEC_TYPES[path];
    if (value === undefined || type === owner) return;
    out.push(
      issue(
        path,
        "not-applicable",
        `"${path}" is honoured by a ${owner} spec only — a "${type}" ignores it`,
        "warning",
      ),
    );
  };
  for (const key of ["kindKey", "stepTones", "connectors", "start", "end", "callouts"] as const) {
    onlyOn(key, s[key]);
  }
  onlyOn("labels.steps", s.labels?.steps);
  if (type === "waterfall" && s.callouts?.length) {
    const names = drawnSteps({ ...s, data: rows.filter(isPlainRow) }).map((step) => step.name);
    if (s.orientation === "horizontal") {
      out.push(
        issue(
          "callouts",
          "not-applicable",
          `"callouts" are not drawn on a horizontal waterfall`,
          "warning",
        ),
      );
    } else if (names.length > 0) {
      for (const [i, { label }] of s.callouts.entries()) {
        if (names.includes(label)) {
          if (s.callouts.findIndex((other) => other.label === label) === i) continue;
          out.push(
            issue(
              `callouts[${i}].label`,
              "not-applicable",
              `${JSON.stringify(label)} already has a note, and this one is drawn on top of it`,
              "warning",
            ),
          );
          continue;
        }
        out.push(
          issue(
            `callouts[${i}].label`,
            "unknown-category",
            `no step is called ${JSON.stringify(label)}, so this note is not drawn`,
            "warning",
          ),
        );
      }
    }
  }
  const columns = { xOrder: s.x, yOrder: secondCategoricalField(s) };
  for (const key of ["xOrder", "yOrder"] as const) {
    const order = s[key];
    const column = columns[key];
    onlyOn(key, order);
    if (type !== "heatmap" || !order || !column) continue;
    const missing = rows
      .filter(isPlainRow)
      .map((row) => String(row[column]))
      .find((label) => !order.includes(label));
    if (missing !== undefined) {
      out.push(
        issue(
          key,
          "incomplete-order",
          `"${key}" leaves out ${JSON.stringify(missing)}, so it is not drawn`,
          "warning",
        ),
      );
    }
  }
  const placement = s.labels?.values?.placement;
  if ((type === "heatmap" || type === "calendar") && placement && placement !== "all") {
    out.push(
      issue(
        "labels.values.placement",
        "not-applicable",
        `a "${type}" prints every value or none: use "all" — "${placement}" prints none`,
        "warning",
      ),
    );
  }
  if (kindKey !== undefined && type === "waterfall") {
    const cells = rows.filter(isPlainRow).map((row) => row[kindKey]);
    const other = cells.find(
      (cell) => cell != null && cell !== "" && !WATERFALL_ROW_KINDS.some((kind) => kind === cell),
    );
    if (rows.length > 0 && cells.every((cell) => cell === undefined)) {
      out.push(
        issue(
          "kindKey",
          "unknown-column",
          `"kindKey" names a column that no row has, so every row is a step`,
          "warning",
        ),
      );
    } else if (other !== undefined) {
      out.push(
        issue(
          "kindKey",
          "invalid-value",
          `"${kindKey}" holds ${JSON.stringify(other)}, which reads as a step — use ${WATERFALL_ROW_KINDS.join(" | ")}`,
          "warning",
        ),
      );
    }
  }
  return out;
}

/** One boolean, or one per width tier. */
function isResponsiveFlag(value: unknown): boolean {
  if (typeof value === "boolean") return true;
  if (!isPlainRow(value) || typeof value.base !== "boolean") return false;
  return [value.medium, value.narrow].every((v) => v === undefined || typeof v === "boolean");
}

/** The first defect in the SHAPE of `facet` (#482). */
function malformedFacet(facet: unknown): SpecIssue | null {
  if (facet === undefined || facet === null) return null;
  if (!isPlainRow(facet)) return issue("facet", "wrong-type", `"facet" must be an object`);
  const { by, minPanelWidth, showAt, panelTitle } = facet;
  if (typeof by !== "string" && !(isPlainRow(by) && by.series === true)) {
    return issue("facet.by", "wrong-type", `"facet.by" must name a column, or be { series: true }`);
  }
  if (
    minPanelWidth !== undefined &&
    !(typeof minPanelWidth === "number" && Number.isFinite(minPanelWidth) && minPanelWidth > 0)
  ) {
    return issue(
      "facet.minPanelWidth",
      "invalid-value",
      `"facet.minPanelWidth" must be a width in px above 0 — got ${JSON.stringify(minPanelWidth)}`,
    );
  }
  for (const key of ["reverse", "syncHover"] as const) {
    if (facet[key] !== undefined && typeof facet[key] !== "boolean") {
      return issue(`facet.${key}`, "wrong-type", `"facet.${key}" must be true or false`);
    }
  }
  if (
    showAt !== undefined &&
    !(isPlainRow(showAt) && Object.values(showAt).every(isResponsiveFlag))
  ) {
    return issue(
      "facet.showAt",
      "wrong-type",
      `"facet.showAt" must give each panel key true, false or { base, medium?, narrow? }`,
    );
  }
  if (panelTitle === undefined) return null;
  if (!isPlainRow(panelTitle)) {
    return issue(
      "facet.panelTitle",
      "wrong-type",
      `"facet.panelTitle" must be { value?, format? }`,
    );
  }
  const { value } = panelTitle;
  return value === undefined || FACET_TITLE_VALUES.some((known) => known === value)
    ? null
    : issue(
        "facet.panelTitle.value",
        "invalid-value",
        `"facet.panelTitle.value" must be ${FACET_TITLE_VALUES.join(" | ")} — got ${JSON.stringify(value)}`,
      );
}

/** Warnings for a well-formed `facet` (#482) that is ignored, or that names no panel. */
function facetWarnings(
  s: ChartSpec,
  type: ChartType,
  seriesKeys: readonly unknown[],
  rows: readonly unknown[],
): SpecIssue[] {
  const { facet } = s;
  if (!facet) return [];
  if (!isFacetApplied(facet, type)) {
    const message = FACETED_CHART_TYPES.has(type)
      ? `a "${type}" splits by a column only, so one chart is drawn — name a column in "facet.by"`
      : `"facet" is honoured by a ${[...FACETED_CHART_TYPES].join("/")} spec only — a "${type}" ignores it and draws one chart`;
    return [issue("facet", "not-applicable", message, "warning")];
  }
  const ignored: SpecIssue[] = [];
  if (facet.baseline && FACET_TYPES_WITHOUT_BASELINE.has(type)) {
    ignored.push(
      issue(
        "facet.baseline",
        "not-applicable",
        `a "${type}" has no line to repeat behind every panel, so "facet.baseline" is ignored`,
        "warning",
      ),
    );
  }
  if (type === "heatmap" && facet.scales?.x === "independent") {
    ignored.push(
      issue(
        "facet.scales.x",
        "not-applicable",
        `a "heatmap" keeps the same columns in every panel, so "facet.scales.x" is ignored`,
        "warning",
      ),
    );
  }
  if (rows.length === 0) return ignored;
  const panels = facetPanelKeys(facet, seriesKeys.map(String), rows.filter(isPlainRow));
  if (panels.length === 0) {
    return [
      ...ignored,
      issue(
        "facet.by",
        "unknown-column",
        `no row has a value in ${JSON.stringify(facet.by)}, so no panel is drawn`,
        "warning",
      ),
    ];
  }
  const unknown = Object.keys(facet.showAt ?? {})
    .filter((key) => !panels.includes(key))
    .map((key) =>
      issue(
        `facet.showAt.${key}`,
        "unknown-panel",
        `there is no panel ${JSON.stringify(key)}, so this rule hides nothing`,
        "warning",
      ),
    );
  return [...ignored, ...unknown];
}

/** Chart types that paint a series in its `tone`. */
export const TONE_SPEC_TYPES: ReadonlySet<ChartType> = new Set([
  "bar",
  "diverging-bar",
  "dual-axis",
  "line",
  "area",
  "stream",
  "scatter",
  "radar",
  "funnel",
]);

/**
 * Warnings for a `tone` (#675) that `type` ignores, and for a gain and a loss that end up
 * looking alike without colour: `negative` brings its own second cue, and here is where the
 * rest of the spec takes it away again.
 */
function toneWarnings(s: ChartSpec, type: ChartType): SpecIssue[] {
  const series = (Array.isArray(s.series) ? s.series : []).map((entry) =>
    typeof entry === "string" ? { key: entry } : entry,
  );
  if (!TONE_SPEC_TYPES.has(type)) {
    return series.flatMap(({ tone }, i) =>
      tone === undefined
        ? []
        : issue(
            `series[${i}].tone`,
            "not-applicable",
            `"tone" is honoured by a ${[...TONE_SPEC_TYPES].join("/")} spec only — a "${type}" does not colour by series`,
            "warning",
          ),
    );
  }
  const gains = series.filter(({ tone }) => tone === "positive");
  if (gains.length === 0 || !series.some(({ tone }) => tone === "negative")) return [];
  if (type === "scatter" && s.shapeBy) {
    return [
      issue(
        "shapeBy",
        "indistinct-tones",
        `"shapeBy" sets the point shape, so "positive" and "negative" differ by hue alone — drop it, or tell the two apart another way`,
        "warning",
      ),
    ];
  }
  // A diverging bar that is not a stack draws one series, so it has no pair.
  const drawsBars = type === "bar" || (type === "diverging-bar" && s.stacked === "diverging");
  const isBar = ({ mark }: ChartSeriesSpec) =>
    drawsBars || (type === "dual-axis" && mark === "column");
  const fillOf = ({ fillStyle, tone }: ChartSeriesSpec) =>
    fillStyle ?? (tone === "negative" ? "hatch" : "solid");
  return series.flatMap((entry, i) =>
    entry.tone === "negative" &&
    isBar(entry) &&
    gains.some((gain) => isBar(gain) && fillOf(gain) === fillOf(entry))
      ? issue(
          `series[${i}].fillStyle`,
          "indistinct-tones",
          `"${entry.key}" (negative) and a positive series are both ${fillOf(entry)}, so they differ by hue alone — leave "fillStyle" out of both`,
          "warning",
        )
      : [],
  );
}

// Fill to a target — #680
/** The first defect in the SHAPE of `fillBetween`. */
function malformedFillBetween(s: ChartSpec): SpecIssue | null {
  const entries: unknown = s.fillBetween;
  if (entries === undefined) return null;
  if (!Array.isArray(entries)) {
    return issue(
      "fillBetween",
      "wrong-type",
      `"fillBetween" must be a list: [{ series, to: number | { series }, above?, below?, label? }]`,
    );
  }
  for (const [i, entry] of entries.entries()) {
    const path = `fillBetween[${i}]`;
    if (!isPlainRow(entry)) {
      return issue(path, "wrong-type", `"${path}" must be an object: { series, to }`);
    }
    if (typeof entry.series !== "string") {
      return issue(`${path}.series`, "wrong-type", `"${path}.series" must be a series key`);
    }
    const other = isPlainRow(entry.to) ? entry.to.series : undefined;
    if (!Number.isFinite(entry.to) && typeof other !== "string") {
      return issue(
        `${path}.to`,
        "invalid-value",
        `"${path}.to" must be a finite number or { series: string }`,
      );
    }
    if (other === entry.series) {
      return issue(
        `${path}.to`,
        "invalid-value",
        `"${entry.series}" is filled to itself: "to" must name another series, or a value`,
      );
    }
    for (const side of ["above", "below"] as const) {
      if (entry[side] !== undefined && !isChartTone(entry[side])) {
        return issue(
          `${path}.${side}`,
          "invalid-value",
          `"${side}" must be one of ${CHART_TONES.join(" | ")} — got ${JSON.stringify(entry[side])}`,
        );
      }
    }
    if (entry.label !== undefined && typeof entry.label !== "string") {
      return issue(`${path}.label`, "wrong-type", `"${path}.label" must be text`);
    }
  }
  return null;
}

/** Warnings for a well-formed `fillBetween` that draws nothing, or not all of itself. */
function fillBetweenWarnings(
  s: ChartSpec,
  type: ChartType,
  seriesKeys: readonly unknown[],
): SpecIssue[] {
  if (!s.fillBetween?.length) return [];
  const types = [...FILL_BETWEEN_TYPES].join("/");
  if (!FILL_BETWEEN_TYPES.has(type) || (type === "area" && s.stacked)) {
    const chart = FILL_BETWEEN_TYPES.has(type) ? `stacked "${type}"` : `"${type}"`;
    return [
      issue(
        "fillBetween",
        "not-applicable",
        `"fillBetween" is honoured by a ${types} spec that is not stacked — a ${chart} ignores it`,
        "warning",
      ),
    ];
  }
  const { scale, domain } = s.axes?.y ?? {};
  const [lo, hi] = Array.isArray(domain) ? domain : [];
  const isPanelPerSeries = typeof s.facet?.by === "object";
  const replaced = replacedSeriesKeys(
    s,
    seriesKeys.filter((key) => typeof key === "string"),
  );
  return s.fillBetween.flatMap(({ series, to }, i): SpecIssue[] => {
    const warn = (field: string, code: string, message: string) =>
      issue(`fillBetween[${i}].${field}`, code, message, "warning");
    const unknown = (field: string, key: string) =>
      warn(field, "unknown-series", `"${key}" is not a series of this chart: nothing is shaded`);
    const notDrawn = (field: string, key: string) =>
      warn(
        field,
        "not-applicable",
        `a moving average with "replace" stands in for "${key}": nothing is shaded`,
      );
    if (!seriesKeys.includes(series)) return [unknown("series", series)];
    if (replaced.has(series)) return [notDrawn("series", series)];
    if (typeof to !== "number") {
      if (!seriesKeys.includes(to.series)) return [unknown("to", to.series)];
      if (replaced.has(to.series)) return [notDrawn("to", to.series)];
      return isPanelPerSeries
        ? [warn("to", "not-applicable", "each panel draws one series, so there is no second one")]
        : [];
    }
    if (scale === "log" && to <= 0) {
      return [
        warn("to", "not-applicable", `a log axis starts above 0: nothing is shaded to ${to}`),
      ];
    }
    if ((typeof lo === "number" && to < lo) || (typeof hi === "number" && to > hi)) {
      return [
        warn(
          "to",
          "not-applicable",
          `${to} is outside "axes.y.domain", so the target itself is not visible`,
        ),
      ];
    }
    return [];
  });
}

/** The warning for a `highlight` on a type that has no mark to set apart (#674). */
function highlightNotApplicable(type: AnyChartType): SpecIssue {
  return issue(
    "highlight",
    "not-applicable",
    `"highlight" is honoured by a ${[...HIGHLIGHT_TYPES].join("/")} spec only — a "${type}" ignores it`,
    "warning",
  );
}

/** Warnings for a well-formed `highlight` (#674, #679) that is ignored, or that names no mark. */
function highlightWarnings(
  s: ChartSpec,
  highlight: ChartSpecHighlight,
  type: ChartType,
  seriesKeys: readonly unknown[],
  rows: readonly unknown[],
): SpecIssue[] {
  const out: SpecIssue[] = Object.keys(highlight).flatMap((key) =>
    Object.hasOwn(HIGHLIGHT_LISTS, key)
      ? []
      : issue(
          `highlight.${key}`,
          "unknown-field",
          `"highlight" has no "${key}": it reads ${Object.keys(HIGHLIGHT_LISTS).join(", ")}`,
          "warning",
        ),
  );
  const facet = isFacetApplied(s.facet, type) ? s.facet : null;
  if (!HIGHLIGHT_TYPES.has(type) && !(facet && highlight.panels)) {
    out.push(highlightNotApplicable(type));
    return out;
  }
  const rowKey = HIGHLIGHT_ROW_TYPES.has(type) ? secondCategoricalField(s) : null;
  const plainRows = rows.filter(isPlainRow);
  // What the chart draws: a hidden column cannot be highlighted.
  const drawn = plainRows.length > 0 ? drawnMarks({ ...s, data: plainRows }, type, rowKey) : null;
  /** One list: does `type` read it, which names exist, and what to say when one does not. */
  const check = (
    key: keyof typeof HIGHLIGHT_LISTS,
    readBy: string | null,
    known: readonly unknown[],
    unknownCode: string,
    missing: (name: string) => string,
  ) => {
    const names: readonly (string | number)[] | undefined = highlight[key];
    if (!names?.length) return;
    if (readBy !== null) {
      out.push(
        issue(
          `highlight.${key}`,
          "not-applicable",
          `"highlight.${key}" is honoured by ${readBy} only — a "${type}" ignores it`,
          "warning",
        ),
      );
      return;
    }
    if (known.length === 0) return;
    for (const [i, name] of names.entries()) {
      if (!known.includes(String(name))) {
        out.push(
          issue(
            `highlight.${key}[${i}]`,
            unknownCode,
            `${missing(JSON.stringify(name))}, so it highlights nothing`,
            "warning",
          ),
        );
      }
    }
  };
  const only = (types: ReadonlySet<ChartType>) =>
    types.has(type) ? null : `a ${[...types].join("/")} spec`;
  check(
    "series",
    only(HIGHLIGHT_SERIES_TYPES),
    seriesKeys,
    "unknown-series",
    (name) => `${name} is not a series of this chart`,
  );
  check(
    "categories",
    only(HIGHLIGHT_CATEGORY_TYPES),
    [...(drawn?.categories ?? [])],
    "unknown-category",
    (name) => `no row has ${name} in "${s.x}"`,
  );
  check(
    "rows",
    only(HIGHLIGHT_ROW_TYPES),
    [...(drawn?.gridRows ?? [])],
    "unknown-category",
    (name) => `no row has ${name} in "${rowKey}"`,
  );
  check(
    "panels",
    facet ? null : `a spec with a "facet"`,
    facet ? drawablePanelKeys(facet, type, seriesKeys.map(String), plainRows) : [],
    "unknown-panel",
    (name) => `no panel ${name} is drawn`,
  );
  return out;
}

// View — #678
/**
 * Warnings for a well-formed `view`. Its two halves apply to different chart types, so each is
 * reported by itself; a type that reads neither gets one warning for the whole view.
 */
function viewIssues(
  s: ChartSpec,
  type: ChartType,
  seriesKeys: readonly unknown[],
  rows: readonly unknown[],
): SpecIssue[] {
  const { view } = s;
  if (!view) return [];
  if (!VIEW_TYPES.has(type) && !HIGHLIGHT_TYPES.has(type) && !isFacetApplied(s.facet, type)) {
    return [viewNotApplicable(type)];
  }
  const keys = seriesKeys.filter((key): key is string => typeof key === "string");
  return [
    ...viewWarnings(s, type, keys, rows.filter(isPlainRow)),
    // The same checks as for `highlight`, under the path of this one.
    ...(view.highlight ? highlightWarnings(s, view.highlight, type, seriesKeys, rows) : []).map(
      (found) => ({
        ...found,
        path: `view.${found.path}`,
        message: found.message.replaceAll('"highlight', '"view.highlight'),
      }),
    ),
  ];
}

/** The options of a flat spec (#482, #679) that a sankey, a network or a tree never reads. */
const FLAT_OPTION_KEYS = [
  "fillBetween",
  "facet",
  "kindKey",
  "stepTones",
  "connectors",
  "start",
  "end",
  "callouts",
  "xOrder",
  "yOrder",
] as const satisfies readonly (keyof ChartSpec)[];

/** Warnings for a well-formed mark field (#674) that `type` ignores, or that names no mark. */
function markFieldWarnings(
  s: ChartSpec,
  type: ChartType,
  seriesKeys: readonly unknown[],
  rows: readonly unknown[],
): SpecIssue[] {
  const out: SpecIssue[] = [...toneWarnings(s, type)];
  if (s.highlight) out.push(...highlightWarnings(s, s.highlight, type, seriesKeys, rows));
  if (!FILL_STYLE_SPEC_TYPES.has(type)) {
    for (const [i, entry] of (Array.isArray(s.series) ? s.series : []).entries()) {
      if (typeof entry === "object" && entry?.fillStyle !== undefined) {
        out.push(
          issue(
            `series[${i}].fillStyle`,
            "not-applicable",
            `"fillStyle" is honoured by a ${[...FILL_STYLE_SPEC_TYPES].join("/")} spec only — a "${type}" ignores it`,
            "warning",
          ),
        );
      }
    }
  }
  return out;
}

/**
 * The first series colour this build refuses to paint (#675), or `null`. AutoChart draws such
 * a series in the theme's palette; here is where the author hears about it.
 */
function refusedSeriesColor(series: readonly unknown[]): SpecIssue | null {
  for (const [i, entry] of series.entries()) {
    if (!isPlainRow(entry)) continue;
    if (entry.tone !== undefined && !isChartTone(entry.tone)) {
      return issue(
        `series[${i}].tone`,
        "invalid-value",
        `"tone" must be one of ${CHART_TONES.join(" | ")} — got ${JSON.stringify(entry.tone)}`,
      );
    }
    if (entry.color !== undefined && !isChartSeriesToken(entry.color)) {
      return issue(
        `series[${i}].color`,
        "invalid-value",
        `the colour ${JSON.stringify(entry.color)} is refused: a series takes a named theme role — ` +
          `use "tone" (${CHART_TONES[0]} … positive | negative | neutral), or leave it out`,
      );
    }
  }
  return null;
}

/**
 * The first node or link that brings a colour of its own, or `null`. Neither has a colour
 * field: the theme colours them, and a network's colours follow `group`. `AutoChart` ignores
 * such a field and still draws; here is where the author hears about it. A tree has no
 * such check, because its rows are the host's own data.
 */
function refusedConnectionColor(spec: StructuredChartSpec): SpecIssue | null {
  if (spec.type === "tree") return null;
  const instead =
    spec.type === "network" ? `use "group" on the nodes, or leave it out` : "leave it out";
  for (const list of ["nodes", "links"] as const) {
    for (const [i, entry] of (spec[list] as unknown as Record<string, unknown>[]).entries()) {
      const field = ["color", "tone"].find((name) => entry[name] !== undefined);
      if (!field) continue;
      return issue(
        `${list}[${i}].${field}`,
        "invalid-value",
        `"${field}" is refused: the theme colours the ${list} of a "${spec.type}" — ${instead}`,
      );
    }
  }
  return null;
}

/**
 * Validates an untrusted `ChartSpec` (an agent's tool-call JSON, a saved
 * dashboard tile). Never throws — even a garbage `data` array (bare values
 * instead of rows, a row whose getter throws) becomes an issue, never a
 * propagated exception; `ok` is true when no issue is an error. A spec whose
 * `version` this build does not recognise still validates, with a
 * `"warning"` issue ("an unknown version is an issue, not a throw").
 *
 * Stops at the first ERROR-level issue (mirrors `AutoChart`'s own resolution
 * order: a later check already assumes the earlier one passed — e.g. reading
 * `data[n]` once `data` is confirmed to be an array), so `issues` never grows
 * to more than one error plus the version warning. This is deliberate: the
 * caller fixes one problem, re-validates, and only ever sees a spec's NEXT
 * defect, never a wall of derived ones.
 *
 * A sankey, network or tree spec is checked against its own shape (#681): a
 * link to a missing node, two nodes with one id, or a loop is an issue here,
 * and the reason `AutoChart` would draw its fallback.
 */
export function validateChartSpec(
  spec: ChartSpec,
  options?: ValidateChartSpecOptions,
): ValidationResult<ChartSpec>;
export function validateChartSpec(
  spec: StructuredChartSpec,
  options?: ValidateChartSpecOptions,
): ValidationResult<StructuredChartSpec>;
export function validateChartSpec(
  spec: unknown,
  options?: ValidateChartSpecOptions,
): ValidationResult<AnyChartSpec>;
export function validateChartSpec(
  spec: unknown,
  options: ValidateChartSpecOptions = {},
): ValidationResult<AnyChartSpec> {
  try {
    return validateChartSpecInner(spec, options);
  } catch {
    // An unexpected throw — e.g. a row whose getter itself throws, reached
    // through a helper this module does not fully control (`explainChartType`,
    // `secondCategoricalField`) — is still just an issue, never a crash.
    return {
      ok: false,
      issues: [issue("", "invalid-spec", "the spec could not be validated (malformed input)")],
    };
  }
}

/** What is wrong with a spec's `locale` (#676), flat or structured. */
function localeIssue(locale: unknown): SpecIssue | null {
  if (locale === undefined) return null;
  const status = chartLocaleStatus(locale);
  if (status === "malformed") {
    return issue(
      "locale",
      "invalid-value",
      `"locale" must be a BCP 47 language tag such as "de-AT" (a hyphen, not an underscore)`,
    );
  }
  if (status === "unsupported") {
    return issue(
      "locale",
      "unsupported-value",
      `this runtime has no formatting data for locale ${JSON.stringify(locale)} — the surrounding locale is used`,
      "warning",
    );
  }
  return null;
}

function validateChartSpecInner(
  spec: unknown,
  { geoNames }: ValidateChartSpecOptions,
): ValidationResult<AnyChartSpec> {
  const issues: SpecIssue[] = [];

  if (typeof spec !== "object" || spec === null) {
    issues.push(issue("", "not-an-object", `"spec" must be a ChartSpec object`));
    return { ok: false, issues };
  }
  // An array IS a `typeof "object"` — deliberately not excluded above (matches
  // base e5f37e50's own contract): it falls through to the ordinary field
  // checks below, which report the first missing/wrong-typed field (typically
  // `"data"`) exactly as they would for `{}`, rather than a top-level
  // `"not-an-object"` this build never used to report for an array spec.
  const s = spec as ChartSpec;

  if (s.version !== undefined && s.version !== 1) {
    issues.push(
      issue(
        "version",
        "unsupported-version",
        `ChartSpec version ${JSON.stringify(s.version)} is not one this build recognises (known: 1) — rendering continues, reading the spec as version 1`,
        "warning",
      ),
    );
  }

  // Structured specs — #681
  if (isStructuredChartType(s.type)) {
    const structured = spec as StructuredChartSpec;
    const problem = structuredSpecIssue(structured);
    const refused = problem ?? refusedConnectionColor(structured);
    if (refused) return { ok: false, issues: [...issues, refused] };
    const locale = localeIssue(structured.locale);
    if (locale) issues.push(locale);
    if (locale && locale.severity !== "warning") return { ok: false, issues };
    if (s.highlight !== undefined) issues.push(highlightNotApplicable(structured.type));
    // View — #678
    if (s.view !== undefined) issues.push(viewNotApplicable(structured.type));
    for (const key of FLAT_OPTION_KEYS) {
      if (s[key] === undefined || s[key] === null) continue;
      issues.push(
        issue(
          key,
          "not-applicable",
          `"${key}" is not read by a "${structured.type}" spec, which ignores it`,
          "warning",
        ),
      );
    }
    return { ok: true, value: structured, issues };
  }

  // A type the union does not have renders the unsupported fallback — never a chart.
  if (s.type !== undefined && !isChartType(s.type)) {
    issues.push(
      issue(
        "type",
        "invalid-type",
        `"type" must be one of ${[...CHART_TYPES, ...STRUCTURED_CHART_TYPES].join(" | ")} (an unlisted type renders ChartFallback)`,
      ),
    );
    return { ok: false, issues };
  }

  // Locale — #676. `AutoChart` falls back to the surrounding locale / the automatic
  // labels rather than throw, so nothing on screen says the field was dropped.
  const locale = localeIssue(s.locale);
  if (locale) issues.push(locale);
  if (locale && locale.severity !== "warning") return { ok: false, issues };
  if (s.dateFormat !== undefined) {
    const problem = chartDateFormatProblem(s.dateFormat);
    if (problem) {
      issues.push(issue("dateFormat", "invalid-value", `"dateFormat" ${problem}`));
      return { ok: false, issues };
    }
  }

  const hasHierarchy = Boolean(s.hierarchy);

  if (!hasHierarchy && !Array.isArray(s.data)) {
    issues.push(issue("data", "wrong-type", `"data" must be an array of rows`));
    return { ok: false, issues };
  }
  if (!hasHierarchy && !Array.isArray(s.series)) {
    issues.push(issue("series", "wrong-type", `"series" must be an array`));
    return { ok: false, issues };
  }
  if (!hasHierarchy && typeof s.x !== "string") {
    issues.push(issue("x", "wrong-type", `"x" must name a column in every row`));
    return { ok: false, issues };
  }

  const rows = Array.isArray(s.data) ? s.data : [];
  if (sharedDateOptions(s.dateFormat)?.timeZone && dateOnlyX(rows, s.x) === "some") {
    issues.push(issue("dateFormat", "time-zone-ignored", mixedDatesMessage(s.x), "warning"));
  }
  const seriesKeys = (Array.isArray(s.series) ? s.series : []).map((entry) =>
    typeof entry === "string" ? entry : entry?.key,
  );

  // A declared series naming a column the rows do not have is the same defect
  // `seriesFromChildren` catches for the cartesian containers. The path is
  // index-qualified (`series[i]`) so a caller — and `assertChartSpecContract`
  // — can point at the one bad entry, not the whole array.
  if (rows.length > 0) {
    for (const [i, key] of seriesKeys.entries()) {
      if (typeof key !== "string" || key.length === 0) {
        issues.push(
          issue(`series[${i}]`, "missing-series-key", `every series needs a string "key"`),
        );
        return { ok: false, issues };
      }
      if (!rows.some((row) => isPlainRow(row) && key in row)) {
        issues.push(
          issue(
            `series[${i}]`,
            "unknown-column",
            `series "${key}" names a column that no row has — the real chart would plot nothing`,
          ),
        );
        return { ok: false, issues };
      }
    }
    if (
      typeof s.x === "string" &&
      !hasHierarchy &&
      !rows.some((row) => isPlainRow(row) && s.x in row)
    ) {
      issues.push(issue("x", "unknown-column", `"x" names a column that no row has`));
      return { ok: false, issues };
    }
  }

  // Series colours are theme roles only (#675).
  const refused = refusedSeriesColor(Array.isArray(s.series) ? s.series : []);
  if (refused) {
    issues.push(refused);
    return { ok: false, issues };
  }

  // Mark fields (#674): a wrong shape is an error; a mark that is not there only warns, below.
  const malformed =
    malformedMarkField(s) ??
    malformedFillBetween(s) ??
    malformedOption(s) ??
    malformedFacet(s.facet) ??
    malformedView(s.view) ??
    malformedHighlight(s.view?.highlight, "view.highlight");
  if (malformed) {
    issues.push(malformed);
    return { ok: false, issues };
  }

  // Family-specific rungs, resolved the way `AutoChart` resolves them.
  const type = s.type ?? (rows.length > 0 ? explainChartType(s).type : undefined);

  // The real component silently renders mono for an invented palette, and
  // ignores any palette on a non-treemap — both hide a mistake in the spec.
  if (s.palette !== undefined) {
    if (!isChartSpecPalette(s.palette)) {
      issues.push(
        issue(
          "palette",
          "invalid-value",
          `"palette" must be one of ${CHART_SPEC_PALETTES.join(" | ")} (anything else renders mono)`,
        ),
      );
      return { ok: false, issues };
    }
    const paletteType = s.type ?? (hasHierarchy ? PALETTE_SPEC_TYPE : type);
    if (paletteType !== undefined && paletteType !== PALETTE_SPEC_TYPE) {
      issues.push(
        issue(
          "palette",
          "not-applicable",
          `"palette" is honoured by a "${PALETTE_SPEC_TYPE}" spec only — a "${paletteType}" ignores it`,
        ),
      );
      return { ok: false, issues };
    }
  }

  if (type !== undefined && HIERARCHY_SPEC_TYPES.has(type) && !hasHierarchy) {
    issues.push(
      issue(
        "hierarchy",
        "missing-hierarchy",
        `a "${type}" spec carries its nodes in "hierarchy", not in "data"`,
      ),
    );
    return { ok: false, issues };
  }

  if (type !== undefined && SECOND_DIMENSION_SPEC_TYPES.has(type) && rows.length > 0) {
    if (!secondCategoricalField(s)) {
      issues.push(
        issue(
          "y2",
          "missing-column",
          `a "${type}" needs a SECOND categorical column (the heatmap row / the ranked entity) — ` +
            `name it with "y2", or leave exactly one unused label column in the rows`,
        ),
      );
      return { ok: false, issues };
    }
  }

  if (type === "candlestick" && rows.length > 0) {
    for (const column of CANDLESTICK_MEASURE_FIELDS) {
      const key = seriesKeys.find((k) => typeof k === "string" && k.toLowerCase() === column);
      if (!key) {
        issues.push(
          issue(
            "series",
            "missing-column",
            `a "candlestick" needs ${CANDLESTICK_MEASURE_FIELDS.join("/")} series — "${column}" is missing`,
          ),
        );
        return { ok: false, issues };
      }
    }
  }

  if (
    type !== undefined &&
    DISTRIBUTION_SPEC_TYPES.has(type) &&
    s.group !== undefined &&
    rows.length > 0 &&
    !rows.some((row) => isPlainRow(row) && s.group !== undefined && s.group in row)
  ) {
    issues.push(
      issue(
        "group",
        "unknown-column",
        `"group" names a column that no row has — the distribution would collapse to one group`,
      ),
    );
    return { ok: false, issues };
  }

  // Fewer series than the type needs draws nothing meaningful (or, for
  // `UNDER_MIN_SERIES_IS_WARNING_ONLY`, something real but degenerate) — a
  // structural check on `series`'s own length, independent of row content.
  // Candlestick is excluded: its OWN check above (named OHLC columns) is
  // strictly more specific and already ran. Last ERROR-level check before the
  // WARNING-only ones below: a spec with an unknown `group` AND too few
  // series must still throw on the `group` defect (base `e5f37e50`'s own
  // behaviour, and the more specific defect — the column literally does not
  // exist — outranks the structural "not enough of them" one).
  //
  // A dumbbell's `y2` stands in for a second series (the documented
  // `{ series: ["2024"], y2: "2025" }` form — see `y2`'s TSDoc in
  // `chart-spec.ts`), so it counts toward the total here the same way a
  // second `series` entry would; nowhere else does `y2` name a measure.
  // Parallel has its own check below, shared with `AutoChart`.
  if (type !== undefined && type !== "candlestick" && type !== "parallel") {
    const needed = minSeriesFor(type);
    const effectiveSeriesCount =
      type === "dumbbell" && s.y2 !== undefined ? seriesKeys.length + 1 : seriesKeys.length;
    if (needed > 0 && effectiveSeriesCount < needed) {
      const warningOnly = UNDER_MIN_SERIES_IS_WARNING_ONLY.has(type);
      issues.push(
        issue(
          "series",
          "too-few-series",
          `a "${type}" spec needs at least ${needed} series — got ${effectiveSeriesCount}`,
          warningOnly ? "warning" : undefined,
        ),
      );
      if (!warningOnly) return { ok: false, issues };
    }
  }

  // Region sets — #682.
  if (type === "choropleth" && typeof s.geo === "string") {
    if (!knownGeoNames(geoNames).includes(s.geo)) {
      const message = unknownGeoMessage(s.geo, geoNames);
      if (geoNames) {
        issues.push(issue("geo", "unknown-geo", message));
        return { ok: false, issues };
      }
      issues.push(
        issue(
          "geo",
          "unknown-geo",
          `${message} unless the app registers it through ChartConfigProvider`,
          "warning",
        ),
      );
    }
  } else if (type === "choropleth" && Array.isArray((s.geo as ChartGeoCollection)?.features)) {
    // A named set loads on demand, so only an inline map can be joined here; `AutoChart`
    // reports the same through `onUnmatchedRows` once a named one arrived.
    const { unmatched, duplicates, bare } = joinGeoRows(
      s.geo as ChartGeoCollection,
      rows.filter(isPlainRow),
      s.match?.row ?? s.x,
      s.match?.feature ?? "id",
    );
    if (unmatched.rows.length > 0) {
      issues.push(
        issue("data", "unmatched-rows", unmatchedRowsMessage(unmatched, rows.length), "warning"),
      );
    }
    if (duplicates.rows.length > 0) {
      issues.push(
        issue("data", "duplicate-rows", duplicateRowsMessage(duplicates, rows.length), "warning"),
      );
    }
    // An inline map may carry its values on purpose, so it is drawn as given. With a `match`
    // the rows are the data, and a number from the file beside them is worth a question.
    const valueKey = s.scale?.key ?? seriesKeys[0];
    const own =
      s.match && valueKey !== undefined
        ? bare.filter((region) => Number.isFinite(region.properties?.[valueKey]))
        : [];
    if (own.length > 0) {
      issues.push(
        issue(
          "geo",
          "region-own-values",
          `${own.length} ${own.length === 1 ? "region has" : "regions have"} no data row and ` +
            `${own.length === 1 ? "shows" : "show"} the number in the map's own ${JSON.stringify(valueKey)} ` +
            "property as data. Remove that property from the map, or add the rows",
          "warning",
        ),
      );
    }
  }

  // Parallel coordinates — #681
  if (type === "parallel") {
    const problem = parallelSpecIssue(s);
    if (problem) return { ok: false, issues: [...issues, problem] };
    issues.push(...parallelSpecWarnings(s));
  }

  // Field applicability — an optional field AutoChart's own render switch
  // never reads for this `type` is not a defect it refuses over (the field
  // is just silently ignored, same as an unknown prop), but is still worth a
  // WARNING: the spec likely meant a different field, or a different type.
  // Never a hard fail, and never returns early — more than one can coexist.
  // A starting, narrow table today (the two fields this module already
  // derives applicability for elsewhere, `DISTRIBUTION_SPEC_TYPES` and
  // `Y2_APPLICABLE_SPEC_TYPES`); broader `ChartSpec` field coverage, and the
  // generated-prose consumer described in this module's own header, are
  // future work.
  if (type !== undefined && s.group !== undefined && !DISTRIBUTION_SPEC_TYPES.has(type)) {
    issues.push(
      issue(
        "group",
        "not-applicable",
        `"group" is honoured by a histogram/box/strip spec only — a "${type}" ignores it`,
        "warning",
      ),
    );
  }
  if (type !== undefined && s.y2 !== undefined && !Y2_APPLICABLE_SPEC_TYPES.has(type)) {
    issues.push(
      issue(
        "y2",
        "not-applicable",
        `"y2" is honoured by a heatmap/calendar/bump/dumbbell spec only — a "${type}" ignores it`,
        "warning",
      ),
    );
  }

  if (type !== undefined) {
    issues.push(
      ...markFieldWarnings(s, type, seriesKeys, rows),
      ...fillBetweenWarnings(s, type, seriesKeys),
      ...optionWarnings(s, type, rows),
      ...facetWarnings(s, type, seriesKeys, rows),
      ...viewIssues(s, type, seriesKeys, rows),
    );
  }

  return { ok: true, value: s, issues };
}
