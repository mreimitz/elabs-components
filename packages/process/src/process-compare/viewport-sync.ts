/**
 * Keeping two process maps on the same part of the process (RM-064).
 *
 * ## What the other map does
 *
 * It repeats the MOVE, not the absolute position. The two maps are laid out separately and
 * their panes may differ in size, so copying one viewport onto the other would jump on the
 * first touch. Instead the follower's centre travels the same distance in the process and
 * its zoom changes by the same factor. The one exception is "Fit view": pressing it on one
 * map fits the other to its OWN content, which is what the button promises.
 *
 * ## Why it cannot loop
 *
 * Exactly one map drives at a time: the one the reader last touched with the wheel, the
 * pointer, a key or the focus. Changes reported by any other map are ignored, so a follower
 * that was just moved has nobody to answer to. Touching anything outside both maps, or a map
 * re-fitting itself after its content changed, leaves no driver at all: each map then frames
 * itself undisturbed.
 *
 * Moves are measured from where both maps stood when the driver took over, not step by step,
 * so a follower that hits its zoom limit comes back to the same place.
 */
import type { Viewport } from "@xyflow/react";
import type {
  ProcessMapPane,
  ProcessMapPaneState,
  ProcessMapViewportLink,
} from "../process-map/process-map-viewport";

/** The point of the process at the middle of a pane. */
function centreOf({ viewport, width, height }: ProcessMapPaneState) {
  return {
    x: (width / 2 - viewport.x) / viewport.zoom,
    y: (height / 2 - viewport.y) / viewport.zoom,
  };
}

/** Where the follower belongs after the driver moved from `driverStart` to `driverNow`. */
export function followViewport(
  driverStart: ProcessMapPaneState,
  driverNow: ProcessMapPaneState,
  followerStart: ProcessMapPaneState,
): Viewport {
  const from = centreOf(driverStart);
  const to = centreOf(driverNow);
  const own = centreOf(followerStart);
  const zoom = Math.min(
    followerStart.maxZoom,
    Math.max(
      followerStart.minZoom,
      (followerStart.viewport.zoom * driverNow.viewport.zoom) / driverStart.viewport.zoom,
    ),
  );
  return {
    x: followerStart.width / 2 - (own.x + to.x - from.x) * zoom,
    y: followerStart.height / 2 - (own.y + to.y - from.y) * zoom,
    zoom,
  };
}

/** Same viewport, to within what a reader could see. */
function sameViewport(a: Viewport, b: Viewport): boolean {
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.zoom - b.zoom) < 1e-4;
}

/** Everything that means "the reader is now using this map". Read before the map reacts. */
const TAKEOVER_EVENTS = ["wheel", "pointerdown", "keydown", "click", "focusin"] as const;

/** A link for `ProcessMapViewportContext`. Listens only while a map is registered. */
export function createViewportSync(): ProcessMapViewportLink {
  const panes = new Set<ProcessMapPane>();
  let driver: ProcessMapPane | null = null;
  let start = new Map<ProcessMapPane, ProcessMapPaneState>();

  const remember = () => {
    start = new Map([...panes].map((pane) => [pane, pane.read()]));
  };
  const takeOver = (event: Event) => {
    const target = event.target as Node | null;
    const next = [...panes].find((pane) => pane.element.contains(target)) ?? null;
    if (next === driver) return;
    driver = next;
    if (next) remember();
  };
  /** Whether a pane changed size or joined since `start`, which makes `start` useless. */
  const isStale = (pane: ProcessMapPane, now: ProcessMapPaneState) => {
    const then = start.get(pane);
    return !then || then.width !== now.width || then.height !== now.height;
  };

  return {
    register(pane) {
      const owner = pane.element.ownerDocument;
      if (panes.size === 0) {
        for (const type of TAKEOVER_EVENTS) {
          owner.addEventListener(type, takeOver, { capture: true, passive: true });
        }
      }
      panes.add(pane);
      return () => {
        panes.delete(pane);
        start.delete(pane);
        if (driver === pane) driver = null;
        if (panes.size > 0) return;
        for (const type of TAKEOVER_EVENTS) {
          owner.removeEventListener(type, takeOver, { capture: true });
        }
      };
    },
    moved(pane) {
      if (pane !== driver) return;
      if ([...panes].some((each) => isStale(each, each.read()))) {
        remember();
        return;
      }
      const now = pane.read();
      const from = start.get(pane) as ProcessMapPaneState;
      const isFit = sameViewport(now.viewport, pane.fitted());
      for (const follower of panes) {
        const own = start.get(follower) as ProcessMapPaneState;
        if (follower === pane || own.width === 0 || own.height === 0) continue;
        follower.apply(isFit ? follower.fitted() : followViewport(from, now, own));
      }
      if (isFit) remember();
    },
    reframing() {
      driver = null;
    },
  };
}
