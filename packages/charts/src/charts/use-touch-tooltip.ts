"use client";

import { localPoint } from "@visx/event";
import type React from "react";
import { useCallback } from "react";
import type { ScheduledTooltipControls } from "./use-scheduled-tooltip";

export interface TouchTooltipHandlers {
  onTouchStart: (event: React.TouchEvent<SVGGElement>) => void;
  onTouchMove: (event: React.TouchEvent<SVGGElement>) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
}

/**
 * Feeds a plot's live tooltip from one finger: shown at the touch, moved by a
 * scrub, cleared when the finger lifts. Keeping it open after a tap is
 * `ChartTooltip`'s job (`use-tooltip-pin.ts`, RM-119), which snapshots the live
 * tooltip this hook commits. The line, area, composed, scatter, candlestick and
 * bar plots all read it.
 *
 * No `event.preventDefault()` (#609): the plot's `touchAction:
 * CHART_TOUCH_ACTION` decides before any JS runs (horizontal drags scrub,
 * vertical ones scroll the page), and React attaches these root listeners as
 * passive, so the call would only log a console warning on every tap.
 */
export function useTouchTooltip<T>({
  resolveAt,
  commitTooltipNow,
  scheduleTooltip,
  clearTooltip,
}: {
  /** The tooltip at a point in SVG coordinates (margins included); `null` where there is none. */
  resolveAt: (point: { x: number; y: number }) => T | null;
} & Pick<
  ScheduledTooltipControls<T>,
  "commitTooltipNow" | "scheduleTooltip" | "clearTooltip"
>): TouchTooltipHandlers {
  const resolveTouch = useCallback(
    (event: React.TouchEvent<SVGGElement>): T | null => {
      const touch = event.touches[0];
      const svg = event.currentTarget.ownerSVGElement;
      const point = touch && svg ? localPoint(svg, touch as unknown as MouseEvent) : null;
      return point ? resolveAt(point) : null;
    },
    [resolveAt],
  );

  const onTouchStart = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      // Two fingers belong to pinch / navigator gestures: drop the tooltip.
      const tooltip = event.touches.length === 1 ? resolveTouch(event) : null;
      if (tooltip) {
        // A touchstart is a single discrete event, not a stream to coalesce.
        // Committed synchronously, a same-frame `touchend` (a 0ms tap included)
        // always reads a live tooltip for tap-to-pin, rather than racing
        // `scheduleTooltip`'s RAF gate (#609).
        commitTooltipNow(tooltip);
      } else {
        clearTooltip();
      }
    },
    [resolveTouch, commitTooltipNow, clearTooltip],
  );

  const onTouchMove = useCallback(
    (event: React.TouchEvent<SVGGElement>) => {
      if (event.touches.length !== 1) {
        return;
      }
      const tooltip = resolveTouch(event);
      if (tooltip) {
        scheduleTooltip(tooltip);
      } else {
        clearTooltip();
      }
    },
    [resolveTouch, scheduleTooltip, clearTooltip],
  );

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd: clearTooltip,
    // A vertical drag the browser takes over as a page scroll cancels the touch.
    onTouchCancel: clearTooltip,
  };
}
