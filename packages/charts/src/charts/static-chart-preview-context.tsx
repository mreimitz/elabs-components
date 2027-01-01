"use client";

/**
 * static-chart-preview-context.tsx: the one "still" mode (#647).
 *
 * Inside `StaticChartPreviewProvider` every chart draws its final state in its first render:
 * no entrance, no reveal clip, no timer, nothing that waits for an effect. That is what a
 * server render needs, where effects never run and nothing can be measured. Every part that
 * moves, measures or portals reads the mode from here:
 *
 * - `useReducedMotion` (`./use-reduced-motion`) answers `true`, so each reduced-motion branch
 *   is also the still branch;
 * - `useStaticSettled` starts a chart's "entrance finished" flag at `true`;
 * - Motion elements mount at their `animate` values (the provider below);
 * - `useLayoutMeasure` starts from the size `useStaticPlotSize` derives (`./chart-breakpoint`);
 * - HTML axis labels, portals once mounted, render in place first (`./chart-html-layer`).
 */

import { MotionConfig, PresenceContext } from "motion/react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

/** The plot width (px) a still chart draws at until it is measured, with no `width` given. */
export const STATIC_CHART_DEFAULT_WIDTH = 640;

export interface StaticChartWidth {
  /** The width to draw at, in px. */
  width: number;
  /** The caller chose it: keep it, never measure. */
  fixed: boolean;
}

const StaticChartPreviewContext = createContext<StaticChartWidth | null>(null);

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

/** `true` inside `StaticChartPreviewProvider`. */
export function useStaticChartPreview(): boolean {
  return useContext(StaticChartPreviewContext) !== null;
}

/** Internal: the width a still chart draws at; `null` outside the provider. */
export function useStaticChartWidth(): StaticChartWidth | null {
  return useContext(StaticChartPreviewContext);
}

/**
 * Internal: the browser is taking a full-page screenshot. Chromium shrinks the window to
 * 1 x 1 and back for it, so a size read now is no size to draw at. Every chart, still or
 * not, skips the read: below 10 px it would drop its marks, and the redraw at the real size
 * can land after the picture is taken.
 */
export function isCaptureWindow(): boolean {
  return typeof window !== "undefined" && window.innerWidth <= 1 && window.innerHeight <= 1;
}

/** Internal: re-scopes the still width for a part of the tree (a `ChartMultiples` panel). */
export function StaticChartWidthScope({ width, children }: { width: number; children: ReactNode }) {
  const outer = useContext(StaticChartPreviewContext);
  const fixed = outer?.fixed ?? false;
  const value = useMemo(() => (outer ? { width, fixed } : null), [outer, width, fixed]);
  return (
    <StaticChartPreviewContext.Provider value={value}>
      {children}
    </StaticChartPreviewContext.Provider>
  );
}

/**
 * Internal: `true` in still mode until the component has mounted, so always in a server
 * render. The place for anything the browser would otherwise supply in an effect.
 */
export function useStaticFirstRender(): boolean {
  const still = useStaticChartPreview();
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    if (still) setMounted(true);
  }, [still]);
  return still && !mounted;
}
