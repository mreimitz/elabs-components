"use client";

import { createContext, useContext, useLayoutEffect } from "react";

/**
 * How a `Sidebar` inside `AppShell`'s `sidebar` slot tells the shell that it
 * brings its own narrow-width drawer, so the shell does not add a second one.
 * The value registers the owner and returns the matching cleanup.
 */
export const NavDrawerOwnerContext = createContext<(() => () => void) | null>(null);

/** Rendered by whatever owns its drawer, only while that drawer is in charge. */
export function NavDrawerOwner() {
  const register = useContext(NavDrawerOwnerContext);
  useLayoutEffect(() => register?.(), [register]);
  return null;
}
