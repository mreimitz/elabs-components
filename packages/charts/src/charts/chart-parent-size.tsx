"use client";

/**
 * chart-parent-size.tsx — the box a chart fills, measured on the one chart
 * measurement path (RM-189).
 *
 * A drop-in for the `ParentSize` render prop the families used before: the same
 * `width: 100%; height: 100%` wrapper `<div>`, the same `children({ width,
 * height })` call — but measured by `useLayoutMeasure` (`layout-size.ts`), so it
 * answers in the box's own CSS pixels under a transform, and paces resizes by
 * the one `CHART_RESIZE_DEBOUNCE_MS`. Its own module so a jsdom test can stand in
 * a fixed size for it without replacing the rest of `layout-size.ts`.
 */

import {
  type CSSProperties,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  useContext,
  useMemo,
} from "react";
import { mergeRefs } from "@elabs-ai/components-ui";
import { StaticPlotSizeContext } from "./chart-breakpoint";
import { type LayoutSize, useLayoutMeasure } from "./layout-size";

const FILL_PARENT: CSSProperties = { width: "100%", height: "100%" };
// Sized on the observer's first callback, as `ParentSize` was: no chart render
// inside the mount (or hydration) commit.
const MEASURE_OPTIONS = { measureOnAttach: false } as const;

export interface ChartParentSizeProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Renders the chart at the measured size (0 × 0 until the first measurement). */
  children: (size: LayoutSize) => ReactNode;
  /** Px of the plot box a sibling takes from this one, which still mode cannot measure. */
  staticReserve?: number;
}

export const ChartParentSize = forwardRef<HTMLDivElement, ChartParentSizeProps>(
  function ChartParentSize({ children, style, staticReserve = 0, ...props }, forwardedRef) {
    const box = useContext(StaticPlotSizeContext);
    const staticSize =
      box && staticReserve > 0 ? { ...box, height: Math.max(0, box.height - staticReserve) } : box;
    const [measureRef, size] = useLayoutMeasure({ ...MEASURE_OPTIONS, staticSize });
    const ref = useMemo(() => mergeRefs(measureRef, forwardedRef), [measureRef, forwardedRef]);
    return (
      <div ref={ref} style={style ? { ...FILL_PARENT, ...style } : FILL_PARENT} {...props}>
        {children(size)}
      </div>
    );
  },
);
