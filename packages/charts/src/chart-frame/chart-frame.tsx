"use client";

/**
 * ChartFrame — universal chart wrapper with expand / flip-to-table /
 * download-CSV / export-SVG / export-PNG.
 *
 * Architecture notes:
 * - `data`/`columns` are PRIMARY inputs; `useChart` is unreachable here (ChartFrame
 *   is the chart's parent, above the provider — see chart-context.tsx:356-388).
 * - Flip-to-table uses @elabs-ai/components-ui Table primitive (NOT @elabs-ai/components-data DataTable) to
 *   preserve the one-way dep rule: charts → ui is allowed; charts → data is not.
 * - CSV download uses the local serializer below. The canonical reusable serializer
 *   is @elabs-ai/components-data's `toCsv`; ChartFrame intentionally does NOT import it to keep
 *   @elabs-ai/components-charts dependency-clean. For the full interactive table (sortable
 *   @elabs-ai/components-data DataTable + downloadCsv on flip), use the `chart-frame-data`
 *   registry block: `npx shadcn add chart-frame-data` (composes both siblings in
 *   copy-owned app code, which the charts↛data rule permits).
 * - SVG/PNG export (RM-042) lives in `export-svg.ts` — it needs the rendered
 *   `<svg>` DOM node, which only `ChartFrameInner` has access to, so the
 *   provider holds `refs.chartBody`/`refs.card` and the export actions read
 *   `.current` at click time rather than pre-resolving like `onDownload` does.
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { Download, FileCode2, ImageDown, Maximize2, Table as TableIcon } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  CardDescription,
  CopyableValue,
  Dialog,
  ExpandDialog,
  Skeleton,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Toggle,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
  csvQuoteField,
  csvStringifyValue,
  mergeRefs,
  useLocale,
} from "@elabs-ai/components-ui";
import {
  useStaticChartPreview,
  useStaticFirstRender,
} from "../charts/static-chart-preview-context";
import {
  ChartFrameChromeTitleContext,
  ChartFrameProvider,
  useChartFrame,
  type ChartFrameByline,
  type ChartFrameColumn,
  type ChartFrameExportHandler,
  type ChartFrameFeature,
  type ChartFrameSourceLink,
} from "./chart-frame-context";
import {
  ChartFrameTitleText,
  ChartFrameValueTitleContext,
  ChartFrameValueTitleStatus,
  useChartFrameValueTitleStore,
} from "./chart-frame-value-title";
import { hasChartSvg, type ChartExportRequest } from "./export-svg";
import {
  ChartFooter,
  isChartSourceLink,
  type ChartFooterLabels,
  type ChartFrameAction,
} from "./chart-footer";
import type { ChartPartSelectHandler } from "../charts/annotations/chart-editing-context";
import { ChartTitlePart } from "../charts/chart-title-part";
import { ChartFrameAltTextContext } from "../charts/chart-a11y";
// Selection chrome — RM-145: a framed chart's toolbar joins the action row.
import {
  ChartFrameSelectionProvider,
  ChartFrameSelectionReset,
  ChartFrameSelectionSlot,
} from "../charts/selection/selection-frame-slot";
import type { ChartFrameSelectionOptions } from "../charts/selection/selection-session-context";
import { formatExactDate, useChartValueFormatter } from "../charts/chart-formatters";
import { useChartLocale } from "../charts/chart-locale";
import { chartRowDate } from "../charts/chart-x-value-utils";
import { exactValueString } from "../charts/value-format";
import { ChartSourceRow } from "../chart-card/chart-card";
import {
  ChartConfigProvider,
  useChartConfig,
  type ChartDensity,
  type ChartInteractions,
} from "../charts/chart-config-context";
import {
  ChartBreakpointScope,
  ChartFramePlotHeightProvider,
  type ChartHostPlotHeight,
  type ChartPlotHeight,
  DEFAULT_CHART_PLOT_HEIGHT,
  type Responsive,
  resolvePlotBoxStyle,
  useMeasuredChartBreakpoint,
  warnChartOnce,
  resolveResponsive,
} from "../charts/chart-breakpoint";

/** The body box of a frame whose content does not size itself (pre-ADR 0039 default). */
const BOUNDED_BODY_HEIGHT = 260;

/** A view's entrance (first show, chart/table flip); left out in still mode (#647). */
const VIEW_ENTER_CLASS = "animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none";

// ── Minimal local CSV serializer (RFC 4180 + injection guard) ─────────────────
// The canonical reusable version lives in @elabs-ai/components-data (`toCsv`). This local
// copy keeps @elabs-ai/components-charts free of a sibling dependency; value
// stringification + injection-guarded quoting come from @elabs-ai/components-ui's shared
// `csv` lib, the same one `toCsv` builds on, so both stay in sync.

const localStringify = csvStringifyValue;
const localQuote = csvQuoteField;

function localToCsv(
  rows: Record<string, unknown>[],
  cols: ChartFrameColumn[],
  /** Attribution text, appended as a trailing `# source: …` comment row. */
  sourceText?: string,
): string {
  const D = ",";
  const header = cols.map((c) => localQuote(c.header ?? c.key, D)).join(D);
  const body = rows
    .map((r) => cols.map((c) => localQuote(localStringify(r[c.key]), D)).join(D))
    .join("\r\n");
  const sourceLine = sourceText
    ? "\r\n# source: " + sourceText.replaceAll(/[\r\n]+/g, " ").trim()
    : "";
  return header + "\r\n" + body + sourceLine + "\r\n";
}

