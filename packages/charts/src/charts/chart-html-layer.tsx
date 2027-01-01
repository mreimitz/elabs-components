"use client";

/**
 * chart-html-layer.tsx: where a chart part inside the `<svg>` puts its HTML (axis labels).
 *
 * In the browser that is a portal into the chart container, once the container exists. A
 * server render has neither effects nor portals, so in still mode (#647) the first render
 * hands the same nodes to `ChartHtmlLayerOutlet`, which `ChartProvider` renders right after
 * the `<svg>`: the same place in the document the portal would fill. React renders siblings
 * in order, so the outlet sees every layer registered before it.
 */

import {
  createContext,
  createElement,
  Fragment,
  type ReactNode,
  type RefObject,
  useContext,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useStaticFirstRender } from "./static-chart-preview-context";

type HtmlLayers = Map<symbol, ReactNode>;

const ChartHtmlLayerContext = createContext<HtmlLayers | null>(null);

export type ChartHtmlTarget = HTMLElement | "inline";

/**
 * The target for `ChartHtmlLayer`: the container element once `mounted`, `"inline"` in a
 * still first render, `null` when there is nowhere to draw yet.
 */
export function useChartHtmlTarget(
  containerRef: RefObject<HTMLElement | null>,
  mounted: boolean,
): ChartHtmlTarget | null {
  const inline = useStaticFirstRender();
  const layers = useContext(ChartHtmlLayerContext);
  if (inline && layers) return "inline";
  return mounted ? containerRef.current : null;
}

export function ChartHtmlLayer({
  target,
  children,
}: {
  target: ChartHtmlTarget;
  children: ReactNode;
}) {
  // Not `useId`: it would shift the generated ids of every chart outside still mode.
  const [id] = useState(() => Symbol("chart-html-layer"));
  const layers = useContext(ChartHtmlLayerContext);
  if (target === "inline") {
    layers?.set(id, children);
    return null;
  }
  return createPortal(children, target);
}

function ChartHtmlLayerOutlet({ layers }: { layers: HtmlLayers }) {
  if (!useStaticFirstRender()) return null;
  return createElement(Fragment, null, ...layers.values());
}

/** Collects the layers of the chart inside and renders them after it (still mode only). */
export function ChartHtmlLayerScope({ children }: { children: ReactNode }) {
  const [layers] = useState<HtmlLayers>(() => new Map());
  return (
    <ChartHtmlLayerContext.Provider value={layers}>
      {children}
      <ChartHtmlLayerOutlet layers={layers} />
    </ChartHtmlLayerContext.Provider>
  );
}
