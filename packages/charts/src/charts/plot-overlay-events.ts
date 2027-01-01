import type { SyntheticEvent } from "react";

/**
 * Event rules of a button that is portalled over a plot: an annotation handle
 * or an axis target. In React's tree it is a child of the plot `<g>`, so its
 * events would bubble into the plot's own handlers.
 */

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Keeps a press or a hover on the button away from the plot, which would read it
 * as the nearest datapoint, measured from the button's own corner.
 */
export const ISOLATE_EVENTS = {
  onClick: stop,
  onMouseDown: stop,
  onMouseMove: stop,
  onMouseUp: stop,
  onPointerDown: stop,
  onPointerMove: stop,
  onPointerUp: stop,
  onTouchEnd: stop,
  onTouchMove: stop,
  onTouchStart: stop,
  onKeyDown: stop,
} as const;

/**
 * Ends the plot's hover when the pointer moves onto the button. React sees that
 * move as staying inside the plot and fires no `mouseleave`, which would leave
 * the last tooltip open.
 */
export function leavePlot(container: HTMLElement | null): void {
  for (const plot of container?.querySelectorAll("svg > g") ?? []) {
    plot.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: container }));
  }
}
