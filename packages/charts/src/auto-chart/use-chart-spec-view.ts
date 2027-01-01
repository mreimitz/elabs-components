"use client";

/**
 * use-chart-spec-view.ts — the state behind `ChartSpec.view` and `AutoChart onViewChange`
 * (#678): which window the chart shows now, what the host is told, and which changes are the
 * host's own. `navigator-view.tsx` is the other half, inside the chart.
 */

import { useCallback, useMemo, useState } from "react";
import type { NavigatorView } from "../charts/navigator/navigator-view";
import type { ChartNavigatorProps, NavigatorWindow } from "../charts/navigator/types";
import type { ChartSpecView, ChartSpecWindow } from "./chart-spec";
import { toNavigatorWindow, toSpecWindow, windowKey } from "./chart-spec-view";

interface ViewState {
  /** The spec's window and highlight this state belongs to. */
  windowKey: string;
  highlightKey: string;
  /** The window the host set last: an edge the reader zooms back to gets its text again. */
  given: ChartSpecWindow | undefined;
  /** The gesture going on right now. */
  draft: { window: NavigatorWindow | null } | null;
  /** Uncontrolled: where the reader went since the spec last spoke. */
  reader: { window: ChartSpecWindow | undefined } | null;
  /** The window last reported. When the spec comes back with it, the chart is there already. */
  reported: string | null;
  moves: number;
  changes: number;
  held: boolean;
}

export interface ChartSpecViewState {
  /** `window` / `onWindowChange` for the chart; `undefined` while nobody uses a view. */
  windowProps: Pick<ChartNavigatorProps, "window" | "onWindowChange"> | undefined;
  /** For `NavigatorViewProvider`. */
  navigatorView: NavigatorView;
  /** The window the chart rests on, for its description. */
  window: NavigatorWindow | null;
  /** Goes up each time the HOST changes the view: the moment to announce it. */
  changes: number;
}

export function useChartSpecView({
  view,
  onViewChange,
  supported,
  dateOnly,
  timeZone,
}: {
  view: ChartSpecView | undefined;
  onViewChange: ((view: ChartSpecView) => void) | undefined;
  /** The chart type has a window. */
  supported: boolean;
  /** Every x value of the data is a day without a time. */
  dateOnly: boolean;
  /** The time zone the chart prints in, when it has one. */
  timeZone: string | undefined;
}): ChartSpecViewState {
  const specWindow = view?.window ?? undefined;
  const key = windowKey(specWindow);
  const highlightKey = JSON.stringify(view?.highlight) ?? "";
  const controlled = onViewChange !== undefined;
  const used = view !== undefined || controlled;

  const [state, setState] = useState<ViewState>({
    windowKey: key,
    highlightKey,
    given: specWindow,
    draft: null,
    reader: null,
    reported: null,
    moves: 0,
    changes: 0,
    held: used,
  });
  // Adjusted while rendering, so the chart never paints one frame of the old state.
  let current = state;
  const windowChanged = state.windowKey !== key;
  const highlightChanged = state.highlightKey !== highlightKey;
  if (windowChanged || highlightChanged || (used && !state.held)) {
    const moved = windowChanged && state.reported !== key;
    current = {
      windowKey: key,
      highlightKey,
      given: moved ? specWindow : state.given,
      draft: windowChanged ? null : state.draft,
      reader: windowChanged ? null : state.reader,
      reported: windowChanged ? null : state.reported,
      moves: state.moves + (moved ? 1 : 0),
      changes: state.changes + ((moved && supported) || highlightChanged ? 1 : 0),
      // Kept once true: taking the view away again moves the chart back to all of its data.
      held: state.held || used,
    };
    setState(current);
  }
  const { draft, given, reader, moves, changes } = current;
  const held = current.held && supported;
  const rested = !controlled && reader ? reader.window : specWindow;

  const onWindowChange = useCallback<NonNullable<ChartNavigatorProps["onWindowChange"]>>(
    (next, { phase }) => {
      if (phase !== "commit") {
        setState((prev) => ({ ...prev, draft: { window: next } }));
        return;
      }
      const window = next ? toSpecWindow(next, { dateOnly, timeZone }, [rested, given]) : undefined;
      if (!onViewChange) {
        setState((prev) => ({ ...prev, draft: null, reader: { window } }));
        return;
      }
      const reported = windowKey(window);
      const isNew = reported !== key;
      setState((prev) => ({ ...prev, draft: null, reported: isNew ? reported : null }));
      if (!isNew) return;
      const { window: _old, ...rest } = view ?? {};
      onViewChange(window ? { ...rest, window } : rest);
    },
    [dateOnly, given, key, onViewChange, rested, timeZone, view],
  );

  const restedKey = windowKey(rested);
  const restedWindow = useMemo(
    () => toNavigatorWindow(rested, { dateOnly, timeZone }),
    // By key: a spec parsed anew on every render keeps the chart's window identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [restedKey, dateOnly, timeZone],
  );
  const navigatorView = useMemo<NavigatorView>(() => ({ held, moveId: moves }), [held, moves]);
  return {
    windowProps: held ? { window: draft ? draft.window : restedWindow, onWindowChange } : undefined,
    navigatorView,
    window: held ? restedWindow : null,
    changes,
  };
}
