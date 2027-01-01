/// <reference lib="es2023.intl" />
import type { CSSProperties } from "react";
import type { CellData, RowData, TableFeatures } from "@tanstack/react-table";
import type { ColorScaleDomain } from "@elabs-ai/components-ui";
import type { DataTableBreakpoint } from "./use-table-breakpoint";
import type { FilterKind } from "./grid/filter-model";
import type { EditOption, EditorKind } from "./grid/edit-model";

/**
 * column-meta.ts — the typed `columnDef.meta` contract `DataTable` reads.
 *
 * `numeric` / `align` (#69) style a column; everything else is the editorial
 * presentation layer (RM-123): an in-cell visual, a number format, categorical
 * colouring, per-breakpoint visibility and column sizing. Every key is optional
 * and a column without them renders exactly as before.
 *
 * `data` never imports `@elabs-ai/components-charts` (one-way dependency
 * graph), so the number-format shape below is a STRUCTURAL twin of charts'
 * `ChartValueFormatSpec` (RM-109): a spec written for a chart type-checks here
 * unchanged, and formats the same way.
 */

/**
 * A number format — the same object shape as charts' `ChartValueFormatSpec`.
 *
 * - `style`: `"number"` (default), `"currency"`, or `"percent"` (fraction in,
 *   `%` out).
 * - `decimals`: maximum fraction digits. `optionalDecimals: false` makes it
 *   the minimum too.
 * - `abbreviate`: `true` always compact (`1.5K`), `false` never, `"auto"`
 *   (default) from 1,000 up. Percent is never compacted.
 * - `sign`: `"auto"` (minus only), `"always"` (`+`/`-`), `"parens"` (`(12)`).
 * - `prefix` / `suffix`: literal text around the number.
 * - `grouping: false` drops the thousands separator.
 * - `currency`: ISO 4217 code for `style: "currency"` (default `"USD"`).
 */
export interface DataTableValueFormatSpec {
  style?: "number" | "currency" | "percent";
  decimals?: number;
  optionalDecimals?: boolean;
  abbreviate?: boolean | "auto";
  sign?: "auto" | "always" | "parens";
  prefix?: string;
  suffix?: string;
  grouping?: boolean;
  currency?: string;
}

/** An in-cell bar: the value as a horizontal bar from zero. */
export interface DataTableBarVisual {
  kind: "bar";
  /** `"regular"` (default) sits beside the value; `"slim"` is a thin rule under it. */
  style?: "regular" | "slim";
  /** Paint the grey remainder of the range behind the bar. */
  track?: boolean;
  /**
   * The range a full-width bar spans. `"column"` (default): this column's own
   * min / max; `"table"`: shared by every bar column with `range: "table"`;
   * `[min, max]`: fixed. Zero is always inside the range.
   */
  range?: readonly [min: number, max: number] | "column" | "table";
  /** Row key whose category picks the bar colour (`--chart-1…12`). */
  colorBy?: string;
  /**
   * The `colorBy` key's title, or `false` to draw no key. Default `true`: a
   * category carried by hue alone is unreadable without one (WCAG 1.4.1), so
   * the key is opt-OUT — turn it off only when the table prints the category
   * in a column of its own.
   */
  legend?: string | boolean;
  /** Paint negative values in the negative token. Default `true`. */
  negative?: boolean;
}

/** An in-cell sparkline across several numeric row keys (one point per key). */
export interface DataTableSparklineVisual {
  kind: "sparkline";
  /** Row keys, in x order. */
  keys: readonly string[];
  /** Fill the area under the line. */
  fill?: boolean;
  /** `"ends"` prints the first and last values beside the line. Default `"none"`. */
  labels?: "ends" | "none";
  /** Drawing height in px. Default 24. */
  height?: number;
  /** `"cell"` (default): this row's own min / max; `"column"`: shared by every row. */
  range?: "cell" | "column";
}

/** In-cell mini columns across several numeric row keys. */
export interface DataTableColumnsVisual {
  kind: "columns";
  keys: readonly string[];
  /** Drawing height in px. Default 24. */
  height?: number;
  /** `"cell"` (default): this row's own max; `"column"`: shared by every row. */
  range?: "cell" | "column";
}

