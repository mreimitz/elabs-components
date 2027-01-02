"use client";

import type MapLibreGL from "maplibre-gl";
import { type FocusEvent, type Ref, useEffect, useRef } from "react";

/** One map feature that is drawn in WebGL and therefore has no DOM of its own. */
export interface MapKeyboardEntry {
  key: string;
  /** The button's accessible name, also the text shown while it has focus. */
  label: string;
  /** Where the feature sits, as `[longitude, latitude]` — the focus chip is drawn there. */
  position: [number, number];
  onActivate?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

/** How close to the map's edge the focus chip may sit, in px. */
const EDGE_PAD = 4;

/**
 * Puts the focused chip on its feature, inside the map box. Done on focus, not
 * at render: until then the button is visually hidden at the map's origin, so
 * focusing it can never scroll the (`overflow: hidden`) map container.
 */
function placeOnFeature(
  button: HTMLButtonElement,
  map: MapLibreGL.Map,
  position: [number, number],
) {
  const frame = map.getContainer().getBoundingClientRect();
  const point = map.project(position);
  const { width, height } = button.getBoundingClientRect();
  const clamp = (value: number, max: number) => Math.max(EDGE_PAD, Math.min(value, max));
  // Geographic placement: physical in every writing direction (east stays east).
  button.style.left = `${clamp(point.x - width / 2, frame.width - width - EDGE_PAD)}px`;
  button.style.top = `${clamp(point.y - height / 2, frame.height - height - EDGE_PAD)}px`;
}

/**
 * The keyboard path to canvas features (WCAG 2.1.1), following `MapGeoJSON`'s
 * feature list: one real `<button>` per feature, visually hidden. Unlike a
 * polygon, a cluster circle or a line has no hover paint to light up, so the
 * focused button shows itself on the feature — that is the visible focus.
 * Pointer events pass through: the pointer keeps using the canvas.
 */
export function MapKeyboardList({
  map,
  entries,
  slot,
  ref,
}: {
  map: MapLibreGL.Map;
  entries: MapKeyboardEntry[];
  /** The list's `data-slot`. */
  slot: string;
  ref?: Ref<HTMLDivElement>;
}) {
  // The chip rides its feature while it has focus and the camera moves.
  const unfollowRef = useRef<(() => void) | null>(null);
  useEffect(() => () => unfollowRef.current?.(), []);

  if (entries.length === 0) return null;

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-20" data-slot={slot}>
      <ul>
        {entries.map((entry) => (
          <li key={entry.key}>
            <button
              className="sr-only focus-ring focus:not-sr-only focus:absolute focus:rounded-md focus:bg-popover focus:px-2 focus:py-1 focus:text-caption focus:whitespace-nowrap focus:text-popover-foreground focus:shadow-ring-md"
              data-key={entry.key}
              onBlur={(event: FocusEvent<HTMLButtonElement>) => {
                unfollowRef.current?.();
                event.currentTarget.style.left = "";
                event.currentTarget.style.top = "";
                entry.onBlur?.();
              }}
              onClick={entry.onActivate}
              onFocus={(event: FocusEvent<HTMLButtonElement>) => {
                const button = event.currentTarget;
                const place = () => placeOnFeature(button, map, entry.position);
                place();
                unfollowRef.current?.();
                map.on("move", place);
                unfollowRef.current = () => map.off("move", place);
                entry.onFocus?.();
              }}
              type="button"
            >
              {entry.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
