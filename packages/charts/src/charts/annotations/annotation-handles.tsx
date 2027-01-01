"use client";

/**
 * annotation-handles.tsx: the focus and grab targets of the annotation layer.
 *
 * The chart `<svg>` is `aria-hidden`, so each annotation with an `id` gets a
 * real `<button>` in a positioned sibling of it (the `ChartDatapointLayer`
 * pattern). A drag and an arrow key both go through `moveAnnotation`, preview
 * in place, and report ONCE: on drop, or on Enter, Space or blur. Escape
 * cancels either. A second finger cancels a drag so the chart keeps its pinch.
 */

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn, useLocale } from "@elabs-ai/components-ui";
import { getDateFormat, getNumberFormat } from "../chart-formatters";
import { useChartTranslate } from "../chart-messages";
import { CHART_DRAG_TOUCH_ACTION, CHART_ZOOM_TOUCH_ACTION } from "../gestures/touch-action";
import type { LabelRect } from "../labels/label-layout";
import { ISOLATE_EVENTS, leavePlot } from "../plot-overlay-events";
import {
  type AnnotationPosition,
  annotationText,
  type AnnotationValue,
  type ChartAnnotation,
} from "./annotation-types";
import {
  useAnnotationChange,
  useAnnotationPreview,
  useChartPartSelect,
} from "./chart-editing-context";
import {
  annotationKeyStep,
  annotationMovement,
  annotationPosition,
  type AnnotationScales,
  annotationValueToDate,
  moveAnnotation,
  sameAnnotationPosition,
} from "./resolve-annotation-position";
import { hasTimeOfDay } from "../chart-x-value-utils";

/** The smallest grab target, in px (WCAG 2.5.8). */
export const ANNOTATION_HANDLE_SIZE = 24;
/** Pointer travel under which a press is a click, in px. */
const DRAG_THRESHOLD = 3;
/** Arrow-key multiplier while Shift is held, as on the navigator's thumbs. */
const SHIFT_STEPS = 10;

/** Where a handle sits, in plot px, and which end stays put when it is shortened for touch. */
export interface AnnotationHandleRect extends LabelRect {
  /** A strip across the plot: on a touch screen only its labelled end is grabbable. */
  strip?: "start" | "end";
}

export interface AnnotationHandlesProps {
  /** The annotations as declared, without any uncommitted move. */
  annotations: readonly ChartAnnotation[];
  scales: AnnotationScales;
  /** The handle box of `annotations[index]` as painted now; `undefined` when it is not painted. */
  rects: ReadonlyMap<number, AnnotationHandleRect>;
  /** The chart container the handles are mounted in, and the plot's offset inside it. */
  host: AnnotationHandleHost;
}

export interface AnnotationHandleHost {
  containerRef: MutableRefObject<HTMLElement | null>;
  margin: { left: number; top: number };
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  /** Screen px per layout px, for a chart inside a scaled canvas. */
  scale: number;
  moved: boolean;
  position: AnnotationPosition;
  release: () => void;
}

/** Lines sit over ranges and notes over lines, as they paint. */
const LAYER_OF = { range: 1, line: 2, row: 3, text: 3 } as const;

/** Whether the middle of `rect`, where its line is drawn, lies outside the plot. */
function isOffPlot(rect: LabelRect, { innerWidth, innerHeight }: AnnotationScales): boolean {
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  return x < -0.5 || x > innerWidth + 0.5 || y < -0.5 || y > innerHeight + 0.5;
}

export function AnnotationHandles(props: AnnotationHandlesProps) {
  const onChange = useAnnotationChange();
  const onPartSelect = useChartPartSelect();
  // The container ref is filled by the commit that first paints the plot.
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const { containerRef } = props.host;
  const enabled = onChange !== undefined || onPartSelect !== undefined;
  useEffect(() => {
    if (enabled) setContainer(containerRef.current);
  }, [enabled, containerRef]);
  if (!enabled || !container) return null;
  return createPortal(<AnnotationHandleLayer {...props} />, container);
}

