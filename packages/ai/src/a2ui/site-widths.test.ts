import { describe, expect, it } from "vitest";

import { SITE_SAFE_PROFILE, validateA2uiSurface } from "./core-entry";
import { SITE_FIXTURES } from "./site-fixtures";
import { LONG_WORD, withLongWords } from "./site-widths";

const SITE = SITE_SAFE_PROFILE.components;

describe("the trees that are checked at every width (#661)", () => {
  it("have every block of the profile: a new one needs a fixture", () => {
    const text = JSON.stringify(SITE_FIXTURES);
    const missing = Object.keys(SITE).filter((type) => !text.includes(`"type":"${type}"`));
    expect(missing).toEqual([]);
  });

  it("stay valid with long words, which are in every block that shows text", () => {
    for (const { name, page, frame } of SITE_FIXTURES)
      for (const tree of [page, frame]) {
        if (!tree) continue;
        const long = withLongWords(tree, SITE);
        expect(validateA2uiSurface(long, SITE).errors, name).toEqual([]);
      }
    expect(JSON.stringify(withLongWords(SITE_FIXTURES[0]!.page, SITE))).toContain(
      LONG_WORD.slice(0, 20),
    );
  });
});
