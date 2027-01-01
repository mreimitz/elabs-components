import { describe, expect, it } from "vitest";
import { edgeRoutePath, type FlowEdgeRoute } from "./flow-edge-route";

const at = (x: number, y: number) => ({ x, y });

/** Right, down, right — the shape of most left-to-right routes. */
const step: FlowEdgeRoute = { points: [at(0, 0), at(50, 0), at(50, 80), at(100, 80)] };

describe("edgeRoutePath", () => {
  it("draws the corners, rounded, and puts the label in the middle", () => {
    expect(edgeRoutePath(step, at(0, 0), at(100, 80))).toEqual({
      path: "M0,0 L45,0 Q50,0 50,5 L50,75 Q50,80 55,80 L100,80",
      labelX: expect.closeTo(50),
      labelY: expect.closeTo(40),
    });
  });

  it("meets the live handles and keeps every segment straight when they are a little off", () => {
    expect(edgeRoutePath(step, at(5, 3), at(95, 76))?.path).toBe(
      "M5,3 L45,3 Q50,3 50,8 L50,71 Q50,76 55,76 L95,76",
    );
  });

  it("keeps the label ON the path after such a correction", () => {
    const straight: FlowEdgeRoute = { points: [at(0, 0), at(100, 0)], label: at(40, 0) };
    expect(edgeRoutePath(straight, at(0, 6), at(100, 6))).toEqual({
      path: "M0,6 L100,6",
      labelX: 40,
      labelY: 6,
    });
  });

  it("puts a step, not a slant, between two handles that are not quite in line", () => {
    const straight: FlowEdgeRoute = { points: [at(0, 0), at(100, 0)] };
    expect(edgeRoutePath(straight, at(0, 0), at(100, 12))?.path).toBe(
      "M0,0 L45,0 Q50,0 50,5 L50,7 Q50,12 55,12 L100,12",
    );
  });

  it("draws splines as cubics that start and end on the handles", () => {
    const spline: FlowEdgeRoute = {
      kind: "splines",
      points: [at(0, 0), at(30, 0), at(70, 80), at(100, 80)],
    };
    expect(edgeRoutePath(spline, at(0, 4), at(100, 80))?.path).toBe("M0,4 C30,4 70,80 100,80");
  });

  it("gives up when a handle moved away, or moved past the first corner", () => {
    expect(edgeRoutePath(step, at(0, 17), at(100, 80))).toBeNull();
    expect(edgeRoutePath(step, at(0, 0), at(140, 80))).toBeNull();
    const short: FlowEdgeRoute = { points: [at(0, 0), at(8, 0), at(8, 80), at(100, 80)] };
    expect(edgeRoutePath(short, at(12, 0), at(100, 80))).toBeNull();
  });

  it("gives up on a missing or malformed route", () => {
    expect(edgeRoutePath(undefined, at(0, 0), at(1, 1))).toBeNull();
    expect(edgeRoutePath({ points: [at(0, 0)] }, at(0, 0), at(0, 0))).toBeNull();
    expect(edgeRoutePath({ points: [at(0, 0), at(NaN, 0)] }, at(0, 0), at(0, 0))).toBeNull();
  });
});
