"use client";

/**
 * One shared watch on the page's theme attributes (RM-241).
 *
 * Every mark that reads a token in JS (`useOnMarkInk`, `useResolvedRadius`,
 * `useHighDecoration`, `useTextMeasurer`) has to notice a theme switch. Each
 * used to build its own `MutationObserver` on `<html>`, so a 30-chart dashboard
 * held about a hundred of them. This module keeps exactly ONE, ref-counted: it
 * starts with the first subscriber and disconnects with the last. Same shape as
 * the `ai` package's theme-scope store (charts may not import `ai`).
 *
 * The store only says THAT the theme may have changed. What the theme IS stays
 * the subscriber's own read, off its own element, so a chart inside a
 * `[data-theme]` or `DecorationProvider` subtree keeps that subtree's values.
 */
import { useSyncExternalStore } from "react";

/** The dials a scope (`[data-theme]`, `DecorationProvider`) or `<html>` carries. */
const SCOPE_ATTRIBUTES = ["data-theme", "data-density", "data-decoration"];
/** `<html>` alone also themes by class or inline token; elsewhere those are everyday writes. */
const ROOT_ATTRIBUTES = [...SCOPE_ATTRIBUTES, "class", "style"];

const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;
/** Never reset: a reader that outlives the observer must not see an old number again. */
let revision = 0;

/**
 * Calls `onChange` after every theme attribute write on `<html>` or on a scope
 * below it. Use this where the subscriber re-reads a value and re-renders only
 * if it moved.
 */
export function subscribeToThemeChange(onChange: () => void): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }
  listeners.add(onChange);
  if (!observer) {
    // Nobody watched until now, so what a returning hook memoised (a hidden
    // `Activity` shown again) may predate a switch.
    revision += 1;
    observer = new MutationObserver(() => {
      revision += 1;
      // A copy: a listener may subscribe or unsubscribe others as it runs.
      for (const listener of [...listeners]) listener();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ROOT_ATTRIBUTES,
    });
    // Same observer, second target: a scope that switches on its own.
    observer.observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: SCOPE_ATTRIBUTES,
    });
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = null;
    }
  };
}

const getRevision = () => revision;
const getServerRevision = () => 0;

/** React compares snapshots on a change only, so ask once: the theme may have moved before this. */
function subscribeRevision(onChange: () => void): () => void {
  const unsubscribe = subscribeToThemeChange(onChange);
  onChange();
  return unsubscribe;
}

/** A number that moves with every theme change, for work memoised per theme. */
export function useThemeRevision(): number {
  return useSyncExternalStore(subscribeRevision, getRevision, getServerRevision);
}