function AnnotationHandleLayer({ annotations, scales, rects, host }: AnnotationHandlesProps) {
  const t = useChartTranslate();
  const { locale } = useLocale();
  const onChange = useAnnotationChange();
  const onPartSelect = useChartPartSelect();
  const { setPreview } = useAnnotationPreview(annotations);
  const [status, setStatus] = useState("");
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const hintId = useId();
  const dragRef = useRef<Drag | null>(null);
  /** The uncommitted keyboard move. */
  const pendingRef = useRef<{ id: string; position: AnnotationPosition } | null>(null);
  const suppressClickRef = useRef(false);

  // An unmount mid-drag must not leave the document listener or the preview behind.
  const setPreviewRef = useRef(setPreview);
  setPreviewRef.current = setPreview;
  useEffect(
    () => () => {
      dragRef.current?.release();
      if (dragRef.current || pendingRef.current) setPreviewRef.current(null);
    },
    [],
  );

  const nameOf = (annotation: ChartAnnotation) =>
    annotationText(annotation) || (annotation.id ?? "");

  const formatValue = (value: AnnotationValue, axis: "x" | "y"): string => {
    if (value instanceof Date || scales[axis].temporal) {
      const date = annotationValueToDate(value);
      if (date) {
        const timed = hasTimeOfDay(date);
        return getDateFormat(locale, {
          dateStyle: "medium",
          ...(timed ? { timeStyle: "short" } : {}),
        }).format(date);
      }
    }
    return typeof value === "number"
      ? getNumberFormat(locale, { maximumSignificantDigits: 12 }).format(value)
      : String(value);
  };
  const describe = (position: AnnotationPosition): string => {
    if ("category" in position) return position.category;
    if ("x1" in position)
      return `${formatValue(position.x1, "x")} – ${formatValue(position.x2, "x")}`;
    if ("y1" in position)
      return `${formatValue(position.y1, "y")} – ${formatValue(position.y2, "y")}`;
    return [
      position.x === undefined ? null : formatValue(position.x, "x"),
      position.y === undefined ? null : formatValue(position.y, "y"),
    ]
      .filter((part) => part !== null)
      .join(", ");
  };

  const cancel = (annotation: ChartAnnotation) => {
    dragRef.current?.release();
    dragRef.current = null;
    pendingRef.current = null;
    setGrabbed(null);
    setPreview(null);
    setStatus(t("charts.edit.cancelled", { label: nameOf(annotation) }));
  };

  // Escape ends the move before anything else hears it: a dialog around the chart
  // listens on the document and would close on the same key press.
  const cancelGrabbedRef = useRef<() => void>(() => undefined);
  cancelGrabbedRef.current = () => {
    const annotation = annotations.find((a) => a.id === grabbed);
    suppressClickRef.current = dragRef.current !== null;
    if (annotation) cancel(annotation);
  };
  useEffect(() => {
    if (grabbed === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelGrabbedRef.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [grabbed]);

  /** The one place a move is reported. */
  const commit = (annotation: ChartAnnotation, position: AnnotationPosition) => {
    setGrabbed(null);
    setPreview(null);
    if (sameAnnotationPosition(position, annotationPosition(annotation))) return;
    onChange?.(annotation.id as string, position);
    setStatus(t("charts.edit.moved", { label: nameOf(annotation), position: describe(position) }));
  };

  const commitPending = (annotation: ChartAnnotation): boolean => {
    const pending = pendingRef.current;
    if (!pending || pending.id !== annotation.id) return false;
    pendingRef.current = null;
    commit(annotation, pending.position);
    return true;
  };

  const handlePointerDown = (
    annotation: ChartAnnotation,
    movable: boolean,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    suppressClickRef.current = false;
    // A second finger belongs to the chart's pinch, wherever the first one landed.
    const joinsGesture = event.pointerType === "touch" && !event.isPrimary;
    if (!movable || event.button !== 0 || dragRef.current || joinsGesture) return;
    commitPending(annotation);
    const button = event.currentTarget;
    const { pointerId } = event;
    // Safari does not focus a pressed button, and Escape must reach this one.
    button.focus({ preventScroll: true });
    button.setPointerCapture?.(pointerId);
    const onOtherPointer = (other: PointerEvent) => {
      if (other.pointerId !== pointerId) {
        suppressClickRef.current = true;
        cancel(annotation);
      }
    };
    const { ownerDocument } = button;
    ownerDocument.addEventListener("pointerdown", onOtherPointer, true);
    const box = button.getBoundingClientRect();
    dragRef.current = {
      pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scale: button.offsetWidth > 0 && box.width > 0 ? box.width / button.offsetWidth : 1,
      moved: false,
      position: annotationPosition(annotation),
      release: () => {
        ownerDocument.removeEventListener("pointerdown", onOtherPointer, true);
        if (button.hasPointerCapture?.(pointerId)) button.releasePointerCapture(pointerId);
      },
    };
  };

  const handlePointerMove = (
    annotation: ChartAnnotation,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = (event.clientX - drag.startX) / drag.scale;
    const dy = (event.clientY - drag.startY) / drag.scale;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    setGrabbed(annotation.id as string);
    const position = moveAnnotation(annotation, scales, dx, dy);
    if (!position) return;
    drag.position = position;
    setPreview({ id: annotation.id as string, position });
  };

  const handlePointerUp = (
    annotation: ChartAnnotation,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.release();
    dragRef.current = null;
    if (!drag.moved) return;
    // The click that ends a drag is not a selection.
    suppressClickRef.current = true;
    commit(annotation, drag.position);
  };

  const handleKeyDown = (
    annotation: ChartAnnotation,
    movement: { x: boolean; y: boolean } | null,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      if (!dragRef.current && !pendingRef.current) return;
      event.preventDefault();
      suppressClickRef.current = dragRef.current !== null;
      cancel(annotation);
      return;
    }
    suppressClickRef.current = false;
    if (event.key === "Enter" || event.key === " ") {
      // Placing a moved annotation is not also selecting it.
      if (pendingRef.current?.id === annotation.id) {
        event.preventDefault();
        suppressClickRef.current = event.key === " ";
        commitPending(annotation);
      }
      return;
    }
    const direction = (
      {
        ArrowLeft: ["x", -1],
        ArrowRight: ["x", 1],
        ArrowUp: ["y", -1],
        ArrowDown: ["y", 1],
      } as const
    )[event.key];
    if (!direction || dragRef.current) return;
    const [axis, sign] = direction;
    if (!movement?.[axis]) return;
    event.preventDefault();
    const pending = pendingRef.current;
    const current = {
      ...annotation,
      ...(pending?.id === annotation.id ? pending?.position : {}),
    } as ChartAnnotation;
    const delta =
      sign * annotationKeyStep(current, scales, axis, sign) * (event.shiftKey ? SHIFT_STEPS : 1);
    const position = moveAnnotation(
      current,
      scales,
      axis === "x" ? delta : 0,
      axis === "y" ? delta : 0,
    );
    if (!position) return;
    pendingRef.current = { id: annotation.id as string, position };
    setGrabbed(annotation.id as string);
    setPreview({ id: annotation.id as string, position });
    setStatus(describe(position));
  };

  const handles = annotations.flatMap((annotation, index) => {
    const rect = rects.get(index);
    if (!annotation.id || !rect) return [];
    // A line the visible window leaves out (#678) has nothing to grab: its handle would lie
    // over whatever stands beside the plot. One being moved keeps its handle until it is placed.
    if (annotation.kind === "line" && grabbed !== annotation.id && isOffPlot(rect, scales)) {
      return [];
    }
    const movement = onChange ? annotationMovement(annotation, scales) : null;
    if (!movement && !onPartSelect) return [];
    return [{ annotation, id: annotation.id, movement, rect }];
  });
  if (handles.length === 0) return null;

  return (
    <div
      aria-label={t("charts.edit.annotations")}
      className="pointer-events-none absolute isolate"
      data-chart-export="exclude"
      data-slot="chart-annotation-handles"
      role="group"
      style={{
        left: host.margin.left,
        top: host.margin.top,
        width: scales.innerWidth,
        height: scales.innerHeight,
      }}
      {...ISOLATE_EVENTS}
    >
      {handles.map(({ annotation, id, movement, rect }) => {
        const width = Math.max(rect.width, ANNOTATION_HANDLE_SIZE);
        const height = Math.max(rect.height, ANNOTATION_HANDLE_SIZE);
        const x = rect.x - (width - rect.width) / 2;
        return (
          <button
            aria-describedby={movement ? hintId : undefined}
            aria-label={t(movement ? "charts.edit.moveAnnotation" : "charts.edit.annotation", {
              label: nameOf(annotation),
            })}
            className={cn(
              "pointer-events-auto absolute rounded-sm hover:bg-foreground/5 focus-ring",
              movement && (grabbed === id ? "cursor-grabbing" : "cursor-grab"),
              // A strip across the plot would take page scroll and the tooltip
              // from a finger: touch keeps only its labelled end.
              rect.strip && movement?.y && "pointer-coarse:max-w-24",
            )}
            data-annotation-id={id}
            data-slot="chart-annotation-handle"
            data-state={grabbed === id ? "moving" : undefined}
            key={id}
            onBlur={() => commitPending(annotation)}
            onClick={(event) => {
              event.stopPropagation();
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              onPartSelect?.({ kind: "annotation", key: id });
            }}
            onKeyDown={(event) => handleKeyDown(annotation, movement, event)}
            onMouseEnter={() => leavePlot(host.containerRef.current)}
            onPointerCancel={() => {
              if (dragRef.current) cancel(annotation);
            }}
            onPointerDown={(event) => handlePointerDown(annotation, movement !== null, event)}
            onPointerMove={(event) => handlePointerMove(annotation, event)}
            onPointerUp={(event) => handlePointerUp(annotation, event)}
            style={{
              ...(rect.strip === "end" ? { right: scales.innerWidth - x - width } : { left: x }),
              top: rect.y - (height - rect.height) / 2,
              width,
              height,
              zIndex: LAYER_OF[annotation.kind],
              touchAction: movement
                ? movement.y
                  ? CHART_DRAG_TOUCH_ACTION
                  : CHART_ZOOM_TOUCH_ACTION
                : undefined,
            }}
            type="button"
          />
        );
      })}
      {onChange ? (
        <>
          <span className="sr-only" id={hintId}>
            {t("charts.edit.moveHint")}
          </span>
          <span aria-live="polite" className="sr-only" role="status">
            {status}
          </span>
        </>
      ) : null}
    </div>
  );
}
