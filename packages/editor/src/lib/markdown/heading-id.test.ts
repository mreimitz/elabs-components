import { describe, expect, test } from "vitest";

import { resolveHeadingIds, splitHeadingId } from "./heading-id";

describe("splitHeadingId", () => {
  test.each([
    ["Costs {#budget}", { text: "Costs", id: "budget" }],
    ["Costs  {#q3_2026.final-a}  ", { text: "Costs", id: "q3_2026.final-a" }],
    ["Über {#über}", { text: "Über", id: "über" }],
  ])("takes the id off %j", (raw, expected) => {
    expect(splitHeadingId(raw)).toEqual(expected);
  });

  test.each([
    "Costs",
    "Costs{#budget}",
    "{#budget}",
    "Costs {#budget} more",
    "Costs {#a b}",
    "Costs {#sec:x}",
    "Costs {#}",
    "Costs \\{#budget}",
    "Use `{#budget}`",
  ])("leaves %j alone", (raw) => {
    expect(splitHeadingId(raw)).toEqual({ text: raw });
  });
});

describe("resolveHeadingIds", () => {
  test("an explicit id beats a slug, even one earlier in the document", () => {
    expect(
      resolveHeadingIds([{ text: "Budget" }, { text: "Costs", explicitId: "budget" }]),
    ).toEqual(["budget-1", "budget"]);
  });

  test("the first of two equal explicit ids keeps it, later ones get a free suffix", () => {
    expect(
      resolveHeadingIds([
        { text: "A", explicitId: "x" },
        { text: "B", explicitId: "x" },
        { text: "C", explicitId: "x-1" },
        { text: "X 2" },
      ]),
    ).toEqual(["x", "x-2", "x-1", "x-2-1"]);
  });

  test("without explicit ids the slugs are today's", () => {
    expect(resolveHeadingIds([{ text: "A" }, { text: "A" }, { text: "A-1" }])).toEqual([
      "a",
      "a-1",
      "a-1",
    ]);
  });
});
