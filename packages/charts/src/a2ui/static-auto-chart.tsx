"use client";

/**
 * AutoChart for HTML that no script will ever touch. A chart needs the width of its container,
 * which only a browser knows, and its labels are HTML, so the finished chart cannot be scaled.
 * So it is drawn at four widths, and CSS shows the one that fits. The others are
 * `display: none`, out of reach of a screen reader.
 */
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { forwardRef, type HTMLAttributes } from "react";

import { AutoChart, type AutoChartProps } from "../auto-chart";
import { StaticChartPreviewProvider } from "../charts";

/** The widths in px, each with the container widths it is shown at. */
const DRAWN: [width: number, shown: string][] = [
  [288, "@[21.5rem]:hidden"],
  [344, "hidden @[21.5rem]:block @lg:hidden"],
  [512, "hidden @lg:block @[50rem]:hidden"],
  [800, "hidden @[50rem]:block"],
];

export const StaticAutoChart = forwardRef<
  HTMLDivElement,
  Pick<AutoChartProps, "spec" | "plotHeight"> & Omit<HTMLAttributes<HTMLDivElement>, "children">
>(function StaticAutoChart({ spec, plotHeight, className, ...props }, ref) {
  return (
    <div
      {...props}
      ref={ref}
      data-slot="static-auto-chart"
      className={cn("@container min-w-0", className)}
    >
      {DRAWN.map(([width, shown]) => (
        // In a box narrower than the narrowest drawing, the chart scrolls and not the page.
        <div key={width} className={cn("overflow-x-auto", shown)}>
          <div className="mx-auto w-fit">
            <StaticChartPreviewProvider width={width}>
              <AutoChart spec={spec} plotHeight={plotHeight} />
            </StaticChartPreviewProvider>
          </div>
        </div>
      ))}
    </div>
  );
});

StaticAutoChart.displayName = "StaticAutoChart";