/**
 * A heatmap colour scale. Resolved by `colorScaleFor` (`@elabs-ai/components-ui`),
 * so the colours are `--chart-seq-*` / `--chart-div-*` ramp tokens.
 */
export interface DataTableHeatmapScale {
  /** `"stepped"` cuts countable classes; `"continuous"` snaps to the nearest ramp step. */
  type: "stepped" | "continuous";
  /** How many classes (stepped) or Jenks classes (continuous `jenks`). Default 5. */
  steps?: number;
  /**
   * `"linear"` (default) equal widths; `"quantile"` equal counts; `"jenks"`
   * natural breaks; `"custom"` the `breaks` you pass (always stepped).
   */
  method?: "linear" | "quantile" | "jenks" | "custom";
  /** `method: "custom"` only: the inner thresholds, ascending. */
  breaks?: readonly number[];
  /** `[min, max]`, or `[min, center, max]` to pin the ramp's middle colour. */
  domain?: ColorScaleDomain;
  /** Default `"diverging"` when `domain` has a centre, else `"sequential"`. */
  palette?: "sequential" | "diverging";
}

/** The cell's background is the value's ramp colour. */
export interface DataTableHeatmapVisual {
  kind: "heatmap";
  scale: DataTableHeatmapScale;
  /** Hide the printed value visually; screen readers, sorting and copy still read it. */
  hideValue?: boolean;
  /**
   * Print the scale's colour key above the table. `true` titles it with the
   * column header; a string is the title (use it when one heatmap spans several
   * columns — the key is printed once per shared scale).
   */
  legend?: boolean | string;
}

/** One qualitative range behind a {@link DataTableBulletVisual}. */
export interface DataTableBulletBand {
  /** Where the band ends; it starts where the one before it ended. */
  to: number;
  /** Its name ("Poor", "Good"): read out with the value, so the shade is never the only cue. */
  label: string;
}

/**
 * An in-cell bullet: the value as a bar, its target as an upright tick, both on
 * one scale shared by the column (#681).
 *
 * WHEN TO USE. When every row has its own target and the question is "did it get
 * there": sales against quota, spend against budget. With no target use `"bar"`.
 */
export interface DataTableBulletVisual {
  kind: "bullet";
  /** Row key holding the target. A row without a number there draws no tick. */
  targetKey: string;
  /**
   * Row key holding the value. Default: the column's own value.
   *
   * WHEN TO USE. Only when the column has no value of its own (a display
   * column): sorting, filtering and copy keep reading the column's value.
   */
  valueKey?: string;
  /**
   * Qualitative ranges behind the bar; the one with the highest `to` runs to the
   * end of the scale.
   *
   * WHEN TO USE. When fixed thresholds mean something to the reader. Two or
   * three: more shades cannot be told apart at this size.
   */
  bands?: readonly DataTableBulletBand[];
  /**
   * What a full-width drawing spans. `"column"` (default): every value, target
   * and band of this column; `[min, max]`: fixed. Zero is always inside it. A
   * value or target past a fixed range is drawn as an arrow outside that end.
   *
   * WHEN TO USE `[min, max]`: to compare two tables, or for a known scale such
   * as a percentage.
   */
  range?: readonly [min: number, max: number] | "column";
}

export type DataTableCellVisual =
  | DataTableBarVisual
  | DataTableBulletVisual
  | DataTableSparklineVisual
  | DataTableColumnsVisual
  | DataTableHeatmapVisual;

/**
 * Categorical conditional formatting: the category in row key `key` picks a
 * `--chart-1…12` colour, painted as a background wash or as text ink, on this
 * column's cell or on the whole row.
 */
export interface DataTableColorBy {
  key: string;
  target: "background" | "text";
  /** Default `"cell"`. */
  scope?: "cell" | "row";
  /**
   * The colour key's title, or `false` to draw none. Default `true` — see
   * `DataTableBarVisual.legend`.
   */
  legend?: string | boolean;
}

