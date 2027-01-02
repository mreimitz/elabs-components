"use client";

/**
 * `ChartDatapointLayer` — the keyboard/AT half of the chart interaction
 * contract (#349).
 *
 * ## Why a separate DOM layer at all
 *
 * Every chart SVG body in this package is `aria-hidden="true"` (see
 * `chart-a11y.tsx`): the raw paths carry no meaning for AT. A focusable element
 * inside an `aria-hidden` subtree is the axe `aria-hidden-focus` violation, and
 * axe is BLOCKING on a ratchet in this repo — so `tabIndex` on an SVG `<rect>`
 * is not an option. The keyboard targets therefore live OUTSIDE the `<svg>`, as
 * real `<button>`s in a positioned sibling layer.
 *
 * ## The three constraints that shape this file
 *
 * 1. **`pointer-events: none` on the layer.** The SVG underneath still owns
 *    mousemove (crosshair, tooltip) and click. A layer that swallowed pointer
 *    events would silently kill hover tooltips on line/area — the single most
 *    likely way to break this feature, and the reason a regression test asserts
 *    tooltips still appear with `onDatapointClick` set. Keyboard activation of a
 *    focused `<button>` is unaffected by `pointer-events`.
 * 2. **One tab stop.** Roving tabindex: exactly one target is `tabIndex={0}`,
 *    the rest `-1`. Arrow keys move within/between series, Home/End jump. A
 *    500-point series must not add 500 tab stops.
 * 3. **No layout reads.** Targets carry geometry the shapes ALREADY computed
 *    from the scales — never `getBBox()`/`getBoundingClientRect()` (see
 *    `.claude/rules/interaction-guidelines.md`, "No layout reads in render").
 *
 * ## Registration
 *
 * Shapes/containers publish their targets through `useRegisterDatapointTargets`
 * into a ref-backed store; the layer subscribes with `useSyncExternalStore`. So
 * a registry write re-renders the LAYER only, never the shapes — which is what
 * keeps a large series from re-render-storming.
 */

