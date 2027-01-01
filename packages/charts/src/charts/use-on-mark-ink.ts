"use client";

/**
 * useOnMarkInk — the React half of `on-mark-ink.ts` (#238, #243).
 *
 * Returns `inkFor(fill, opacity?)`, which answers "which ink reads on a mark
 * painted in `fill`" from the colour the browser actually resolved under the
 * chart container, so a region-scoped theme or a consumer theme is measured,
 * not guessed.
 *
 * SSR-safe and hydration-safe: the first render (server and client alike)
 * answers with the no-DOM estimate, and a layout effect re-renders with the
 * resolved answer before paint — the same shape as `useHighDecorationOf`. A
 * theme flip at the document root re-resolves (`theme-change-store.ts`).
 */
import { type RefObject, useLayoutEffect, useMemo, useState } from "react";
import { type OnMarkInk, type ReadCssVar, resolveOnMarkInk } from "./on-mark-ink";
import { useThemeRevision } from "./theme-change-store";

export type OnMarkInkResolver = (fill: string, opacity?: number) => OnMarkInk;

export function useOnMarkInk(containerRef: RefObject<Element | null>): OnMarkInkResolver {
  // No DOM read is allowed until mounted.
  const [mounted, setMounted] = useState(false);
  const themeRevision = useThemeRevision();

  useLayoutEffect(() => setMounted(true), []);

  return useMemo<OnMarkInkResolver>(() => {
    if (!mounted || typeof window === "undefined") {
      return (fill) => resolveOnMarkInk(fill, null);
    }
    let style: CSSStyleDeclaration | null = null;
    const read: ReadCssVar = (name) => {
      style ??= window.getComputedStyle(containerRef.current ?? document.documentElement);
      return style.getPropertyValue(name);
    };
    const cache = new Map<string, OnMarkInk>();
    return (fill, opacity = 1) => {
      const key = `${fill}|${opacity}`;
      let hit = cache.get(key);
      if (!hit) {
        hit = resolveOnMarkInk(fill, read, { opacity });
        cache.set(key, hit);
      }
      return hit;
    };
    // `themeRevision` is not read: it drops the cache and the live style per theme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, mounted, themeRevision]);
}