/**
 * Show a column at a table breakpoint. `true` / `false` for every width, or
 * `{ base, narrow }`: `base` is the wide value, `narrow` applies below 450 px.
 */
export type DataTableShowAt = boolean | { base: boolean; narrow?: boolean };

/** `markdown: true` or options. Images are off unless `images: true`. */
export interface DataTableMarkdownOptions {
  images?: boolean;
}

/**
 * `DataTable`'s `columnDef.meta` contract, read by the header, body, card and
 * skeleton cell renderers. Set `numeric: true` on a column to get
 * `tabular-nums` + end-alignment on both the `<th>` and every `<td>`
 * (including the loading skeleton) for free.
 */
export interface DataTableColumnMeta {
  /**
   * The column's plain-text name, for every place that needs words rather
   * than the rendered header: sort-button and menu names, the column picker,
   * status text. Needed when `header` is a render function; a string `header`
   * is used as-is. Falls back to the column id.
   */
  label?: string;
  /** Numeric column: tabular figures + end alignment on header and cells. */
  numeric?: boolean;
  /**
   * Explicit alignment override for when `numeric` isn't the right cue (or
   * to align a non-numeric column). Independent of `numeric` — `numeric`
   * alone still drives `tabular-nums` even when `align` overrides the
   * alignment away from `"end"`.
   */
  align?: "start" | "center" | "end";
  /**
   * An in-cell visual (bar, bullet, sparkline, mini columns, heatmap). The cell keeps
   * its value as text — visually hidden only with `hideValue` — so sorting,
   * copy and screen readers still read the number. Replaces the column's
   * `cell` renderer.
   */
  visual?: DataTableCellVisual;
  /** Number format for the printed value (the charts `valueFormat` object shape). */
  format?: DataTableValueFormatSpec;
  /** Categorical colouring driven by another row key. */
  colorBy?: DataTableColorBy;
  /** Per-breakpoint visibility; render-only, never written to `columnVisibility`. */
  showAt?: DataTableShowAt;
  /** Column width as a percentage of the table width. */
  width?: number;
  /** Minimum column width in px. */
  minWidth?: number;
  /** Extra inline style on this column's header and body cells. */
  style?: CSSProperties;
  /** Render a string value as safe inline markdown (bold, italic, links, `sup`, `code`). */
  markdown?: boolean | DataTableMarkdownOptions;
  /**
   * Which filter UI the column gets when `enableColumnFilters` is on:
   * `"text"`, `"number"`, `"date"`, `"set"` (a checklist of the column's
   * values with counts) or `"boolean"`; `false` for none. Inferred from the
   * data when absent (numbers → number, dates → date, few distinct strings →
   * set, many → text).
   */
  filter?: FilterKind | false;
  /**
   * DataGrid editing (with `onCellEdit`): `true`, or a per-row predicate
   * receiving `row.original`. Enter / F2 / typing / double-click edit;
   * paste, Delete and Ctrl+D write ranges; Ctrl+Z / Ctrl+Y undo and redo.
   */
  editable?: boolean | ((row: unknown) => boolean);
  /** The editor: inferred from the value (and `options`) when absent. */
  editor?: EditorKind;
  /** Choices for a `select` editor (strings or `{ value, label }`). */
  options?: readonly (string | EditOption)[];
  /**
   * Validates a parsed value before it is emitted; return a message to
   * reject it (the editor stays open and shows it; a paste skips the cell).
   */
  validate?: (value: unknown, row: unknown) => string | null | undefined;
  /** Turns typed / pasted text into a value, replacing the built-in parser. */
  parse?: (text: string) => unknown;
  /**
   * How the column summarises rows: on group rows (row grouping) and in the
   * totals row (`showTotals`). A TanStack aggregation id; a column's own
   * `aggregationFn` wins.
   */
  aggregate?: DataTableAggregate;
}

/** Built-in aggregations (TanStack v9's registry). */
export type DataTableAggregate =
  | "sum"
  | "mean"
  | "median"
  | "min"
  | "max"
  | "extent"
  | "count"
  | "uniqueCount"
  | "unique"
  | "first"
  | "last";