import {
  createContext,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { cn, mergeRefs, useCopyToClipboard } from "@elabs-ai/components-ui";
import { useChartLocale } from "./chart-locale";
import type {
  ChartDatapoint,
  ChartDatapointClickHandler,
  ChartDatapointLabel,
} from "./chart-datapoint";
import { formatExactDate, getNumberFormat } from "./chart-formatters";
import type { ChartDateOptions } from "./chart-locale-tag";
import { fallbackXLabel } from "./chart-x-value-utils";
import { resolveMarkState, useChartSelection } from "./chart-selection";
import { useChartSelectionSession } from "./selection/selection-session-context";
import { markKeyboardReplay } from "./tooltip/placement/pointer-tracker";
import { exactValueString } from "./value-format";
import { useChartConfig } from "./chart-config-context";
import ChartStableContext from "./chart-context";
import { useChartTranslate } from "./chart-messages";
import { useChartPartSelect } from "./annotations/chart-editing-context";

/** WCAG 2.5.8 (Target Size, Minimum). Every hit box is padded up to this. */
export const MIN_DATAPOINT_TARGET_SIZE = 24;

/** Default dev-warning threshold on the number of keyboard targets. */
export const DEFAULT_MAX_INTERACTIVE_DATAPOINTS = 500;

/** A registered keyboard target: a datapoint plus where it sits in the chart box. */
export interface ChartDatapointTarget extends Omit<ChartDatapoint, "source"> {
  /** Stable key, unique within the chart. */
  id: string;
  /**
   * Which arrow-key ROW this target belongs to (one row per series). Left/Right
   * move within a row, Up/Down across rows.
   */
  seriesIndex: number;
  /** Hit box in the chart container's own coordinate space, already padded. */
  rect: { x: number; y: number; width: number; height: number };
  /**
   * Where the datapoint itself sits, in the same space as `rect`. Set it when the
   * box is not centred on the point (one pushed back into the plot); focus then
   * shows the hover of this x and not of the box's centre.
   */
  pointX?: number;
  /**
   * Position within the arrow-key row, where that is not the datapoint's `index`: a
   * scatter's rows can be in any order, its keys still move left to right.
   */
  order?: number;
  /** The value in words, for a target whose value is no number: spoken and copied as it is. */
  text?: string;
}

/**
 * Pads a hit box up to the minimum target size, keeping it centred on the real
 * geometry. A 3px-wide line point or a 6px bar becomes a comfortable 24×24
 * without moving where it appears to be.
 */
export function padDatapointRect(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): ChartDatapointTarget["rect"] {
  const width = Math.max(rect.width, MIN_DATAPOINT_TARGET_SIZE);
  const height = Math.max(rect.height, MIN_DATAPOINT_TARGET_SIZE);
  return {
    x: rect.x - (width - rect.width) / 2,
    y: rect.y - (height - rect.height) / 2,
    width,
    height,
  };
}

/**
 * Keeps a hit box inside the plot it belongs to (RM-127, a-7). A point's band
 * is `plotWidth / (n − 1)` wide and CENTRED on the point, so the first and
 * last point of a series hang half a band outside the plot — with three points
 * over a 763 px plot that is 197 px past each edge, which on a 900 px page is a
 * horizontal scrollbar and a first Tab stop painted off-screen. Clamping gives
 * the two end points a half band, exactly as `chart-selection.ts` already
 * clamps its brush columns.
 *
 * A half band can fall under {@link MIN_DATAPOINT_TARGET_SIZE}; it is then
 * grown back INWARD (never past the far edge) so the target stays operable.
 */
export function clampDatapointRectToPlot(
  rect: ChartDatapointTarget["rect"],
  plot: { x: number; width: number },
): ChartDatapointTarget["rect"] {
  if (!(Number.isFinite(plot.x) && Number.isFinite(plot.width)) || plot.width <= 0) {
    return rect;
  }
  const plotRight = plot.x + plot.width;
  const left = Math.max(rect.x, plot.x);
  const right = Math.min(rect.x + rect.width, plotRight);
  let width = Math.max(0, right - left);
  let x = left;
  if (width < MIN_DATAPOINT_TARGET_SIZE) {
    width = Math.min(MIN_DATAPOINT_TARGET_SIZE, plot.width);
    x = Math.min(Math.max(x, plot.x), plotRight - width);
  }
  return { ...rect, x, width };
}

// ---------------------------------------------------------------------------
// Target store (external, so a registry write re-renders only the layer)
// ---------------------------------------------------------------------------

interface TargetStore {
  set: (groupId: string, targets: ChartDatapointTarget[]) => void;
  remove: (groupId: string) => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ChartDatapointTarget[];
}

const EMPTY_TARGETS: ChartDatapointTarget[] = [];

function createTargetStore(): TargetStore {
  const groups = new Map<string, ChartDatapointTarget[]>();
  const listeners = new Set<() => void>();
  let snapshot: ChartDatapointTarget[] = EMPTY_TARGETS;

  const recompute = () => {
    const next: ChartDatapointTarget[] = [];
    for (const targets of groups.values()) {
      next.push(...targets);
    }
    // Row-major: series first, then position within the series. The roving
    // arrow-key model reads straight off this ordering.
    next.sort(
      (a, b) => a.seriesIndex - b.seriesIndex || (a.order ?? a.index) - (b.order ?? b.index),
    );
    snapshot = next;
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    set(groupId, targets) {
      groups.set(groupId, targets);
      recompute();
    },
    remove(groupId) {
      if (groups.delete(groupId)) {
        recompute();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return snapshot;
    },
  };
}

// ---------------------------------------------------------------------------
// The shared default accessible name
// ---------------------------------------------------------------------------

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Grouped, never compacted: a spoken name has room for `12,000` and should not
 * round `1.2K` away. Six fraction digits keep real data exact while hiding
 * float noise (`0.30000000000000004` reads `0.3`).
 */
const VALUE_OPTS: Intl.NumberFormatOptions = { maximumFractionDigits: 6 };

function formatCategory(
  category: ChartDatapoint["category"],
  locale: string,
  dateOptions?: ChartDateOptions,
): string {
  if (category instanceof Date) return formatExactDate(category, locale, dateOptions);
  // A numeric category is usually an identifier-like label (a year, a bucket
  // number), so it is NOT grouped — `2024` must never read `2,024`.
  if (typeof category === "number") {
    return Number.isFinite(category) ? fallbackXLabel(category, locale) : "";
  }
  return String(category ?? "").trim();
}

/**
 * The ONE default accessible name for a datapoint target, used whenever a chart
 * family supplies no `datapointLabel` of its own (and as the floor under one
 * that returns an empty string).
 *
 * The chart SVG is `aria-hidden`, so this name is all AT gets for a target. It
 * is therefore never empty and never a bare id: every present part (series,
 * category, formatted value) goes in, an absent part takes its separator with
 * it (four templates, so a translator places — or drops — each separator for
 * their own language), and a target with no category at all is named by its
 * 1-based position.
 */
export function defaultDatapointLabel(
  point: Omit<ChartDatapoint, "source">,
  t: Translate,
  locale: string,
  dateOptions?: ChartDateOptions,
  /** The value as the chart's tooltip prints it. Default: the plain grouped number. */
  valueText?: string,
): string {
  const category =
    formatCategory(point.category, locale, dateOptions) ||
    t("charts.datapoint.position", { position: point.index + 1 });
  // A family that files each group as both its series and its category (a
  // distribution strip) must not announce the group twice.
  const rawSeries = (point.seriesLabel ?? point.seriesKey ?? "").trim();
  const series = rawSeries === category ? "" : rawSeries;
  const hasValue = typeof point.value === "number" && Number.isFinite(point.value);
  if (!hasValue && valueText === undefined) {
    return series
      ? t("charts.datapoint.labelNoValue", { series, category })
      : t("charts.datapoint.labelNoSeriesNoValue", { category });
  }
  const value = valueText ?? getNumberFormat(locale, VALUE_OPTS).format(point.value as number);
  return series
    ? t("charts.datapoint.label", { series, category, value })
    : t("charts.datapoint.labelNoSeries", { category, value });
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface ChartDatapointContextValue {
  store: TargetStore;
  /** Fires the consumer handler. Stable for the provider's lifetime. */
  activate: (
    target: ChartDatapointTarget,
    event: React.MouseEvent | React.KeyboardEvent,
    source: ChartDatapoint["source"],
    /** Activate the datapoint even where a click would select its series. */
    asDatapoint?: boolean,
  ) => void;
  /** Accessible name for a target. */
  labelFor: (target: ChartDatapointTarget, valueText?: string) => string;
  maxInteractiveDatapoints: number;
  /** Whether a datapoint has an activation of its own; `false` when only parts are selectable. */
  datapointsActive: boolean;
  /** Reports a mark's series (`onPartSelect`); `undefined` when nobody listens. */
  selectSeries: ((seriesKey: string) => void) | undefined;
}

const ChartDatapointContext = createContext<ChartDatapointContextValue | null>(null);

export interface ChartDatapointProviderProps {
  /** Consumer drill-down handler. Optional so `copyValueOnActivate` can stand alone. */
  onDatapointClick?: ChartDatapointClickHandler;
  /** Copy the datapoint's exact value when it is activated and no handler is set. */
  copyValueOnActivate?: boolean;
  datapointLabel?: ChartDatapointLabel;
  maxInteractiveDatapoints?: number;
  /**
   * Provide nothing: descendants see no provider (`useChartDatapointsEnabled()`
   * is `false`, no layer, no copy live region), exactly as if it were absent.
   * For a chart that must keep ONE element tree whether or not a handler is
   * set, so adding a handler later does not remount its body and lose state.
   */
  disabled?: boolean;
  children: ReactNode;
}

/**
 * Wraps a chart whose consumer passed `onDatapointClick` — or asked for
 * `copyValueOnActivate`. Charts render this ONLY in those cases (or render it
 * `disabled` otherwise), so the opt-out path adds no context, no layer and no DOM.
 */
export function ChartDatapointProvider({
  children,
  copyValueOnActivate = false,
  datapointLabel,
  maxInteractiveDatapoints = DEFAULT_MAX_INTERACTIVE_DATAPOINTS,
  onDatapointClick,
  disabled = false,
}: ChartDatapointProviderProps) {
  const { locale, dateOptions } = useChartLocale();
  const t = useChartTranslate();
  const selection = useChartSelection();
  const { copied, copy } = useCopyToClipboard();
  const onPartSelect = useChartPartSelect();
  const selectSeries = useMemo(
    () => onPartSelect && ((key: string) => onPartSelect({ kind: "series", key })),
    [onPartSelect],
  );
  const storeRef = useRef<TargetStore | null>(null);
  storeRef.current ??= createTargetStore();

  // Latest-handler refs keep the context value stable across renders, so a
  // consumer passing an inline arrow function does not churn every shape.
  const handlerRef = useRef(onDatapointClick);
  handlerRef.current = onDatapointClick;
  const labelRef = useRef(datapointLabel);
  labelRef.current = datapointLabel;
  const copyOnActivateRef = useRef(copyValueOnActivate);
  copyOnActivateRef.current = copyValueOnActivate;
  const { interactions } = useChartConfig();
  const selectRef = useRef(interactions.select);
  selectRef.current = interactions.select;
  // RM-145: a KEYBOARD activation also feeds the chart's selection session a
  // click (a pointer click reaches it through the gesture engine already).
  const session = useChartSelectionSession();
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const datapointsActive =
    onDatapointClick !== undefined ||
    copyValueOnActivate ||
    session?.enabled === true ||
    selectSeries === undefined;

  const value = useMemo<ChartDatapointContextValue>(() => {
    const store = storeRef.current as TargetStore;
    return {
      store,
      datapointsActive,
      selectSeries,
      activate: (target, event, source, asDatapoint = false) => {
        // RM-072: `interactions.select === false` keeps the keyboard targets —
        // and, with `interactions.passive`, the tooltip a focused target shows
        // (`ChartDatapointLayer`'s focus bridge, #447) — but commits nothing:
        // no handler call, no copy.
        if (!selectRef.current) {
          return;
        }
        // Selecting the series a mark belongs to replaces the drill-down for a
        // pointer; the keyboard has a separate button for each of the two.
        if (selectSeries && !asDatapoint && source === "pointer" && target.seriesKey) {
          selectSeries(target.seriesKey);
          return;
        }
        const {
          id: _id,
          rect: _rect,
          pointX: _pointX,
          order: _order,
          text,
          seriesIndex: _seriesIndex,
          ...point
        } = target;
        const handler = handlerRef.current;
        const live = sessionRef.current;
        if (source === "keyboard" && live?.enabled && point.category !== undefined) {
          const row = point.datum as Record<string, unknown> | undefined;
          const own = live.field && row ? row[live.field] : undefined;
          const value =
            typeof own === "string" || typeof own === "number" || own instanceof Date
              ? own
              : point.category;
          const keys = event as unknown as {
            shiftKey?: boolean;
            ctrlKey?: boolean;
            metaKey?: boolean;
          };
          live.receive({
            field: live.field ?? "",
            values: [value],
            mode: keys.ctrlKey || keys.metaKey ? "toggle" : keys.shiftKey ? "add" : "replace",
            gesture: { kind: "click", category: value, seriesKey: point.seriesKey },
            datapoints: [{ ...point, source }],
            source: "keyboard",
          });
        }
        // A consumer handler always wins — the copy is the fallback that makes
        // compact labels recoverable, not a second thing that also fires.
        if (handler) {
          handler({ ...point, source }, event);
          return;
        }
        if (copyOnActivateRef.current && typeof point.value === "number") {
          void copy(exactValueString(point.value));
        } else if (copyOnActivateRef.current && text) {
          void copy(text);
        }
      },
      labelFor: (target, valueText) => {
        const {
          id: _id,
          rect: _rect,
          pointX: _pointX,
          order: _order,
          text,
          seriesIndex: _seriesIndex,
          ...point
        } = target;
        const custom = labelRef.current;
        // A consumer (or family) label wins — but never with an EMPTY name: a
        // nameless button is the one outcome the shared default exists to rule
        // out, so a blank override falls through to it.
        const customName = custom ? custom(point).trim() : "";
        const name =
          customName || defaultDatapointLabel(point, t, locale, dateOptions, valueText ?? text);
        // Selection input (RM-073): a resolved `selected`/`excluded` state joins
        // the name, so it is announced, not only painted.
        const state = resolveMarkState(selection, point);
        if (state === "selected") return t("charts.datapoint.selected", { label: name });
        if (state === "excluded") return t("charts.datapoint.excluded", { label: name });
        return name;
      },
      maxInteractiveDatapoints,
    };
  }, [
    copy,
    datapointsActive,
    dateOptions,
    locale,
    maxInteractiveDatapoints,
    selectSeries,
    selection,
    t,
  ]);

  return (
    <ChartDatapointContext value={disabled ? null : value}>
      {children}
      {/*
        Mounted from first paint whenever copying is on, contents-only change:
        an `aria-live` region inserted at the same moment its text appears is
        frequently missed (ARIA22). Absent otherwise, so a chart that only takes
        `onDatapointClick` keeps the DOM it had.
      */}
      {copyValueOnActivate && !disabled ? (
        <span aria-live="polite" className="sr-only" role="status">
          {copied ? t("charts.datapoint.copied") : ""}
        </span>
      ) : null}
    </ChartDatapointContext>
  );
}

/**
 * The internal self-gating wrapper every chart family mounts UNCONDITIONALLY
 * around its body: `disabled` defaults to `!onDatapointClick &&
 * !copyValueOnActivate` (and no `onPartSelect` around it), so with neither prop set it renders exactly like
 * `<ChartDatapointProvider disabled>` — no context value, no layer, no DOM —
 * and adding a handler later never remounts the body (ONE element tree either
 * way). Not part of the package's public API: a consumer composing a custom
 * chart from primitives gets the real `ChartDatapointProvider`, whose own
 * `disabled` default is `false` (it has no handler props of its own to gate
 * on, and disabling by default would silently drop keyboard datapoint targets
 * and selection-session activation the moment someone mounts it with no
 * props).
 */
export function AutoChartDatapointProvider({
  onDatapointClick,
  copyValueOnActivate,
  disabled,
  ...rest
}: ChartDatapointProviderProps) {
  const partSelect = useChartPartSelect();
  return (
    <ChartDatapointProvider
      onDatapointClick={onDatapointClick}
      copyValueOnActivate={copyValueOnActivate}
      disabled={disabled ?? (!onDatapointClick && !copyValueOnActivate && !partSelect)}
      {...rest}
    />
  );
}

/** True when the chart is interactive — i.e. a `ChartDatapointProvider` is mounted. */
export function useChartDatapointsEnabled(): boolean {
  return use(ChartDatapointContext) != null;
}

/**
 * Publishes a shape's (or a container's) keyboard targets.
 *
 * A NO-OP without a provider, so every shape primitive can call it
 * unconditionally. `targets` MUST be memoized by the caller — it is the
 * registration's identity.
 */
export function useRegisterDatapointTargets(
  groupId: string,
  targets: ChartDatapointTarget[],
): void {
  const context = use(ChartDatapointContext);
  const store = context?.store;

  useEffect(() => {
    if (!store) {
      return;
    }
    store.set(groupId, targets);
    return () => store.remove(groupId);
  }, [groupId, store, targets]);
}

/**
 * The pointer-side activator for shapes that are already discrete DOM elements
 * (a bar `<rect>`, a pie slice `<path>`). Returns `undefined` when the chart is
 * not interactive, so a shape can spread `onClick={activate && (…)}` cheaply.
 * A container that owns its own focusable items (TreeChart's tree) passes the
 * keyboard event through the same activator.
 */
export function useActivateDatapoint():
  | ((
      target: ChartDatapointTarget,
      event: React.MouseEvent | React.KeyboardEvent,
      source?: ChartDatapoint["source"],
      asDatapoint?: boolean,
    ) => void)
  | undefined {
  const context = use(ChartDatapointContext);
  const activate = context?.activate;
  return useMemo(() => {
    if (!activate) {
      return undefined;
    }
    return (target, event, source = "pointer", asDatapoint = false) =>
      activate(target, event, source, asDatapoint);
  }, [activate]);
}

// ---------------------------------------------------------------------------
// Focus → hover bridge (#447)
// ---------------------------------------------------------------------------

/*
 * Every family already owns its hover feedback (tooltip, crosshair, slice
 * highlight) behind its own pointer handlers — `use-chart-interaction`'s
 * mousemove for time series, `onMouseEnter` on a pie slice's hitbox, and so on.
 * Rather than re-derive each family's tooltip from a target, a focused target
 * replays the pointer events a mouse resting on its point would fire (the box's
 * centre, or the target's `pointX` where the two differ), on the
 * topmost chart SVG shape under that point. Keyboard focus therefore shows
 * EXACTLY what hover shows, for every family that mounts the layer, with no
 * per-family code.
 *
 * Two things make this deterministic rather than a race (#447 follow-up):
 * - Sampling waits two animation frames after focus, so a focus-driven scroll
 *   or a just-committed layout has settled before hit-testing.
 * - The replay runs again whenever the chart's interaction readiness changes
 *   (`isLoaded` / `chartPhase` on the chart context) or its targets re-register.
 *   A chart ignores pointer input during its enter phase, so a target focused
 *   that early gets its tooltip the moment the chart starts accepting hover.
 *
 * Hit-testing uses `elementsFromPoint` and takes the first SVG element outside
 * the layer: several families mount the layer inside a full-size positioned
 * HTML wrapper (Pie stacks it in the SVG's grid cell), which `elementFromPoint`
 * would return instead of the slice beneath it.
 */

type HoverPoint = { shape: Element; clientX: number; clientY: number };

function dispatchPointer(
  target: Element,
  type: "over" | "move" | "out" | "leave",
  point: { clientX: number; clientY: number },
  relatedTarget: Element | null,
): void {
  const bubbles = type !== "leave";
  const init = { bubbles, cancelable: true, composed: true, relatedTarget, ...point };
  const pointerCtor = typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
  // Marked as keyboard replays so a tooltip box keeps clear of the focused
  // target rather than of a pretend mouse at its centre.
  target.dispatchEvent(
    markKeyboardReplay(new pointerCtor(`pointer${type}`, { ...init, pointerType: "mouse" })),
  );
  target.dispatchEvent(markKeyboardReplay(new MouseEvent(`mouse${type}`, init)));
}

function shapeUnder(
  button: HTMLElement,
  layer: HTMLElement | null,
  target: ChartDatapointTarget | undefined,
): HoverPoint | null {
  if (!button.isConnected || typeof document.elementsFromPoint !== "function") {
    return null;
  }
  const rect = button.getBoundingClientRect();
  let share = 0.5;
  if (target?.pointX !== undefined && target.rect.width > 0) {
    // A point ON the plot's edge has no shape under it: stay a pixel inside.
    const inset = Math.min(1 / target.rect.width, 0.5);
    const at = (target.pointX - target.rect.x) / target.rect.width;
    share = Math.min(Math.max(at, inset), 1 - inset);
  }
  const clientX = rect.left + rect.width * share;
  const clientY = rect.top + rect.height / 2;
  for (const element of document.elementsFromPoint(clientX, clientY)) {
    if (layer?.contains(element)) {
      continue;
    }
    if (element instanceof SVGElement) {
      return { shape: element, clientX, clientY };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// The layer
// ---------------------------------------------------------------------------

/** Groups targets into arrow-key rows (one row per series), preserving order. */
function toRows(targets: ChartDatapointTarget[]): ChartDatapointTarget[][] {
  const rows: ChartDatapointTarget[][] = [];
  let currentSeries: number | null = null;
  for (const target of targets) {
    if (target.seriesIndex !== currentSeries) {
      currentSeries = target.seriesIndex;
      rows.push([]);
    }
    (rows.at(-1) as ChartDatapointTarget[]).push(target);
  }
  return rows;
}

export interface ChartDatapointLayerProps extends HTMLAttributes<HTMLDivElement> {
  /** Accessible name for the target group. Defaults to a localized generic name. */
  label?: string;
  /**
   * The value in a target's default name, already formatted ("$1,234.56").
   * `undefined` prints the plain grouped number. A `datapointLabel` still wins.
   */
  valueText?: (target: ChartDatapointTarget) => string | undefined;
}

/**
 * The keyboard-operable target layer. Render it as a POSITIONED SIBLING of the
 * chart `<svg>` (never inside it) whenever `onDatapointClick` is set; it
 * renders nothing without a `ChartDatapointProvider`.
 */
export const ChartDatapointLayer = forwardRef<HTMLDivElement, ChartDatapointLayerProps>(
  function ChartDatapointLayer({ className, label, valueText, ...props }, ref) {
    const context = use(ChartDatapointContext);
    const t = useChartTranslate();
    const [activeId, setActiveId] = useState<string | null>(null);
    const [activeSeries, setActiveSeries] = useState<string | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const pendingFocusRef = useRef<string | null>(null);
    const warnedRef = useRef(false);
    // Focus → hover bridge state: the focused target, the shape it last
    // "hovered" (with the point used) and the pending two-frame sample.
    const focusedRef = useRef<HTMLButtonElement | null>(null);
    const hoveredRef = useRef<HoverPoint | null>(null);
    const frameRef = useRef<number | null>(null);

    const { interactions } = useChartConfig();
    const passiveRef = useRef(interactions.passive);
    passiveRef.current = interactions.passive;
    // Families that gate hover on their enter phase publish it here; a family
    // without the shared chart context (Pie, Treemap, …) never gates hover.
    const stable = useContext(ChartStableContext);
    const readiness = stable ? `${String(stable.isLoaded)}:${stable.chartPhase}` : "static";
    const store = context?.store;
    const subscribe = useCallback(
      (listener: () => void) => store?.subscribe(listener) ?? (() => {}),
      [store],
    );
    const getSnapshot = useCallback(() => store?.getSnapshot() ?? EMPTY_TARGETS, [store]);
    const targets = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

    const rows = useMemo(() => toRows(targets), [targets]);

    const cancelFrame = useCallback(() => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    }, []);

    const leaveHovered = useCallback((relatedTarget: Element | null) => {
      const previous = hoveredRef.current;
      hoveredRef.current = null;
      if (previous) {
        dispatchPointer(previous.shape, "out", previous, relatedTarget);
        dispatchPointer(previous.shape, "leave", previous, relatedTarget);
      }
    }, []);

    const syncHover = useCallback(() => {
      const button = focusedRef.current;
      if (!button || !passiveRef.current) {
        return;
      }
      const id = button.dataset.targetId;
      const target = getSnapshot().find((candidate) => candidate.id === id);
      const next = shapeUnder(button, rootRef.current, target);
      const previous = hoveredRef.current;
      if (previous && previous.shape !== next?.shape) {
        leaveHovered(next?.shape ?? null);
      }
      if (!next) {
        return;
      }
      if (previous?.shape !== next.shape) {
        dispatchPointer(next.shape, "over", next, previous?.shape ?? null);
      }
      hoveredRef.current = next;
      dispatchPointer(next.shape, "move", next, null);
    }, [getSnapshot, leaveHovered]);

    const scheduleHover = useCallback(() => {
      cancelFrame();
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = null;
          syncHover();
        });
      });
    }, [cancelFrame, syncHover]);

    // Replay when the chart becomes interactive or its targets move.
    useEffect(() => {
      if (focusedRef.current) {
        scheduleHover();
      }
    }, [readiness, targets, scheduleHover]);

    useEffect(() => cancelFrame, [cancelFrame]);

    // Roving tabindex: the active target is whichever the user last landed on,
    // falling back to the first one whenever that target disappears (a data
    // change, a brush) — so the chart always has exactly one tab stop.
    const activeTarget = targets.find((target) => target.id === activeId) ?? targets[0];

    useEffect(() => {
      const id = pendingFocusRef.current;
      if (!id) {
        return;
      }
      pendingFocusRef.current = null;
      rootRef.current
        ?.querySelector<HTMLButtonElement>(`[data-target-id="${CSS.escape(id)}"]`)
        ?.focus();
    });

    const max = context?.maxInteractiveDatapoints ?? DEFAULT_MAX_INTERACTIVE_DATAPOINTS;
    useEffect(() => {
      if (targets.length > max && !warnedRef.current && process.env.NODE_ENV !== "production") {
        warnedRef.current = true;
        console.warn(
          `[ChartDatapointLayer] ${targets.length} interactive datapoints exceed maxInteractiveDatapoints ` +
            `(${max}). Every point stays keyboard-reachable (a keyboard user must reach what a mouse user ` +
            "can click), but consider ChartFrame's flip-to-table for a series this dense.",
        );
      }
    }, [max, targets.length]);

    // RM-072: `interactions.active === false` removes the target buttons.
    if (!(context && targets.length > 0 && interactions.active)) {
      return null;
    }

    // One button per series, on its last datapoint (where a line's label sits).
    const lastOfSeries = new Map<string, ChartDatapointTarget>();
    if (context.selectSeries) {
      for (const target of targets) {
        if (target.seriesKey) lastOfSeries.set(target.seriesKey, target);
      }
    }
    const seriesTargets = [...lastOfSeries.values()];
    // One tab stop for all series, like the datapoints beside them.
    const seriesStop =
      activeSeries !== null && lastOfSeries.has(activeSeries)
        ? activeSeries
        : seriesTargets[0]?.seriesKey;
    const handleSeriesKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const last = seriesTargets.length - 1;
      const next = {
        ArrowRight: Math.min(index + 1, last),
        ArrowDown: Math.min(index + 1, last),
        ArrowLeft: Math.max(index - 1, 0),
        ArrowUp: Math.max(index - 1, 0),
        Home: 0,
        End: last,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      rootRef.current
        ?.querySelectorAll<HTMLButtonElement>('[data-slot="chart-series-part"]')
        [next]?.focus();
    };

    const handleFocus = (event: React.FocusEvent<HTMLButtonElement>) => {
      // `interactions.passive === false` turns hover feedback off; focus follows.
      if (!interactions.passive) {
        return;
      }
      focusedRef.current = event.currentTarget;
      scheduleHover();
    };

    const handleBlur = (event: React.FocusEvent<HTMLButtonElement>) => {
      // Roving to a sibling target: its focus handler moves the hover itself.
      const to = event.relatedTarget;
      if (to instanceof Element && rootRef.current?.contains(to)) {
        return;
      }
      focusedRef.current = null;
      cancelFrame();
      leaveHovered(null);
    };

    const moveTo = (target: ChartDatapointTarget | undefined) => {
      if (!target) {
        return;
      }
      setActiveId(target.id);
      pendingFocusRef.current = target.id;
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const id = event.currentTarget.dataset.targetId;
      const rowIndex = rows.findIndex((row) => row.some((target) => target.id === id));
      const row = rows[rowIndex];
      if (!row) {
        return;
      }
      const columnIndex = row.findIndex((target) => target.id === id);

      switch (event.key) {
        case "ArrowRight":
          event.preventDefault();
          moveTo(row[Math.min(columnIndex + 1, row.length - 1)]);
          break;
        case "ArrowLeft":
          event.preventDefault();
          moveTo(row[Math.max(columnIndex - 1, 0)]);
          break;
        case "ArrowDown": {
          event.preventDefault();
          const next = rows[Math.min(rowIndex + 1, rows.length - 1)];
          moveTo(next?.[Math.min(columnIndex, next.length - 1)]);
          break;
        }
        case "ArrowUp": {
          event.preventDefault();
          const previous = rows[Math.max(rowIndex - 1, 0)];
          moveTo(previous?.[Math.min(columnIndex, previous.length - 1)]);
          break;
        }
        case "Home":
          event.preventDefault();
          moveTo(row[0]);
          break;
        case "End":
          event.preventDefault();
          moveTo(row.at(-1));
          break;
        default:
          break;
      }
    };

    return (
      <div
        aria-label={label ?? t("charts.datapointLayer.label")}
        className={cn("pointer-events-none absolute inset-0", className)}
        data-chart-export="exclude"
        data-slot="chart-datapoint-layer"
        ref={mergeRefs(rootRef, ref)}
        role="group"
        {...props}
      >
        {(context.datapointsActive ? targets : EMPTY_TARGETS).map((target) => (
          <button
            aria-label={context.labelFor(target, valueText?.(target))}
            className="absolute rounded-sm focus-ring"
            data-slot="chart-datapoint-layer-target"
            data-target-id={target.id}
            key={target.id}
            onClick={(event) => {
              setActiveId(target.id);
              context.activate(target, event, event.detail === 0 ? "keyboard" : "pointer");
            }}
            onBlur={handleBlur}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            style={{
              left: target.rect.x,
              top: target.rect.y,
              width: target.rect.width,
              height: target.rect.height,
            }}
            tabIndex={activeTarget?.id === target.id ? 0 : -1}
            type="button"
          />
        ))}
        {seriesTargets.map((target, index) => (
          <button
            aria-label={t("charts.edit.series", {
              series: target.seriesLabel ?? (target.seriesKey as string),
            })}
            className="absolute rounded-sm focus-ring"
            data-part={`series:${target.seriesKey}`}
            data-slot="chart-series-part"
            key={`series:${target.seriesKey}`}
            onClick={(event) => {
              event.stopPropagation();
              context.selectSeries?.(target.seriesKey as string);
            }}
            onFocus={() => setActiveSeries(target.seriesKey as string)}
            onKeyDown={(event) => handleSeriesKeyDown(event, index)}
            style={{
              left: target.rect.x,
              top: target.rect.y,
              width: target.rect.width,
              height: target.rect.height,
            }}
            tabIndex={target.seriesKey === seriesStop ? 0 : -1}
            type="button"
          />
        ))}
      </div>
    );
  },
);
