import { describe, expect, it } from "vitest";
import { lineExitY } from "./line-exit";

type Row = { x: number; v: number | null };
const rows = (...values: (number | null)[]): Row[] => values.map((v, i) => ({ x: i * 10, v }));

/** Rows 10 px apart, values read as px. */
function exitAt(
  edge: number,
  data: Row[],
  options: Partial<Parameters<typeof lineExitY<Row>>[0]> = {},
) {
  return lineExitY<Row>({
    rows: data,
    value: (row) => row.v,
    x: (row) => row.x,
    y: (v) => v,
    edge,
    ...options,
  });
}

describe("lineExitY", () => {
  const data = rows(0, 10, 50, 20);

  it("follows the curve, not the straight line between the two rows", () => {
    expect(exitAt(17.5, data, { curve: "linear" })).toBeCloseTo(40);
    const monotone = exitAt(17.5, data) as number;
    expect(monotone).toBeGreaterThan(41);
    expect(monotone).toBeLessThan(50);
    expect(exitAt(17.5, data, { curve: "monotone" })).toBe(monotone);
    expect(exitAt(17.5, data, { curve: "step-after" })).toBe(10);
    expect(exitAt(17.5, data, { curve: "step-before" })).toBe(50);
    expect([exitAt(14, data, { curve: "step" }), exitAt(16, data, { curve: "step" })]).toEqual([
      10, 50,
    ]);
  });

  it("is the row itself when the edge falls on one", () => {
    for (const curve of ["linear", "monotone", "natural", "step", "step-after"] as const) {
      expect(exitAt(20, data, { curve })).toBeCloseTo(50);
    }
  });

  it("is null when the path ends at or before the edge", () => {
    expect(exitAt(30, data)).toBeNull();
    expect(exitAt(35, data)).toBeNull();
    expect(exitAt(15, rows(0, 10, null, 20))).toBeNull();
    expect(exitAt(5, [])).toBeNull();
  });

  it("reads a gap as the series draws it", () => {
    const gappy = rows(0, 10, null, 30);
    expect(exitAt(15, gappy, { curve: "linear", nulls: "connect" })).toBeCloseTo(15);
    expect(exitAt(15, gappy, { curve: "linear", nulls: "zero" })).toBeCloseTo(5);
    expect(exitAt(15, rows(0, Number.NaN, 20, 30))).toBeNull();
  });
});
