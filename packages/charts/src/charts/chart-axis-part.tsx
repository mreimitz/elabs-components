"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useChartPartSelect } from "./annotations/chart-editing-context";
import { useChartStable } from "./chart-context";
import { useChartTranslate } from "./chart-messages";
import { ISOLATE_EVENTS, leavePlot } from "./plot-overlay-events";

/** The smallest target size, in px (WCAG 2.5.8). */
const MIN_AXIS_TARGET = 24;

const AXIS_LABEL_KEY = {
  x: "charts.edit.axisX",
  y: "charts.edit.axisY",
  y2: "charts.edit.axisY2",
} as const;

export interface ChartAxisPartProps {
  /** The axis as drawn (see `ChartPart`). */
  axis: keyof typeof AXIS_LABEL_KEY;
  side: "top" | "bottom" | "left" | "right";
}

/**
 * The select target of one axis: a `<button>` over its label margin, beside
 * the `aria-hidden` svg. Renders nothing unless the chart has `onPartSelect`.
 */
export function ChartAxisPart({ axis, side }: ChartAxisPartProps) {
  const onPartSelect = useChartPartSelect();
  const t = useChartTranslate();
  const { containerRef, margin, innerWidth, innerHeight } = useChartStable();
  const horizontal = side === "top" || side === "bottom";
  const enabled = onPartSelect !== undefined;
  const [container, setContainer] = useState<HTMLElement | null>(null);
  // A selection gesture that starts in the axis gutter keeps the pointer there;
  // the axis is then selected from the keyboard.
  const [gutterOwnsPointer, setGutterOwnsPointer] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const element = containerRef.current;
    setContainer(element);
    setGutterOwnsPointer(
      element?.querySelector(`[data-gesture-region="gutter-${horizontal ? "x" : "y"}"]`) != null,
    );
  }, [enabled, containerRef, horizontal, innerWidth]);
  if (!onPartSelect || !container || innerWidth <= 0) return null;
  const thickness = Math.max(margin[side], MIN_AXIS_TARGET);
  return createPortal(
    <button
      {...ISOLATE_EVENTS}
      aria-label={t(AXIS_LABEL_KEY[axis])}
      className="absolute rounded-sm hover:bg-foreground/5 focus-ring"
      data-chart-export="exclude"
      data-part={`axis:${axis}`}
      data-slot="chart-axis-part"
      onClick={(event) => {
        event.stopPropagation();
        onPartSelect({ kind: "axis", key: axis });
      }}
      onMouseEnter={() => leavePlot(container)}
      style={{
        [side]: 0,
        ...(horizontal
          ? { left: margin.left, width: innerWidth, height: thickness }
          : { top: margin.top, height: innerHeight, width: thickness }),
        pointerEvents: gutterOwnsPointer ? "none" : undefined,
      }}
      type="button"
    />,
    container,
  );
}
