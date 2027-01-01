import { describe, expect, it } from "vitest";
import {
  defaultSankeyMargin,
  fitSankeyLabels,
  roomAboveNode,
  type SankeyLabelLine,
} from "./sankey-label-room";

/** Ten px a character. */
const measure = (text: string) => text.length * 10;

describe("defaultSankeyMargin", () => {
  const side = (width: number, ...names: string[]) => {
    const { left, right, top, bottom } = defaultSankeyMargin(width, names, measure);
    expect([left, top, bottom]).toEqual([right, 40, 40]);
    return left;
  };

  it("keeps the wide drawing as it was, whatever the names", () => {
    expect(side(768, "Ads")).toBe(180);
    expect(side(1200, "A".repeat(60))).toBe(180);
  });

  it("takes only what the longest name needs below that", () => {
    expect(side(700, "A".repeat(10), "Ads")).toBe(114);
  });

  it("never takes more than a quarter of the width per side", () => {
    expect(side(700, "A".repeat(60))).toBe(175);
    expect(side(420, "A".repeat(60))).toBe(105);
    expect(side(320, "A".repeat(60))).toBe(80);
  });
});

describe("roomAboveNode", () => {
  it("shares the gap with an inner neighbour, not with an outer one", () => {
    const at = (...xs: number[]) => xs.map((x0) => ({ x0, x1: x0 + 16 }));
    expect(roomAboveNode(at(0, 72, 144), 1)).toBe(16 + 2 * 56 - 4);
    expect(roomAboveNode(at(0, 72, 144, 216), 1)).toBe(16 + 2 * 28 - 4);
  });
});

describe("fitSankeyLabels", () => {
  const fit = (...lines: (Partial<SankeyLabelLine> & { text: string })[]) =>
    fitSankeyLabels(
      lines.map((line) => ({ x: 0, y: 0, room: 100, anchor: "start", scale: 1, ...line })),
      measure,
      16,
    );

  it("shortens a name, and leaves out a number that does not fit", () => {
    expect(fit({ text: "Left without signing up" })).toEqual(["Left with…"]);
    expect(fit({ text: "12,400 sessions", fixed: true })).toEqual([null]);
  });

  it("leaves out a name with no room for two letters", () => {
    expect(fit({ text: "Search", room: 20 })).toEqual([null]);
  });

  it("keeps the first of two that touch, and both when they are a line apart", () => {
    expect(fit({ text: "One" }, { text: "Two", y: 15 })).toEqual(["One", null]);
    expect(fit({ text: "One" }, { text: "Two", y: 16 })).toEqual(["One", "Two"]);
  });

  it("keeps a label's own two lines when their distance is a rounding error short of a line", () => {
    const y = 61.10999999999999;
    expect(y + 16 - y).toBeLessThan(16);
    expect(fit({ text: "Search", y }, { text: "5,800", y: y + 16, fixed: true })).toEqual([
      "Search",
      "5,800",
    ]);
  });
});
