/**
 * Where a zoomed series leaves the plot (#698). A windowed chart draws every
 * row and clips the path, so a series that goes on past the window crosses the
 * plot's right edge between two rows. Its name belongs there, at the height of
 * the curve AS DRAWN: a monotone or step curve is not on the straight line
 * between the two rows, so the same curve factory is replayed here.
 */

import { type CurveFactory as D3CurveFactory, line } from "d3-shape";
import { type CurveAlias, type CurveFactory, resolveCurve } from "../curve-types";
import type { NullsMode } from "../time-series-chart-shell";

export interface LineExitInput<Row> {
  /** The rows the path is drawn from, those outside the window included. */
  rows: readonly Row[];
  /** The raw value; anything but a number is a missing sample. */
  value: (row: Row) => unknown;
  x: (row: Row) => number;
  y: (value: number) => number;
  /** `Line` / `Area` `curve`. Default `"monotone"`, as in both parts' definitions. */
  curve?: CurveFactory | CurveAlias;
  /** How missing samples are drawn. Default `"gap"`. */
  nulls?: NullsMode;
  /** The plot's right edge, plot px. */
  edge: number;
}

/** One coordinate of a cubic Bézier at `t`. */
function cubic(a: number, b: number, c: number, d: number, t: number): number {
  const s = 1 - t;
  return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * d;
}

/**
 * The drawn path's y where it runs out over `edge`, or `null` when it does not
 * (the series ends, or has a gap, before or at the edge).
 */
export function lineExitY<Row>(input: LineExitInput<Row>): number | null {
  const { edge, nulls = "gap" } = input;
  const isNumber = (row: Row) => typeof input.value(row) === "number";
  let px = Number.NaN;
  let py = Number.NaN;
  let exitY: number | null = null;
  const leaves = (toX: number) => px <= edge && toX > edge;
  // The path as `LinePath` draws it, sent to a pen that only watches the edge.
  const pen = {
    moveTo(x: number, y: number) {
      px = x;
      py = y;
    },
    lineTo(x: number, y: number) {
      if (leaves(x)) exitY = py + ((y - py) * (edge - px)) / (x - px);
      px = x;
      py = y;
    },
    bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
      if (leaves(x)) {
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 40; i += 1) {
          const mid = (lo + hi) / 2;
          if (cubic(px, x1, x2, x, mid) <= edge) lo = mid;
          else hi = mid;
        }
        exitY = cubic(py, y1, y2, y, lo);
      }
      px = x;
      py = y;
    },
    closePath() {},
  };
  line<Row>()
    .x(input.x)
    .y((row) => (isNumber(row) ? input.y(input.value(row) as number) : 0))
    .defined(nulls === "gap" ? isNumber : () => true)
    .curve(resolveCurve(input.curve ?? "monotone") as D3CurveFactory)
    .context(pen as unknown as CanvasRenderingContext2D)(
    nulls === "connect" ? input.rows.filter(isNumber) : [...input.rows],
  );
  return exitY !== null && Number.isFinite(exitY) ? exitY : null;
}
