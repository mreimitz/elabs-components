import { describe, expect, it } from "vitest";

import { SITE_SAFE_PROFILE, validateA2uiSurface } from "./core-entry";
import { SITE_BLOCK_FIXTURES, SITE_PAGE_FIXTURES } from "./site-fixtures";
import { LONG_WORD, withLongWords } from "./site-widths";

const SITE = SITE_SAFE_PROFILE.components;

describe("the trees that are checked at every width (#661)", () => {
  it("have every block of the profile: a new one needs a fixture", () => {
    const missing = Object.keys(SITE).filter(
      (type) => !JSON.stringify(SITE_BLOCK_FIXTURES[type] ?? "").includes(`"type":"${type}"`),
    );
    expect(missing).toEqual([]);
  });

  it("stay valid with long words, which are in every block that shows text", () => {
    for (const [name, tree] of Object.entries({ ...SITE_BLOCK_FIXTURES, ...SITE_PAGE_FIXTURES })) {
      const long = withLongWords(tree, SITE);
      expect(validateA2uiSurface(long, SITE).errors, name).toEqual([]);
      // An image and a chart have no text of their own that is a block's.
      expect(JSON.stringify(long), name).toContain(LONG_WORD.slice(0, 20));
    }
  });
});
