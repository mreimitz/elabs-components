"use client";

/**
 * navigator-view.tsx — a container's window, driven by `ChartSpec.view` (#678).
 *
 * `AutoChart` hands a stored window to a container through its ordinary `window` /
 * `onWindowChange` props. This context adds what those props do not say: that the window is a
 * view somebody wrote down. Then
 *
 * - it is shown as written: cut to the data, never widened to the gestures' `minSpan`;
 * - it does not bring a navigator strip along, unless the chart has no zoom of its own;
 * - `window: null` means "where the chart rests", not "every row";
 * - the value axis fits every row, so a stored zoom looks the same when it is drawn again;
 * - a change the HOST made moves there instead of jumping.
 *
 * Internal: not exported from the package.
 */

import { animate } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DEFAULT_Y_DOMAIN_TWEEN_MS } from "../chart-phase";
import { LINE_LOADING_PULSE_EASE } from "../line-loading-timing";
import { useReducedMotion } from "../use-reduced-motion";
import { type NumericWindow, sameNumericWindow } from "./navigator-window";

const MOVE_SECONDS = DEFAULT_Y_DOMAIN_TWEEN_MS / 1000;

export interface NavigatorView {
  /** The host stores a view (or listens for one): the rules above apply. */
  held: boolean;
  /** Changes when the HOST moved the window; a reader's own move leaves it alone. */
  moveId: number;
}

const NavigatorViewContext = createContext<NavigatorView | null>(null);

export const NavigatorViewProvider = NavigatorViewContext.Provider;

/** The enclosing `AutoChart`'s view, or `null` for a container used on its own. */
export function useNavigatorView(): NavigatorView | null {
  return useContext(NavigatorViewContext);
}

interface MoveState {
  moveId: number | undefined;
  target: NumericWindow | null;
  /** Where the running move started; `null` while nothing moves. */
  from: NumericWindow | null;
  frame: NumericWindow | null;
}

/**
 * `target`, reached by a move each time `moveId` changes and at once otherwise (a gesture, new
 * data). `null` is the chart at rest, drawn as `rest`. Returns the window to draw now and a
 * function that ends a running move, for the first frame of a gesture.
 */
export function useMovedWindow(
  target: NumericWindow | null,
  rest: NumericWindow,
  moveId: number | undefined,
): [NumericWindow | null, () => void] {
  const reducedMotion = useReducedMotion();
  const [state, setState] = useState<MoveState>({ moveId, target, from: null, frame: null });
  const destination = useRef(target ?? rest);
  destination.current = target ?? rest;

  // Adjusted while rendering, so the new window is never painted before the move to it starts.
  let current = state;
  if (state.moveId !== moveId) {
    const start = state.frame ?? state.target ?? rest;
    const from = reducedMotion || sameNumericWindow(start, target ?? rest) ? null : { ...start };
    current = { moveId, target, from, frame: from };
    setState(current);
  } else if (
    // On its own a container never moves: nothing to keep track of.
    moveId !== undefined &&
    (state.target?.start !== target?.start || state.target?.end !== target?.end)
  ) {
    current = { ...state, target };
    setState(current);
  }

  const { from } = current;
  useEffect(() => {
    if (!from) return undefined;
    const settle = (frame: NumericWindow | null) =>
      setState((prev) =>
        prev.from === from ? { ...prev, frame, from: frame ? prev.from : null } : prev,
      );
    const control = animate(0, 1, {
      duration: MOVE_SECONDS,
      ease: [...LINE_LOADING_PULSE_EASE],
      onUpdate: (progress) => {
        const to = destination.current;
        settle({
          start: from.start + (to.start - from.start) * progress,
          end: from.end + (to.end - from.end) * progress,
        });
      },
      onComplete: () => settle(null),
    });
    return () => control.stop();
  }, [from]);

  const stop = useCallback(
    () => setState((prev) => (prev.from ? { ...prev, from: null, frame: null } : prev)),
    [],
  );
  return [current.from ? current.frame : target, stop];
}
