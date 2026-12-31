import { describe, expect, it } from "vitest";

import { groupRows } from "./group-rows";

describe("groupRows", () => {
  it("groups in order of first appearance, rows keeping their order", () => {
    const groups = groupRows(
      [
        { n: 1, g: "B" },
        { n: 2, g: "A" },
        { n: 3, g: "B" },
      ],
      (row) => row.g,
    );
    expect(groups.map((g) => g.name)).toEqual(["B", "A"]);
    expect(groups[0]?.rows.map((r) => r.n)).toEqual([1, 3]);
  });

  it("gathers rows with no group value under the empty name", () => {
    const groups = groupRows([{ g: null }, { g: undefined }, { g: 0 }], (row) => row.g);
    expect(groups.map((g) => [g.name, g.rows.length])).toEqual([
      ["", 2],
      ["0", 1],
    ]);
  });
});