declare module "@tanstack/react-table" {
  // `TFeatures`/`TData`/`TValue` must stay in the signature to match the interface being
  // augmented, even though `DataTableColumnMeta` (deliberately) doesn't use
  // them; the empty extends-body is how TanStack's own module-augmentation
  // pattern for `ColumnMeta` is documented.
  /* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-object-type */
  interface ColumnMeta<
    TFeatures extends TableFeatures,
    TData extends RowData,
    TValue extends CellData = CellData,
  > extends DataTableColumnMeta {}
  /* eslint-enable @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-object-type */
}

/** Charts' compaction threshold (`COMPACT_THRESHOLD`), mirrored. */
const COMPACT_THRESHOLD = 1000;

/**
 * The printed text for a cell value. Numbers go through `format` (or the
 * locale's plain number format); anything else is stringified; nullish is `""`.
 */
export function formatCellValue(
  value: unknown,
  format: DataTableValueFormatSpec | undefined,
  formatNumber: (n: number, opts?: Intl.NumberFormatOptions) => string,
): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "number") return String(value);
  if (!Number.isFinite(value)) return "";
  if (!format) return formatNumber(value);
  const style = format.style ?? "number";
  const options: Intl.NumberFormatOptions = {};
  if (style === "currency") {
    options.style = "currency";
    options.currency = format.currency ?? "USD";
  } else if (style === "percent") {
    options.style = "percent";
  }
  const abbreviate =
    style !== "percent" &&
    (format.abbreviate === true ||
      (format.abbreviate !== false && Math.abs(value) >= COMPACT_THRESHOLD));
  if (abbreviate) {
    options.notation = "compact";
    options.compactDisplay = "short";
  }
  const exact = style === "number" && format.abbreviate === false;
  const digits = format.decimals ?? (exact ? undefined : 1);
  if (digits !== undefined) {
    options.maximumFractionDigits = digits;
    if (format.optionalDecimals === false) {
      options.minimumFractionDigits = digits;
    } else if (style === "currency" && format.decimals === undefined) {
      // Intl's per-currency minimum turns the default maximum of 1 into "$820.0"
      // (#518). A column that names its `decimals` keeps them, so prices still line up.
      options.trailingZeroDisplay = "stripIfInteger";
    }
  }
  if (format.grouping === false) options.useGrouping = false;
  const parens = format.sign === "parens";
  if (format.sign === "always") options.signDisplay = "always";
  if (parens) options.signDisplay = "never";
  const body = formatNumber(value, options);
  const signed = parens && value < 0 ? `(${body})` : body;
  return `${format.prefix ?? ""}${signed}${format.suffix ?? ""}`;
}

/** Whether a column is shown at `breakpoint` (no `showAt` → always). */
export function resolveShowAt(
  showAt: DataTableShowAt | undefined,
  breakpoint: DataTableBreakpoint,
): boolean {
  if (showAt === undefined) return true;
  if (typeof showAt === "boolean") return showAt;
  return breakpoint === "narrow" ? (showAt.narrow ?? showAt.base) : showAt.base;
}

/** The inline style for `meta.width` (%), `meta.minWidth` (px) and `meta.style`. */
export function columnSizeStyle(meta: DataTableColumnMeta | undefined): CSSProperties | undefined {
  if (!meta || (meta.width === undefined && meta.minWidth === undefined && !meta.style)) {
    return undefined;
  }
  return {
    ...(meta.width !== undefined ? { width: `${Math.max(0, meta.width)}%` } : null),
    ...(meta.minWidth !== undefined ? { minWidth: Math.max(0, meta.minWidth) } : null),
    ...meta.style,
  };
}

/**
 * A column's plain-text name: `meta.label`, else a string `header`, else the
 * column id — never an id when the author gave words.
 */
export function columnLabel(column: {
  id: string;
  columnDef: { header?: unknown; meta?: DataTableColumnMeta };
}): string {
  const meta = column.columnDef.meta;
  if (meta?.label) return meta.label;
  const header = column.columnDef.header;
  return typeof header === "string" && header.trim() !== "" ? header : column.id;
}
