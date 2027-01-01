"use client";

/**
 * The process map's viewport channel (RM-064).
 *
 * `ProcessCompare` keeps two maps on the same part of the process. It provides this context
 * above both, and each canvas registers itself as a pane that can be read and moved. Without
 * a provider nothing is registered and the map behaves exactly as before.
 *
 * Kept in its own module so the map never imports `ProcessCompare` itself, which renders the
 * map: that would be a cycle. What the map does take from the comparison folder is the state
 * encoding and its marks (`diff-state.ts`, `diff-legend.tsx`).
 */
import { createContext, use, useEffect, useLayoutEffect } from "react";
import { getViewportForBounds, useReactFlow, useStoreApi, type Viewport } from "@xyflow/react";

/** Where a pane stands right now. */
export interface ProcessMapPaneState {
  viewport: Viewport;
  width: number;
  height: number;
  minZoom: number;
  maxZoom: number;
}

/** One registered canvas. */
export interface ProcessMapPane {
  element: HTMLElement;
  read(): ProcessMapPaneState;
  apply(viewport: Viewport): void;
  /** The viewport the "Fit view" button gives this pane. */
  fitted(): Viewport;
}

/** What a provider offers the canvases below it. */
export interface ProcessMapViewportLink {
  register(pane: ProcessMapPane): () => void;
  /** The pane's viewport changed, whoever changed it. */
  moved(pane: ProcessMapPane): void;
  /** The pane is about to re-fit itself because its own content changed. */
  reframing(): void;
}

export const ProcessMapViewportContext = createContext<ProcessMapViewportLink | null>(null);

/** The padding React Flow's own `fitView()` uses when the button passes none. */
const FIT_BUTTON_PADDING = 0.1;

/** Registers the canvas it is rendered in. Renders nothing. */
export function ProcessMapViewportBridge({ fitKey }: { fitKey: string }) {
  const link = use(ProcessMapViewportContext);
  const store = useStoreApi();
  const { setViewport, getNodes, getNodesBounds } = useReactFlow();

  // A layout effect, so it runs before the shell's own re-fit, which is a passive effect.
  useLayoutEffect(() => {
    link?.reframing();
  }, [link, fitKey]);

  useEffect(() => {
    const element = store.getState().domNode;
    if (!link || !element) return;
    const pane: ProcessMapPane = {
      element,
      read: () => {
        const { transform, width, height, minZoom, maxZoom } = store.getState();
        const [x, y, zoom] = transform;
        return { viewport: { x, y, zoom }, width, height, minZoom, maxZoom };
      },
      apply: (viewport) => void setViewport(viewport),
      fitted: () => {
        const { width, height, minZoom, maxZoom } = store.getState();
        const bounds = getNodesBounds(getNodes());
        return getViewportForBounds(bounds, width, height, minZoom, maxZoom, FIT_BUTTON_PADDING);
      },
    };
    const unregister = link.register(pane);
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.transform !== previous.transform) link.moved(pane);
    });
    return () => {
      unsubscribe();
      unregister();
    };
  }, [link, store, setViewport, getNodes, getNodesBounds]);

  return null;
}
