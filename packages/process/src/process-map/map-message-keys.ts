/**
 * Locale message keys for the table twin's Role and Shape cells (#414). Package-internal:
 * `map-model.ts` is public surface in full, and a host reads the words off `ProcessMap`.
 */
import type { ProcessActivityRole, ProcessTransitionShape } from "./map-model";

/** The locale message key for each `activityRole` word. */
export const PROCESS_ACTIVITY_ROLE_MESSAGE_KEYS: Readonly<Record<ProcessActivityRole, string>> =
  Object.freeze({
    "Start and end": "process.map.roleStartEnd",
    Start: "process.map.roleStart",
    End: "process.map.roleEnd",
    Step: "process.map.roleStep",
  });

/** The locale message key for each `transitionShape` word. */
export const PROCESS_TRANSITION_SHAPE_MESSAGE_KEYS: Readonly<
  Record<ProcessTransitionShape, string>
> = Object.freeze({
  "Self-loop": "process.map.shapeSelfLoop",
  "Back edge": "process.map.shapeBackEdge",
  Forward: "process.map.shapeForward",
});
