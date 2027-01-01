"use client";

/**
 * chart-editing-context.tsx: the two opt-in editing callbacks of a chart
 * (`onAnnotationChange`, `onPartSelect`) and the position an annotation shows
 * while it is being moved.
 *
 * A context, because the parts live in different subtrees (axes, legend,
 * annotation layer, marks). The provider renders no DOM, and with neither
 * callback set every part renders exactly what it rendered without it. A still
 * chart (`StaticChartPreviewProvider`) is a picture: its parts see no callbacks.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useChartFacetScope, useChartInteractionPolicy } from "../chart-config-context";
import { useStaticChartPreview } from "../static-chart-preview-context";
import type { AnnotationPosition, ChartAnnotation } from "./annotation-types";

/**
 * A selectable part of a chart, as `onPartSelect` reports it. Serialisable. `panel` is the key
 * of the `ChartMultiples` panel it was selected in; unset outside small multiples, and for the
 * title and the legend that all panels share.
 */
export type ChartPart = { panel?: string } &
  /** An axis as DRAWN: on a horizontal bar chart `x` is the value axis. `y2` is a second value axis. */
  (| { kind: "axis"; key: "x" | "y" | "y2" }
    /** A series' marks. `key` is its `dataKey`. */
    | { kind: "series"; key: string }
    /** A legend entry. `key` is the entry's own key, usually the series' `dataKey`. */
    | { kind: "legend-item"; key: string }
    /** An annotation. `key` is its `id`; an annotation without one is never reported. */
    | { kind: "annotation"; key: string }
    /** The chart title (`ChartFrame`, `AutoChart`). */
    | { kind: "title" }
  );

/** Called once when an annotation is dropped somewhere new. */
export type AnnotationChangeHandler = (id: string, position: AnnotationPosition) => void;

/** Called when a chart part is selected by pointer or keyboard. */
export type ChartPartSelectHandler = (part: ChartPart) => void;

/** The opt-in editing callbacks a chart container takes. */
export interface ChartEditingProps {
  /**
   * Lets the reader move every annotation that has an `id`, by drag or with the
   * arrow keys. Called once per move, on drop (pointer) or on Enter or blur
   * (keyboard), with the new position in data units and in the annotation's
   * declared shape: `{ ...annotation, ...position }` is the moved annotation.
   * The chart is controlled: write the position back into `annotations`, or the
   * annotation returns to where it was. A range moves as a whole. In small
   * multiples the copies of one note move together in `AutoChart`. In
   * `ChartMultiples`, where each chart has its own callback, only the dragged
   * copy moves until the position is written back.
   */
  onAnnotationChange?: AnnotationChangeHandler;
  /**
   * Reports which part of the chart was selected: an axis, a series, a legend
   * entry or an annotation with an `id`. A click that selects a series does not
   * also call `onDatapointClick`. Each part also gets a keyboard button.
   * Shading (`AreaBand`) and a waterfall's `callouts` are not parts: neither
   * can be selected or moved.
   */
  onPartSelect?: ChartPartSelectHandler;
}

interface AnnotationPreview {
  id: string;
  position: AnnotationPosition;
}

interface PreviewContextValue {
  preview: AnnotationPreview | null;
  setPreview: (preview: AnnotationPreview | null) => void;
}

const NO_CALLBACKS: ChartEditingProps = {};
const ChartEditingContext = createContext<ChartEditingProps>(NO_CALLBACKS);
const AnnotationPreviewContext = createContext<PreviewContextValue | null>(null);

/**
 * Publishes the callbacks to a chart's parts. A callback left unset falls
 * through to an outer provider (a chart rendered by `AutoChart`).
 */
export function ChartEditingProvider({
  onAnnotationChange,
  onPartSelect,
  children,
}: ChartEditingProps & { children?: ReactNode }) {
  const outer = useContext(ChartEditingContext);
  const latest = useRef({ onAnnotationChange, onPartSelect });
  latest.current = { onAnnotationChange, onPartSelect };
  const hasChange = onAnnotationChange !== undefined;
  const hasSelect = onPartSelect !== undefined;
  const callbacks = useMemo<ChartEditingProps>(
    () =>
      hasChange || hasSelect
        ? {
            onAnnotationChange: hasChange
              ? (id, position) => latest.current.onAnnotationChange?.(id, position)
              : outer.onAnnotationChange,
            onPartSelect: hasSelect
              ? (part) => latest.current.onPartSelect?.(part)
              : outer.onPartSelect,
          }
        : outer,
    [hasChange, hasSelect, outer],
  );
  const [preview, setPreview] = useState<AnnotationPreview | null>(null);
  const ownPreview = useMemo(() => ({ preview, setPreview }), [preview]);
  const outerPreview = useContext(AnnotationPreviewContext);
  return (
    <ChartEditingContext.Provider value={callbacks}>
      <AnnotationPreviewContext.Provider
        value={hasChange ? ownPreview : (outerPreview ?? ownPreview)}
      >
        {children}
      </AnnotationPreviewContext.Provider>
    </ChartEditingContext.Provider>
  );
}

/** The part reporter, or `undefined` when nobody listens, the host turned selection off or the chart is still. */
export function useChartPartSelect(): ChartPartSelectHandler | undefined {
  const { onPartSelect } = useContext(ChartEditingContext);
  const { select } = useChartInteractionPolicy();
  const still = useStaticChartPreview();
  const panel = useChartFacetScope()?.panelKey;
  const report = select && !still ? onPartSelect : undefined;
  return useMemo(
    () => (report && panel !== undefined ? (part) => report({ ...part, panel }) : report),
    [report, panel],
  );
}

/** The move reporter, or `undefined` when nobody listens, the host turned manipulation off or the chart is still. */
export function useAnnotationChange(): AnnotationChangeHandler | undefined {
  const { onAnnotationChange } = useContext(ChartEditingContext);
  const { active } = useChartInteractionPolicy();
  const still = useStaticChartPreview();
  return active && !still ? onAnnotationChange : undefined;
}

const noop = () => undefined;

/** Shows an annotation at a position nobody has committed yet. */
export function useAnnotationPreview(annotations: readonly ChartAnnotation[]): {
  annotations: readonly ChartAnnotation[];
  setPreview: (preview: AnnotationPreview | null) => void;
} {
  const context = useContext(AnnotationPreviewContext);
  const preview = context?.preview ?? null;
  const shown = useMemo(
    () =>
      preview
        ? annotations.map((annotation) =>
            annotation.id === preview.id
              ? ({ ...annotation, ...preview.position } as ChartAnnotation)
              : annotation,
          )
        : annotations,
    [annotations, preview],
  );
  const setPreview = useCallback<PreviewContextValue["setPreview"]>(
    (next) => (context?.setPreview ?? noop)(next),
    [context?.setPreview],
  );
  return { annotations: shown, setPreview };
}