function localDownloadCsv(
  rows: Record<string, unknown>[],
  cols: ChartFrameColumn[],
  filename = "chart-data",
  sourceText?: string,
): void {
  if (typeof document === "undefined") return;
  const csv = localToCsv(rows, cols, sourceText);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename + ".csv";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer the revoke past the current task: some browsers (Safari) start the
  // save asynchronously off the click and cancel it if the object URL is
  // invalidated too early.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ── Summary stats for default detail panel ───────────────────────────────────

function computeStats(
  rows: Record<string, unknown>[],
  cols: ChartFrameColumn[],
): { key: string; min: number; max: number; mean: number }[] {
  return cols
    .filter((c) => rows.every((r) => typeof r[c.key] === "number"))
    .map((c) => {
      const vals = rows.map((r) => r[c.key] as number);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      return { key: c.header ?? c.key, min, max, mean };
    });
}

// ── Flip-to-table renderer (default) ─────────────────────────────────────────

/** A column is numeric when every present row holds a number for that key. */
function isNumericColumn(rows: Record<string, unknown>[], key: string): boolean {
  return rows.length > 0 && rows.every((r) => typeof r[key] === "number");
}

function DefaultTable({
  rows,
  columns,
  caption,
}: {
  rows: Record<string, unknown>[];
  columns: ChartFrameColumn[];
  /** Accessible name for the table (the AT alternative to the chart, issue #145). */
  caption?: ReactNode;
}) {
  /*
   * The table view is the EXACT-value surface — it is what "flip to table"
   * exists for — so it stays on `"number"` (grouped digits) while the rest of
   * the library compacts. Compacting here would shorten every cell and then
   * need a copy button on each one, which is 30+ tab stops to recover digits
   * that were already on screen a moment ago.
   */
  // The chart in the body may print in its own locale (#676): its table must match it.
  const { meta } = useChartFrame();
  const formatNumber = useChartValueFormatter("number", undefined, undefined, meta.locale);
  const { locale } = useChartLocale();
  // A chart that prints its dates in a zone of its own must not name another day here.
  const formatCell = (v: unknown, key: string): string => {
    if (meta.dateOptions && key === meta.dateColumn) {
      const date = chartRowDate(v);
      if (date) return formatExactDate(date, meta.locale ?? locale, meta.dateOptions);
    }
    return typeof v === "number" ? formatNumber(v) : localStringify(v);
  };

  return (
    <Table>
      {caption ? <TableCaption className="sr-only">{caption}</TableCaption> : null}
      <TableHeader>
        <TableRow>
          {columns.map((c) => {
            const numeric = isNumericColumn(rows, c.key);
            return (
              <TableHead key={c.key} scope="col" className={numeric ? "text-end" : undefined}>
                {c.header ?? c.key}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, i) => (
          <TableRow key={i}>
            {columns.map((c) => (
              <TableCell
                key={c.key}
                className={isNumericColumn(rows, c.key) ? "text-end tabular-nums" : undefined}
              >
                {formatCell(row[c.key], c.key)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// ── Toolbar ───────────────────────────────────────────────────────────────────

/**
 * True when the frame's density tier has no room for the full inline toolbar
 * (#444): at `xs`/`sm` the toolbar collapses to its single Expand control and
 * the remaining actions move into the expanded view, so the title keeps its
 * width instead of truncating to a letter. Without an Expand feature there is
 * nowhere to collapse into, so the full toolbar stays (every action keeps a
 * keyboard path).
 */
function useToolbarCollapsed(): boolean {
  const { meta } = useChartFrame();
  const compact = meta.density === "xs" || meta.density === "sm";
  return compact && meta.features.includes("expand");
}

function ChartFrameToolbar({ placement = "inline" }: { placement?: "inline" | "expanded" }) {
  const { state, actions, meta } = useChartFrame();
  const collapsed = useToolbarCollapsed();
  const { t } = useLocale();
  // Inline + collapsed → Expand only. Inside the expand view → everything but
  // Expand (the view is already open).
  const features = !collapsed
    ? meta.features
    : placement === "inline"
      ? meta.features.filter((f) => f === "expand")
      : meta.features.filter((f) => f !== "expand");
  // export-svg/export-png degrade the same way table/download degrade without
  // data (chart-components.md § Feature degradation) — `hasSvg` is registered
  // by ChartFrameInner after render, since (unlike `data`) a rendered `<svg>`
  // isn't known until the chart body has mounted.
  const canExport = state.hasSvg;

  return (
    <TooltipProvider>
      {/* Two groups that never break internally: the selection toolbar (RM-145)
          and the frame's own actions; a narrow header drops the second group
          onto its own line as a unit. */}
      <div className="flex flex-wrap items-center justify-end gap-1">
        {/* RM-145: the framed chart's selection toolbar; null unless it lists gestures. */}
        {placement === "inline" ? <ChartFrameSelectionSlot divider={features.length > 0} /> : null}
        <div className="flex items-center gap-1" data-slot="chart-frame-actions">
          {features.includes("table") && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Toggle
                  size="sm"
                  pressed={state.view === "table"}
                  onPressedChange={actions.toggleView}
                  aria-label={t("charts.chartFrame.flipToTable")}
                >
                  <TableIcon aria-hidden="true" />
                </Toggle>
              </TooltipTrigger>
              <TooltipContent>
                {state.view === "table"
                  ? t("charts.chartFrame.showChart")
                  : t("charts.chartFrame.showAsTable")}
              </TooltipContent>
            </Tooltip>
          )}

          {features.includes("download") && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("charts.chartFrame.downloadCsv")}
                  onClick={actions.download}
                >
                  <Download aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("charts.chartFrame.downloadCsv")}</TooltipContent>
            </Tooltip>
          )}

          {features.includes("export-svg") && canExport && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("charts.chartFrame.exportSvg")}
                  onClick={() => actions.exportSvg()}
                >
                  <FileCode2 aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("charts.chartFrame.exportSvg")}</TooltipContent>
            </Tooltip>
          )}

          {features.includes("export-png") && canExport && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("charts.chartFrame.exportPng")}
                  onClick={() => actions.exportPng()}
                >
                  <ImageDown aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("charts.chartFrame.exportPng")}</TooltipContent>
            </Tooltip>
          )}

          {features.includes("expand") && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("charts.chartFrame.expandChart")}
                  onClick={() => actions.setExpanded(true)}
                >
                  <Maximize2 aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("charts.chartFrame.expand")}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

// ── Default detail panel ──────────────────────────────────────────────────────

function DefaultDetail() {
  const { meta } = useChartFrame();
  const { rows, columns } = meta;
  const stats = computeStats(rows, columns);
  // The summary is a glanceable panel in a narrow pane, so it compacts — and
  // each figure carries its own unrounded value to the clipboard.
  const format = useChartValueFormatter(undefined, undefined, undefined, meta.locale);
  const { t } = useLocale();

  /*
   * Title/description already appear in the dialog header — this panel adds the
   * data summary, not a repeat of the chrome.
   *
   * No `role="region"` here: `ExpandDialogPanes` now owns exactly one named
   * region per pane, and nesting a second one inside it risks an axe
   * `landmark-unique` violation. The name is passed up as `detailLabel`, so
   * what AT announces is unchanged.
   *
   * `<h3>` because `DialogTitle` renders the `<h2>` — a bolded `<p>` looked
   * like a heading without being one.
   */
  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <h3 className="text-sm font-semibold text-card-foreground">
        {t("charts.chartFrame.summary")}
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("charts.chartFrame.noDataToSummarize")}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {t("charts.chartFrame.summaryRows")}{" "}
            <span className="tabular-nums font-medium text-card-foreground">{rows.length}</span>
          </p>
          {stats.map((s) => (
            <div key={s.key} className="space-y-0.5">
              <p className="text-xs font-medium text-card-foreground">{s.key}</p>
              <div className="flex gap-3 text-xs text-muted-foreground tabular-nums">
                <span>
                  {t("charts.chartFrame.summaryMin")}{" "}
                  <CopyableValue className="text-card-foreground" value={exactValueString(s.min)}>
                    {format(s.min)}
                  </CopyableValue>
                </span>
                <span>
                  {t("charts.chartFrame.summaryMax")}{" "}
                  <CopyableValue className="text-card-foreground" value={exactValueString(s.max)}>
                    {format(s.max)}
                  </CopyableValue>
                </span>
                <span>
                  {t("charts.chartFrame.summaryAvg")}{" "}
                  <CopyableValue className="text-card-foreground" value={exactValueString(s.mean)}>
                    {format(s.mean)}
                  </CopyableValue>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Expand modal ──────────────────────────────────────────────────────────────

function ChartFrameModal({
  children,
  detail,
  renderTable,
  footer,
}: {
  children: ReactNode;
  detail?: ReactNode;
  renderTable: (rows: Record<string, unknown>[], columns: ChartFrameColumn[]) => ReactNode;
  /** Notes + footer, or the legacy source row (RM-117). */
  footer?: ReactNode;
}) {
  const { state, actions, meta } = useChartFrame();
  const { title, description, rows, columns } = meta;
  const { t } = useLocale();
  // The inline toolbar collapsed to Expand at a small density tier (#444): the
  // actions it dropped (table flip, CSV, exports) live here instead.
  const still = useStaticChartPreview();
  const toolbarCollapsed = useToolbarCollapsed();
  const hasMovedActions = meta.features.some((f) => f !== "expand");

  /*
   * The two-pane expand layout is NOT local any more — it is
   * `ExpandDialog` in `@elabs-ai/components-ui`, so a chat table,
   * an image and a chart all open the same surface. What stays here is
   * chart-domain: the title fallback, the data summary, and the view↔table
   * crossfade below.
   *
   * The source row rides UNDER the enlarged chart/table (the `children`
   * pane), not inside the detail/summary pane (#184) — it is attribution
   * for the view, not for the statistics beside it, and `detail` stays
   * byte-identical (`detail ?? <DefaultDetail />`) whether or not `source`
   * is set. It also now shares the card's truncate-and-recover behaviour
   * instead of wrapping, so the row behaves the same way in both containers.
   */
  return (
    <Dialog open={state.expanded} onOpenChange={actions.setExpanded}>
      <ExpandDialog
        title={title ?? t("charts.chartFrame.defaultTitle")}
        description={description}
        detail={detail ?? <DefaultDetail />}
        detailLabel={t("charts.chartFrame.summaryDetailLabel")}
      >
        <div className="flex h-full flex-col">
          {toolbarCollapsed && hasMovedActions ? (
            <div
              data-slot="chart-frame-expanded-toolbar"
              className="flex shrink-0 justify-end pb-2"
            >
              <ChartFrameToolbar placement="expanded" />
            </div>
          ) : null}
          <div key={state.view} className={cn("min-h-0 flex-1", !still && VIEW_ENTER_CLASS)}>
            {state.view === "table" ? (
              renderTable(rows, columns)
            ) : (
              // The expanded view has room for every piece of furniture, so it
              // resets `density` to `"md"`; `interactions` still apply (RM-072).
              // It is also the chart's whole box: the plot fills the pane, over
              // its own `plotHeight` (ADR 0039 §3 rung 0).
              <ChartConfigBridge density="md" plotHeight="fill">
                {/* RM-145: the enlarged copy draws its own selection toolbar. */}
                <ChartFrameSelectionReset>
                  <div className="h-full">{children}</div>
                </ChartFrameSelectionReset>
              </ChartConfigBridge>
            )}
          </div>
          {footer}
        </div>
      </ExpandDialog>
    </Dialog>
  );
}

// ── Chart config bridge (RM-072) ──────────────────────────────────────────────

/**
 * Forwards the frame's `density`/`interactions` into `ChartConfigProvider`,
 * layered over any outer provider (springs, currency) rather than resetting it.
 * Renders no DOM, so a frame with neither prop keeps its exact markup.
 */
function ChartConfigBridge({
  density,
  plotHeight,
  children,
}: {
  density?: Responsive<ChartDensity>;
  plotHeight?: ChartHostPlotHeight;
  children: ReactNode;
}) {
  const outer = useChartConfig();
  const { meta } = useChartFrame();
  const value = useMemo(
    () => ({
      ...outer,
      interactions: meta.interactions,
      density: density ?? meta.density,
      plotHeight: plotHeight ?? outer.plotHeight,
    }),
    [outer, meta.interactions, meta.density, density, plotHeight],
  );
  return <ChartConfigProvider value={value}>{children}</ChartConfigProvider>;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * What the frame draws around the chart (RM-072).
 *
 * - `card` — today's bordered card with header, toolbar and source row.
 * - `tile` — no card surface (the host sheet tile owns border, radius and
 *   padding); header from `headerSlot`, menu from `menuSlot`, source row kept.
 * - `bare` — the chart body only.
 */
export type ChartFrameChrome = "card" | "tile" | "bare";

/** What `menuSlot` receives when it is a function (RM-072). */
export interface ChartFrameMenuApi {
  /** Toolbar features still available after data/loading degradation. */
  features: ChartFrameFeature[];
  view: "chart" | "table";
  /** Whether the body renders an exportable `<svg>`. */
  canExport: boolean;
  expand: () => void;
  toggleView: () => void;
  download: () => void;
  /** RM-117: `{ scale, plain }` override the frame's `exportOptions`. */
  exportSvg: (request?: ChartExportRequest) => void;
  exportPng: (request?: ChartExportRequest) => void;
}

export interface ChartFrameProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /**
   * Write the title as the CONCLUSION, not the chart type — "Revenue is up
   * 8% QoQ", not "Revenue chart". Put what each series means in prose in
   * `description` (lieflat's card contract).
   */
  title?: ReactNode;
  /**
   * Prose that IS the legend — what a reader needs to read the chart
   * correctly (series, units, scope), written as a sentence, not a caption.
   * Bold the finding with `<strong>`; colour-key a series in the prose with
   * `<InlineChip series="ram">short-term RAM</InlineChip>` — the chip takes
   * the series' colour from the chart inside this frame, and its accessible
   * name is the series name (RM-117).
   */
  description?: ReactNode;
  /**
   * Notes under the chart (RM-117): method, definitions, caveats. Italic,
   * above the footer; part of an exported picture.
   */
  notes?: ReactNode;
  /** "Chart: Author" at the start of the footer (RM-117). `kind` picks the word. */
  byline?: ChartFrameByline;
  /**
   * Text alternative for the whole picture (RM-117) — Datawrapper's "alt text".
   * Becomes the chart figure's `aria-describedby` content when the chart has
   * no description of its own; with no chart figure, the frame body becomes
   * the figure it describes.
   */
  altText?: string;
  /**
   * Footer links (RM-117), always drawn in Datawrapper's order: `"data"` (Get
   * the data → CSV), your own nodes (an Embed link), `"svg"`, `"png"`
   * (Download image). Built-ins degrade like the toolbar: no data → no
   * `"data"`, no `<svg>` → no image links. Never part of an exported picture.
   */
  actions?: ChartFrameAction[];
  /** Defaults for every export this frame starts — toolbar, menu and footer (RM-117). */
  exportOptions?: ChartExportRequest;
  /** Words of the footer row (RM-117) — pass your own to localise them. */
  footerLabels?: Partial<ChartFooterLabels>;
  /** Primary data input for table view and CSV download. */
  data?: Record<string, unknown>[];
  /**
   * Column definitions. Omitted → derived from Object.keys(data[0]).
   * Determines column order/labels in both the table view and CSV export.
   */
  columns?: ChartFrameColumn[];
  /** Right-pane content in the expand modal. Defaults to a data summary (row count + per-numeric-column min/max/avg). */
  detail?: ReactNode;
  /**
   * Which toolbar controls to show. Defaults to all five.
   * `table` and `download` are automatically hidden when `data` is absent/empty;
   * `export-svg`/`export-png` are automatically hidden when the chart body has
   * no `<svg>` (a non-chart placeholder, or the flipped-to-table view).
   */
  features?: ChartFrameFeature[];
  /**
   * The chart's own drawing height (ADR 0039): px, or `{ aspect }` (width ÷
   * height), optionally per breakpoint. The title, legend, notes and source
   * row are added AROUND it, so the frame is as tall as its content. Unset: the
   * chart's family default (2 : 1, and 1.25 : 1 when narrow, for line/bar/…).
   * With `chrome="tile"` and neither `plotHeight` nor `height`, the chart fills
   * the tile's remaining height instead (#444). `plotHeight={260}` keeps the
   * pre-ADR-0039 look of a card.
   */
  plotHeight?: Responsive<ChartPlotHeight>;
  /**
   * @deprecated Use `plotHeight` — it sets the chart's own height, and the
   * title, legend and notes are added around it. `height={n}` is now an alias
   * for `plotHeight={n}` (it no longer fixes the body); removed in 7.0.0.
   */
  height?: number;
  /**
   * Loading vs ready — renders a layout-shaped skeleton at the normal body
   * height and suppresses the expand/flip-to-table/download toolbar
   * (meaningless with no data yet). Default: `false`.
   */
  loading?: boolean;
  /**
   * Custom table renderer for the flip-to-table view.
   * Defaults to the @elabs-ai/components-ui Table primitive.
   */
  renderTable?: (rows: Record<string, unknown>[], columns: ChartFrameColumn[]) => ReactNode;
  /**
   * Custom CSV download handler. Defaults to the local RFC-4180 serializer
   * (injection-guarded). The canonical reusable version is @elabs-ai/components-data `toCsv`;
   * wire it here, or use the `chart-frame-data` registry block
   * (`npx shadcn add chart-frame-data`) for the full sortable DataTable + downloadCsv.
   */
  onDownload?: (rows: Record<string, unknown>[], columns: ChartFrameColumn[]) => void;
  /**
   * Routes an SVG/PNG export to the caller — with the generated `Blob` and
   * filename — instead of triggering a local browser download. Mirrors
   * `onDownload`, for apps that want to route an export through their own
   * storage. When absent, the built-in handler downloads the file directly.
   */
  onExport?: ChartFrameExportHandler;
  /**
   * Attribution / provenance footer — e.g. "Source: Internal analytics,
   * updated daily". Renders as the card's all-caps, letter-spaced source row
   * (the fourth part of lieflat's card contract) inline and in the expand
   * modal, under the chart in both — never appended to the summary
   * statistics; when it is a plain string it also lands as a trailing
   * `# source: …` comment row in the downloaded CSV, and as a bottom row in
   * an SVG/PNG export. Hidden when absent. A string that overflows the row
   * stays fully recoverable — a native `title` and, once it measurably
   * overflows, a keyboard-reachable tooltip (#184). A non-string node keeps
   * only the CSS caps with no overflow recovery — keep it short, or accept
   * it may be visually truncated with no fallback.
   *
   * RM-117: `{ name, href }` names and links the source. With that form, a
   * `byline` or `actions`, the source joins the footer row as "Source: Name"
   * instead of the all-caps row.
   */
  source?: ReactNode | ChartFrameSourceLink;
  /**
   * Surface drawn around the chart (RM-072). Default `"card"` — byte-identical
   * to a frame without the prop. See `ChartFrameChrome`.
   */
  chrome?: ChartFrameChrome;
  /**
   * How loud the title is. `"default"` is a card title inside a dashboard — one of many.
   * `"headline"` is a published figure standing on its own: the title takes the `text-title`
   * role and balances its lines, and the description steps up to body size in the foreground
   * ink, because in a standalone figure the description is reading text, not a caption.
   */
  titleSize?: "default" | "headline";
  /** `chrome="tile"` only: replaces the default title/description header. */
  headerSlot?: ReactNode;
  /**
   * `chrome="tile"` only: replaces the inline toolbar. A function receives the
   * frame's actions, so a host kebab menu can open the expand modal, flip to
   * the table or export without reaching into context.
   */
  menuSlot?: ReactNode | ((api: ChartFrameMenuApi) => ReactNode);
  /** Fires when the expand modal opens or closes, however it was triggered. */
  onExpandChange?: (open: boolean) => void;
  /**
   * Which interaction layers the chart mounts (`passive` tooltips, `active`
   * brush/datapoint targets, `select` datapoint activation, `edit`).
   * Defaults: all `true` except `edit: false`. Forwarded to every chart
   * family through `useChartConfig()`.
   */
  interactions?: ChartInteractions;
  /**
   * Selection chrome defaults for the framed chart (RM-145). A chart listing
   * `selectionGestures` puts its `ChartSelectionToolbar` in the frame's action
   * row; `toolbar: "none"` keeps it out, and `confirm` sets the chart's default
   * `selectionConfirm` (a brand theme modelled on the associative suite asks
   * for `"explicit"`). The chart's own props always win.
   */
  selection?: ChartFrameSelectionOptions;
  /**
   * Furniture tier (`"xs" | "sm" | "md" | "lg"`, default `"md"`). Forwarded to
   * every chart family through `useChartConfig()`; the frame itself drops
   * `description` and the source row at `xs` and clamps the title to one line
   * at `xs`/`sm`. Optionally per breakpoint (ADR 0039): inside a `narrow`
   * chart `md`/`lg` become `sm` unless an explicit `narrow` entry says
   * otherwise (`{ base: "md", narrow: "md" }` keeps the legend and value axis).
   */
  density?: Responsive<ChartDensity>;
  /**
   * Lets the reader select the frame's title: called with `{ kind: "title" }`
   * by a click or from the keyboard. The chart inside reports its own parts
   * through its own `onPartSelect`.
   */
  onPartSelect?: ChartPartSelectHandler;
  /** The chart content. Rendered in both inline and expanded modal positions. */
  children: ReactNode;
}

export const ChartFrame = forwardRef<HTMLDivElement, ChartFrameProps>(function ChartFrame(
  {
    title,
    description,
    data,
    columns: columnsProp,
    detail,
    features: featuresProp,
    plotHeight,
    height,
    onPartSelect,
    renderTable,
    onDownload,
    onExport,
    loading = false,
    source,
    notes,
    byline,
    altText,
    actions,
    exportOptions,
    footerLabels,
    chrome = "card",
    titleSize = "default",
    headerSlot,
    menuSlot,
    onExpandChange,
    interactions,
    selection,
    density = "md",
    className,
    children,
    ...props
  },
  ref,
) {
  const hasData = Array.isArray(data) && data.length > 0;
  if (height !== undefined) {
    warnChartOnce(
      "ChartFrame.height",
      '[ChartFrame] "height" is deprecated and will be removed in 7.0.0. Use "plotHeight": it sets the chart\'s own height, and the title, legend and notes are added around it.',
    );
  }

  // Derive resolved columns from data keys when not specified.
  const firstRow = hasData ? data![0] : undefined;
  const resolvedColumns: ChartFrameColumn[] =
    columnsProp ?? (firstRow !== undefined ? Object.keys(firstRow).map((k) => ({ key: k })) : []);

  // Feature degradation: table/download require data; export-svg/export-png
  // require a rendered <svg> (checked at runtime via `state.hasSvg`, so they
  // stay in the resolved set here — same shape as "expand", which needs
  // neither). Every toolbar control is meaningless while loading.
  const allFeatures: ChartFrameFeature[] = featuresProp ?? [
    "expand",
    "table",
    "download",
    "export-svg",
    "export-png",
  ];
  const resolvedFeatures: ChartFrameFeature[] = loading
    ? []
    : hasData
      ? allFeatures
      : allFeatures.filter((f) => f === "expand" || f === "export-svg" || f === "export-png");

  const sourceText =
    typeof source === "string"
      ? source
      : isChartSourceLink(source) && typeof source.name === "string"
        ? source.name
        : undefined;
  const resolvedDownload =
    onDownload ??
    ((rows: Record<string, unknown>[], cols: ChartFrameColumn[]) =>
      localDownloadCsv(rows, cols, "chart-data", sourceText));

  return (
    <ChartFrameProvider
      rows={data ?? []}
      columns={resolvedColumns}
      features={resolvedFeatures}
      title={title}
      description={description}
      source={sourceText}
      onDownload={resolvedDownload}
      onExport={onExport}
      exportOptions={exportOptions}
      loading={loading}
      density={resolveResponsive(density, "wide")}
      interactions={interactions}
      onExpandChange={onExpandChange}
    >
      <ChartFrameSelectionProvider defaults={selection} hasSlot={menuSlot === undefined}>
        <ChartFrameInner
          ref={ref}
          chrome={chrome}
          titleSize={titleSize}
          headerSlot={headerSlot}
          menuSlot={menuSlot}
          onPartSelect={interactions?.select === false ? undefined : onPartSelect}
          className={className}
          plotHeight={plotHeight ?? height}
          densityInput={density}
          detail={detail}
          renderTable={renderTable}
          title={title}
          description={description}
          source={source}
          notes={notes}
          byline={byline}
          altText={altText}
          actions={actions}
          footerLabels={footerLabels}
          {...props}
        >
          {children}
        </ChartFrameInner>
      </ChartFrameSelectionProvider>
    </ChartFrameProvider>
  );
});

/**
 * Content boxes whose size sets the chart body's scroll size: a chart's own drawing (the
 * outermost `<svg>`, not its parts), a canvas plot, the table view.
 */
/** `titleSize="headline"`: a figure's own headline, and a description that is reading text. */
const HEADLINE_TITLE = "text-title text-balance";
const HEADLINE_DESCRIPTION = "text-body text-foreground";

const OVERFLOW_CONTENT_BOXES = "svg:not(svg svg), canvas, table";
/** An added or removed node that may hold (or be) one of {@link OVERFLOW_CONTENT_BOXES}. */
const isContentBox = (node: Node) =>
  node instanceof HTMLElement || (node instanceof SVGSVGElement && !node.ownerSVGElement);

/**
 * Reports whether `el` scrolls, now and on every later size change.
 *
 * The body and its wrapper are both 100% boxes, so neither resizes when only the
 * content does: a chart redraws its <svg> at the new width a beat after the body
 * shrank, and the overflow that measured true a moment earlier is gone with no resize
 * to report it. So the content boxes that set the scroll size are observed too: the
 * children the caller handed in, drawings, canvases, tables. `refresh` picks up new
 * ones as the content mounts.
 */
function watchOverflow(el: HTMLElement, report: (overflowing: boolean) => void) {
  if (typeof ResizeObserver === "undefined") return { refresh: () => {}, disconnect: () => {} };
  const measure = () =>
    report(el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
  const observer = new ResizeObserver(measure);
  const refresh = () => {
    observer.disconnect();
    observer.observe(el);
    const wrapper = el.firstElementChild;
    if (wrapper) observer.observe(wrapper);
    for (const box of wrapper?.children ?? []) observer.observe(box);
    for (const box of el.querySelectorAll(OVERFLOW_CONTENT_BOXES)) observer.observe(box);
    measure();
  };
  refresh();
  return { refresh, disconnect: () => observer.disconnect() };
}

// Inner component that consumes the context (avoids provider/consumer in the
// same render function).
interface ChartFrameInnerProps extends Omit<HTMLAttributes<HTMLDivElement>, "title" | "children"> {
  plotHeight?: Responsive<ChartPlotHeight>;
  densityInput: Responsive<ChartDensity>;
  detail?: ReactNode;
  renderTable?: (rows: Record<string, unknown>[], columns: ChartFrameColumn[]) => ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  source?: ReactNode | ChartFrameSourceLink;
  notes?: ReactNode;
  byline?: ChartFrameByline;
  altText?: string;
  actions?: ChartFrameAction[];
  footerLabels?: Partial<ChartFooterLabels>;
  chrome: ChartFrameChrome;
  titleSize: "default" | "headline";
  headerSlot?: ReactNode;
  menuSlot?: ChartFrameProps["menuSlot"];
  onPartSelect?: ChartPartSelectHandler;
  children: ReactNode;
}

const ChartFrameInner = forwardRef<HTMLDivElement, ChartFrameInnerProps>(function ChartFrameInner(
  {
    plotHeight,
    densityInput,
    detail,
    renderTable: renderTableProp,
    title: titlePropIn,
    description,
    source: sourcePropIn,
    notes: notesProp,
    byline: bylineProp,
    altText: altTextProp,
    actions: footerActions,
    footerLabels,
    chrome,
    titleSize,
    headerSlot,
    menuSlot,
    onPartSelect,
    className,
    children,
    ...props
  },
  ref,
) {
  const { state, actions, meta, refs } = useChartFrame();
  const { rows, columns, loading, density } = meta;
  // The provider already resolved the frame's own explicit `title` prop
  // against the chrome title a chart in the body (AutoChart) handed up
  // (`ChartFrameProvider`) — this is the one value the header, the dialog
  // heading, the table caption default and the export filename all agree on.
  const title = meta.title;
  const hasExplicitTitle = titlePropIn !== undefined;
  const resolvedRenderTable =
    renderTableProp ??
    ((rows: Record<string, unknown>[], cols: ChartFrameColumn[]) => (
      <DefaultTable rows={rows} columns={cols} caption={title} />
    ));
  // `<ChartTooltip valueInTitle>` (#610): the hovered value replaces the title
  // this frame draws. Offered only where there IS a title to replace — not
  // `bare`, not a tile whose `headerSlot` owns its header.
  const valueTitleStore = useChartFrameValueTitleStore();
  const showsTitle =
    Boolean(title) && (chrome === "card" || (chrome === "tile" && headerSlot === undefined));
  // Whether THIS render draws the chrome-registered title as ITS OWN
  // header — only when there is no explicit `title` prop overriding it (an
  // explicit title keeps both, unchanged). `AutoChart` reads this (via
  // `ChartFrameChromeTitleContext`, wrapped around `children` below) to
  // decide whether its own in-body title is now redundant. The inline body
  // and the expand dialog differ: `showsTitle` is chrome/headerSlot-gated for
  // the inline header, but `ExpandDialog` always draws SOME title (falling
  // back to a generic one) — inside the dialog, only "is there a real title
  // and is it not explicit" matters.
  const chromeTitleShownInline = showsTitle && !hasExplicitTitle;
  const chromeTitleShownModal = Boolean(title) && !hasExplicitTitle;
  // The swap's one polite status. It sits FIRST in the frame root, out of flow
  // (`sr-only` is absolute) — never beside the title: Tailwind v4 `space-y-*`
  // margins every child but the last, so a sibling there grew the header 4px,
  // the chart body briefly overflowed into a scroll-region tab stop, and the
  // first Tab never reached a datapoint (#610 round 1).
  const valueTitleStatus = showsTitle ? (
    <ChartFrameValueTitleStatus store={valueTitleStore} />
  ) : null;
  // RM-072 density: `xs` has no room for prose or attribution; `xs`/`sm`
  // clamp the title to one line and collapse the toolbar to Expand
  // (`useToolbarCollapsed`, #444). `md`/`lg` leave the header untouched.
  const compact = density === "xs" || density === "sm";
  const headline = titleSize === "headline";
  const visibleDescription = density === "xs" ? undefined : description;
  // RM-117: a chart inside the frame (AutoChart) may hand chrome up; the
  // frame's own props win.
  const sourceProp = sourcePropIn ?? meta.chrome.source;
  const notesAll = notesProp ?? meta.chrome.notes;
  const bylineAll = bylineProp ?? meta.chrome.byline;
  const altText = altTextProp ?? meta.chrome.altText;
  const source = density === "xs" ? undefined : sourceProp;
  const notes = density === "xs" ? undefined : notesAll;
  const byline = density === "xs" ? undefined : bylineAll;
  const { t } = useLocale();
  // RM-187: the footer words come from the catalogue; `footerLabels` still wins.
  const footerWords = useMemo<ChartFooterLabels>(
    () => ({
      chart: t("charts.chartFrame.footerChart"),
      map: t("charts.chartFrame.footerMap"),
      table: t("charts.chartFrame.footerTable"),
      source: t("charts.chartFrame.footerSource"),
      getTheData: t("charts.chartFrame.footerGetTheData"),
      downloadImage: t("charts.chartFrame.footerDownloadImage"),
      downloadSvg: t("charts.chartFrame.footerDownloadSvg"),
    }),
    [t],
  );
  // The footer row (RM-117) replaces the all-caps source row once there is
  // more than a plain source to show; a frame with only `source` keeps it.
  const footerRow = (
    shownSource: ReactNode | ChartFrameSourceLink,
    shownByline: ChartFrameByline | undefined,
    shownNotes: ReactNode,
    rowClassName?: string,
  ): ReactNode => {
    const richFooter = Boolean(
      shownByline || footerActions?.length || isChartSourceLink(shownSource),
    );
    const notesNode = shownNotes ? (
      <p data-slot="chart-frame-notes" className="text-meta text-chart-foreground-muted italic">
        {shownNotes}
      </p>
    ) : null;
    const row = richFooter ? (
      <ChartFooter
        byline={shownByline}
        source={shownSource}
        actions={footerActions}
        labels={{ ...footerWords, ...footerLabels }}
        className={rowClassName}
      />
    ) : shownSource ? (
      <ChartSourceRow source={shownSource as ReactNode} className={rowClassName} />
    ) : null;
    if (!notesNode) return row;
    return (
      <>
        {notesNode}
        {row}
      </>
    );
  };

  // Merge the caller's forwarded ref with the internal `card` ref (RM-042):
  // export reads the card's resolved background at click time via
  // `refs.card.current`, which only ChartFrameInner can attach since the
  // provider renders no DOM of its own.
  const mergedCardRef = useCallback(
    (node: HTMLDivElement | null) => mergeRefs(refs.card, ref)(node),
    [ref, refs.card],
  );

  // Registers whether the chart body currently renders an <svg> — the
  // export-svg/export-png toolbar controls read this off `state.hasSvg`
  // (RM-042). Re-checked on a view flip or loading toggle and, since a chart
  // family may mount its <svg> asynchronously, by the frame's body observer
  // below whenever a box enters or leaves the body.
  const syncHasSvgRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const update = () => actions.setHasSvg(hasChartSvg(refs.chartBody.current));
    update();
    syncHasSvgRef.current = update;
  }, [actions, refs.chartBody, state.view, loading, chrome]);

  // RM-117 altText: the chart figure's description when it has none; with no
  // chart figure at all, the chart body becomes the figure it describes.
  const altId = useId();
  const [altTarget, setAltTarget] = useState<"chart" | "frame" | "none">("none");
  // The live re-check, for the frame's body observer below; null with no `altText` to place.
  const syncAltTextRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const container = refs.chartBody.current;
    if (!altText || !container || state.view !== "chart") {
      setAltTarget("none");
      return undefined;
    }
    let wired: Element | null = null;
    // Only ever takes back the frame's own id: the chart may have set its own since.
    const release = () => {
      if (wired?.getAttribute("aria-describedby") === altId) {
        wired.removeAttribute("aria-describedby");
      }
      wired = null;
    };
    const update = () => {
      const figure = container.querySelector('[role="figure"]');
      if (wired && wired !== figure) release();
      if (!figure) {
        setAltTarget("frame");
        return;
      }
      const describedBy = figure.getAttribute("aria-describedby");
      if (describedBy === null || describedBy === altId) {
        // Written only when missing: the write is itself a mutation the observer reports.
        if (describedBy === null) figure.setAttribute("aria-describedby", altId);
        wired = figure;
        setAltTarget("chart");
        return;
      }
      wired = null;
      setAltTarget("none");
    };
    update();
    syncAltTextRef.current = update;
    return () => {
      syncAltTextRef.current = null;
      release();
    };
  }, [altText, altId, refs.chartBody, state.view, loading, chrome]);

  // A tile without a plot height fills its host (#444). Every other frame is
  // as tall as its content: the chart sizes its own plot (ADR 0039 §3).
  const fillHost = chrome === "tile" && plotHeight === undefined;
  const titleText = typeof title === "string" ? title : undefined;

  // WCAG 2.1.1 (axe `scrollable-region-focusable`, #432 round 3): this box is
  // `overflow-auto`, so it needs a keyboard tab stop whenever its content is
  // genuinely taller/wider than it — a real timing race at narrow tile
  // widths, not a fixed layout. Unlike `side-dock-body`
  // (packages/ui/src/components/side-dock/side-dock.tsx), whose
  // caller-supplied children are assumed to always be able to overflow, a
  // chart's content is data-dependent and can fit OR overflow depending on
  // the tile's own size, so `tabIndex`/the accessible name are measured with
  // a `ResizeObserver` rather than always on — that also keeps the DOM
  // byte-identical (no `tabIndex`, no `aria-label`) for the common
  // non-overflowing case, so no existing chart snapshot/story changes.
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  // ADR 0039: the frame's own tier (measured on the body) scopes frame-level
  // parts outside the chart container, e.g. a legend composed beside it.
  const { ref: bodyRef, breakpoint } = useMeasuredChartBreakpoint(bodyScrollRef);
  /** b-3: the header stacks at the narrow tier — see the `CardHeader` below. */
  const stackHeader = breakpoint === "narrow";
  // A chart that sizes its own plot box (a `ChartPlotRoot`/`ChartPlotBox`
  // reading the plot-height context) registers here; while one is mounted the
  // body is as tall as its content (ADR 0039 §3). Anything else — plain
  // children, a canvas plot such as the process DottedChart, the table flip —
  // keeps the bounded body box it always had: `plotHeight` (or the deprecated
  // `height`), else 260 px.
  // A still server render cannot learn who registered, so it lets the content size the body.
  const still = useStaticChartPreview();
  const stillFirst = useStaticFirstRender();
  const [plotConsumers, setPlotConsumers] = useState(0);
  const registerPlotConsumer = useCallback(() => {
    setPlotConsumers((n) => n + 1);
    return () => setPlotConsumers((n) => n - 1);
  }, []);
  const bodyBoxStyle = fillHost
    ? undefined
    : loading
      ? // Not-ready: the skeleton takes the plot box the chart will take.
        resolvePlotBoxStyle(
          { plotHeight, defaultPlotHeight: DEFAULT_CHART_PLOT_HEIGHT },
          breakpoint,
        )
      : plotConsumers > 0 || stillFirst
        ? undefined
        : resolvePlotBoxStyle({ plotHeight, defaultPlotHeight: BOUNDED_BODY_HEIGHT }, breakpoint);

  // The frame's ONE body observer (RM-241). It watches the scroll box, which
  // outlives a view flip, a loading toggle and every re-render of `children`, so
  // it is built once per box (only a `chrome` change swaps the box) and serves
  // the three things that depend on what the chart mounted: the export
  // controls, the alt text and the overflow tab stop. It reaches the first two
  // through refs: rebuilding it because a callback changed would drop the
  // mutations of that same commit, which are still queued when effects run.
  useEffect(() => {
    const el = bodyScrollRef.current;
    if (!el) return undefined;
    const overflow = watchOverflow(el, setOverflowing);
    const mutations = new MutationObserver((records) => {
      // Hovering or animating a chart churns nodes INSIDE its <svg>; none of them matter here.
      const boxesChanged = records.some((r) =>
        [...r.addedNodes, ...r.removedNodes].some(isContentBox),
      );
      if (boxesChanged) {
        syncHasSvgRef.current?.();
        overflow.refresh();
      }
      if (boxesChanged || records.some((r) => r.type === "attributes")) syncAltTextRef.current?.();
    });
    mutations.observe(el, {
      childList: true,
      subtree: true,
      // A re-render can turn an existing element into the chart figure, or (un)describe it.
      attributes: true,
      attributeFilter: ["role", "aria-describedby"],
    });
    return () => {
      overflow.disconnect();
      mutations.disconnect();
    };
  }, [chrome]);

  const body = (
    <div
      ref={bodyRef}
      style={bodyBoxStyle}
      className={cn(
        "w-full overflow-auto",
        fillHost && "h-full",
        overflowing && "focus-ring-inset",
      )}
      tabIndex={overflowing ? 0 : undefined}
      {...(loading
        ? { role: "status", "aria-live": "polite" as const }
        : overflowing
          ? {
              // ARIA 1.2 forbids `aria-label` on a generic element (axe
              // `aria-prohibited-attr`) — `role="group"` gives the label a
              // host without adding landmark noise (not `region`/`article`).
              role: "group" as const,
              "aria-label": t("charts.chartFrame.scrollableRegion", {
                title: titleText ?? t("charts.chartFrame.defaultTitle"),
              }),
            }
          : {})}
    >
      {loading ? (
        <>
          <span className="sr-only">{t("charts.chart.loading")}</span>
          <Skeleton className="size-full" />
        </>
      ) : (
        // Key on the active view so each flip remounts the subtree and the
        // incoming chart/table fades+settles in. tw-animate-css is globally
        // motion-gated (retimed via --t-*, floored under reduced motion);
        // motion-reduce:animate-none removes the movement entirely.
        <div
          key={state.view}
          ref={refs.chartBody}
          className={cn("size-full", !still && VIEW_ENTER_CLASS)}
          {...(altTarget === "frame"
            ? {
                role: "figure" as const,
                "aria-label": titleText ?? t("charts.chartFrame.defaultTitle"),
                "aria-describedby": altId,
              }
            : {})}
        >
          {altText && altTarget !== "none" ? (
            <span id={altId} className="sr-only" data-slot="chart-frame-alt-text">
              {altText}
            </span>
          ) : null}
          {state.view === "table" ? (
            resolvedRenderTable(rows, columns)
          ) : (
            <ChartConfigBridge density={densityInput}>
              <ChartFramePlotHeightProvider
                value={fillHost ? "fill" : plotHeight}
                onPlotConsumer={registerPlotConsumer}
              >
                {/* A labelled chart takes `altText` as its own description (over
                    its generated summary) through this seam — RM-117. */}
                <ChartFrameAltTextContext value={altText}>
                  <ChartFrameValueTitleContext value={showsTitle ? valueTitleStore : null}>
                    <ChartFrameChromeTitleContext value={chromeTitleShownInline}>
                      <ChartBreakpointScope breakpoint={breakpoint}>
                        {children}
                      </ChartBreakpointScope>
                    </ChartFrameChromeTitleContext>
                  </ChartFrameValueTitleContext>
                </ChartFrameAltTextContext>
              </ChartFramePlotHeightProvider>
            </ChartConfigBridge>
          )}
        </div>
      )}
    </div>
  );

  const modal = (
    <ChartFrameModal
      detail={detail}
      renderTable={resolvedRenderTable}
      footer={
        notesAll || bylineAll || footerActions?.length || isChartSourceLink(sourceProp) ? (
          // `pt-2` (tighter than the view pane's own `p-4`) reads as a
          // footnote closer to the pane's edge than to the chart above it.
          <div className="flex shrink-0 flex-col gap-1 pt-2">
            {footerRow(sourceProp, bylineAll, notesAll)}
          </div>
        ) : sourceProp ? (
          <ChartSourceRow source={sourceProp as ReactNode} className="shrink-0 pt-2" />
        ) : null
      }
    >
      {/* `ExpandDialog` always draws SOME title (chrome, or a generic
          fallback) — never gated by `chrome`/`headerSlot` the way the inline
          header is. */}
      <ChartFrameChromeTitleContext value={chromeTitleShownModal}>
        {children}
      </ChartFrameChromeTitleContext>
    </ChartFrameModal>
  );

  if (chrome === "bare") {
    return (
      <>
        <div
          ref={mergedCardRef}
          data-slot="chart-frame"
          data-chrome="bare"
          data-chart-breakpoint={breakpoint}
          className={cn("flex min-h-0 min-w-0 flex-col", className)}
          {...props}
        >
          {body}
        </div>
        {modal}
      </>
    );
  }

  if (chrome === "tile") {
    const menu =
      typeof menuSlot === "function"
        ? menuSlot({
            features: meta.features,
            view: state.view,
            canExport: state.hasSvg,
            expand: () => actions.setExpanded(true),
            toggleView: actions.toggleView,
            download: actions.download,
            exportSvg: (request?: ChartExportRequest) => actions.exportSvg(request),
            exportPng: (request?: ChartExportRequest) => actions.exportPng(request),
          })
        : menuSlot;
    const hasDefaultHeader = Boolean(title || visibleDescription);
    // A tile with no header content but a menu (an untitled KPI, a bare image) keeps the menu
    // floating over its top-end corner instead of spending a whole header row on it — on a
    // two-row tile that row is a third of the height.
    const floatingMenu = headerSlot === undefined && !hasDefaultHeader && menuSlot !== undefined;
    return (
      <>
        <div
          ref={mergedCardRef}
          data-slot="chart-frame"
          data-chrome="tile"
          data-chart-breakpoint={breakpoint}
          className={cn(
            "flex min-h-0 min-w-0 flex-col gap-2",
            fillHost && "h-full",
            floatingMenu && "relative",
            className,
          )}
          {...props}
        >
          {valueTitleStatus}
          {floatingMenu ? (
            <div
              data-slot="chart-frame-menu-floating"
              data-chart-export="exclude"
              className="absolute end-0 top-0 z-10"
            >
              {menu}
            </div>
          ) : headerSlot !== undefined || hasDefaultHeader || menuSlot !== undefined ? (
            <div
              data-slot="chart-frame-header"
              className="flex min-w-0 shrink-0 flex-row items-start justify-between gap-2"
            >
              {headerSlot !== undefined ? (
                <div className="min-w-0 flex-1">{headerSlot}</div>
              ) : (
                <div className="min-w-0 flex-1 space-y-1">
                  {title && (
                    <ChartTitlePart onPartSelect={onPartSelect}>
                      <CardTitle className={cn(headline && HEADLINE_TITLE, compact && "truncate")}>
                        <ChartFrameTitleText store={valueTitleStore} title={title} />
                      </CardTitle>
                    </ChartTitlePart>
                  )}
                  {visibleDescription && (
                    <CardDescription className={cn(headline && HEADLINE_DESCRIPTION)}>
                      {visibleDescription}
                    </CardDescription>
                  )}
                </div>
              )}
              {menuSlot !== undefined ? (
                <div data-chart-export="exclude" className="contents">
                  {menu}
                </div>
              ) : (
                <ChartFrameToolbar />
              )}
            </div>
          ) : (
            <div data-slot="chart-frame-header" className="flex shrink-0 justify-end">
              <ChartFrameToolbar />
            </div>
          )}
          <div data-slot="chart-frame-body" className="min-h-0 flex-1">
            {body}
          </div>
          {notes || byline || footerActions?.length || isChartSourceLink(source) ? (
            <div data-slot="chart-frame-bottom" className="flex w-full shrink-0 flex-col gap-1">
              {footerRow(source, byline, notes, "w-full")}
            </div>
          ) : source ? (
            <ChartSourceRow source={source as ReactNode} className="w-full shrink-0" />
          ) : null}
        </div>
        {modal}
      </>
    );
  }

  return (
    <>
      <Card
        ref={mergedCardRef}
        data-chart-breakpoint={breakpoint}
        className={cn("flex flex-col", className)}
        {...props}
      >
        {valueTitleStatus}
        {/*
          b-3: below 480 px of frame width the header STACKS. Side by side, a
          toolbar is a fixed width and the title is whatever is left: in a
          280 px card five action buttons held 178 px of a 278 px row and the
          title wrapped one word per line, 13 lines of a 57 px column. The
          toolbar's own collapse (#444) only fires for a frame that has an
          `expand` feature to collapse INTO, so it cannot be the guard here.
          Stacked, the title gets the full width and the actions keep their
          own row, right-aligned where they were.
        */}
        <CardHeader
          className={
            stackHeader
              ? "flex flex-col items-stretch gap-2 space-y-0 pb-2"
              : "flex flex-row items-start justify-between gap-2 space-y-0 pb-2"
          }
        >
          {/* `flex-1` (basis 0) so the toolbar keeps its natural width and the
              TEXT wraps first; the toolbar only wraps its groups once the row is
              narrower than the toolbar itself. */}
          <div
            className={cn(
              "space-y-1",
              stackHeader ? undefined : "min-w-0 flex-1",
              compact && "min-w-0",
            )}
          >
            {title && (
              <ChartTitlePart onPartSelect={onPartSelect}>
                <CardTitle
                  className={cn(headline ? HEADLINE_TITLE : "text-base", compact && "truncate")}
                >
                  <ChartFrameTitleText store={valueTitleStore} title={title} />
                </CardTitle>
              </ChartTitlePart>
            )}
            {visibleDescription && (
              <CardDescription className={cn(headline && HEADLINE_DESCRIPTION)}>
                {visibleDescription}
              </CardDescription>
            )}
          </div>
          {stackHeader ? (
            <div className="flex justify-end">
              <ChartFrameToolbar />
            </div>
          ) : (
            <ChartFrameToolbar />
          )}
        </CardHeader>
        <CardContent className="flex-1 pt-0">{body}</CardContent>
        {source || notes || byline || footerActions?.length ? (
          // `pb-3` (tighter than the card's default `pb-6`) reads as a
          // footnote sitting close to the card's edge, not a fourth content
          // block equidistant from the chart above and the edge below (#184).
          <CardFooter
            className={cn(
              "pt-0 pb-3",
              (notes || byline || footerActions?.length || isChartSourceLink(source)) &&
                "flex-col items-stretch gap-1",
            )}
          >
            {footerRow(source, byline, notes, "w-full")}
          </CardFooter>
        ) : null}
      </Card>

      {modal}
    </>
  );
});
