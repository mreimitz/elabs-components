"use client";

import { useReducedMotion as useTokensReducedMotion } from "@elabs-ai/components-tokens";
import { useStaticChartPreview } from "./static-chart-preview-context";

/**
 * The charts' one motion question: `true` when the person asked for reduced motion (the
 * tokens `useReducedMotion`, RM-189) or the chart sits in `StaticChartPreviewProvider`
 * (#647). Chart code reads this, never the tokens hook, so still mode reaches every branch.
 */
export function useReducedMotion(): boolean {
  const reduced = useTokensReducedMotion();
  return useStaticChartPreview() || reduced;
}
