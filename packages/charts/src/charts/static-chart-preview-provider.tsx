"use client";

/** The provider of the "still" mode that `./static-chart-preview-context` describes. */

import { MotionConfig, PresenceContext } from "motion/react";
import { type ComponentProps, type ReactNode, useMemo } from "react";
import {
  STATIC_CHART_DEFAULT_WIDTH,
  StaticChartPreviewContext,
  type StaticChartWidth,
} from "./static-chart-preview-context";

type Presence = NonNullable<ComponentProps<typeof PresenceContext.Provider>["value"]>;

// What `<AnimatePresence initial={false}>` gives its children on its first render, for
// good: a chart may mount its marks later (once measured), and those must not enter either.
const STILL_PRESENCE: Presence = {
  id: "static-chart-preview",
  initial: false,
  isPresent: true,
  register: () => () => {},
};

export interface StaticChartPreviewProviderProps {
  children: ReactNode;
  /**
   * The width, in px, every chart inside draws its plot at, without measuring. Set it for
   * output that never hydrates (`react-dom/server` HTML, email, a screenshot). Unset, a
   * chart draws at 640 px until the browser measures its container. The height follows from
   * the chart's own `plotHeight` or aspect ratio.
   */
  width?: number;
}

/**
 * Still mode: every chart inside draws its final state at once, with no entrance animation,
 * no reveal and nothing that waits for the browser, so `react-dom/server` renders the
 * finished chart. Charts that paint on a `<canvas>` (`DensityScatterChart`, `CanvasLayer`)
 * are still in a browser but have no marks in server HTML.
 */
export function StaticChartPreviewProvider({ children, width }: StaticChartPreviewProviderProps) {
  const fixed = width !== undefined && Number.isFinite(width) && width > 0;
  const drawWidth = fixed ? width : STATIC_CHART_DEFAULT_WIDTH;
  const value = useMemo<StaticChartWidth>(() => ({ width: drawWidth, fixed }), [drawWidth, fixed]);
  return (
    <StaticChartPreviewContext.Provider value={value}>
      <MotionConfig reducedMotion="always" skipAnimations>
        <PresenceContext.Provider value={STILL_PRESENCE}>{children}</PresenceContext.Provider>
      </MotionConfig>
    </StaticChartPreviewContext.Provider>
  );
}
