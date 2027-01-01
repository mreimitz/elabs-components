"use client";

import type { ReactNode } from "react";
import type { ChartPartSelectHandler } from "./annotations/chart-editing-context";
import { useChartTranslate } from "./chart-messages";
import { useStaticChartPreview } from "./static-chart-preview-context";

export interface ChartTitlePartProps {
  /** Unset, or in a still chart, the title renders alone, exactly as without this wrapper. */
  onPartSelect: ChartPartSelectHandler | undefined;
  /** The title element. */
  children: ReactNode;
}

/** A chart title with its select target: a `<button>` over the text, not around the heading. */
export function ChartTitlePart({ onPartSelect, children }: ChartTitlePartProps) {
  const t = useChartTranslate();
  const still = useStaticChartPreview();
  if (!onPartSelect || still) return <>{children}</>;
  return (
    <div className="relative">
      {children}
      <button
        aria-label={t("charts.edit.title")}
        className="absolute inset-0 rounded-sm hover:bg-foreground/5 focus-ring"
        data-chart-export="exclude"
        data-part="title"
        data-slot="chart-title-part"
        onClick={() => onPartSelect({ kind: "title" })}
        type="button"
      />
    </div>
  );
}
