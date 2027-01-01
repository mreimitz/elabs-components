import { describe, expect, it } from "vitest";

import { mergeNormalizedEdit } from "./merge";

// Simulated serializer drift: the editor rewrites `*` bullets as `-` but
// keeps headings, blank lines, and prose byte-exact (markdown's blank lines
// are the anchors that make block-granularity merging work).
const O = "# Title\n\n* alpha\n* beta\n\npara one\n\nthe end";
const B = "# Title\n\n- alpha\n- beta\n\npara one\n\nthe end";

describe("mergeNormalizedEdit (WI-1 — lossless WYSIWYG edits)", () => {
  it("returns the original byte-exact when the user changed nothing", () => {
    expect(mergeNormalizedEdit(O, B, B)).toBe(O);
  });

  it("returns the edit untouched when there is no normalization drift", () => {
    const n = O.replace("para one", "para one EDITED");
    expect(mergeNormalizedEdit(O, O, n)).toBe(n);
  });

  it("a one-line edit changes exactly that line — normalized bullets stay original", () => {
    const n = B.replace("para one", "para one EDITED");
    expect(mergeNormalizedEdit(O, B, n)).toBe(O.replace("para one", "para one EDITED"));
  });

  it("an appended paragraph lands at the end, the rest stays original", () => {
    const n = `${B}\n\nbrand new para`;
    expect(mergeNormalizedEdit(O, B, n)).toBe(`${O}\n\nbrand new para`);
  });

  it("deleting a line inside a normalized block keeps the rest of the doc original", () => {
    const n = B.replace("- beta\n", "");
    const merged = mergeNormalizedEdit(O, B, n);
    // The edited block is locally normalized (documented trade-off)…
    expect(merged).toContain("- alpha");
    expect(merged).not.toContain("beta");
    // …but everything outside it keeps original bytes.
    expect(merged).toContain("# Title");
    expect(merged).toContain("para one");
    expect(merged).toContain("the end");
  });

  it("an edit inside a normalized block normalizes only that block", () => {
    const n = B.replace("- beta", "- beeee");
    const merged = mergeNormalizedEdit(O, B, n);
    expect(merged).toContain("- alpha");
    expect(merged).toContain("- beeee");
    expect(merged).toContain("para one\n\nthe end");
    expect(merged.startsWith("# Title")).toBe(true);
  });

  it("an insertion between untouched blocks preserves both neighbors byte-exact", () => {
    const n = B.replace("\npara one", "\ninserted line\n\npara one");
    const merged = mergeNormalizedEdit(O, B, n);
    expect(merged).toContain("* alpha\n* beta");
    expect(merged).toContain("inserted line");
    expect(merged).toContain("para one\n\nthe end");
  });

  it("falls back to the edited text for oversized inputs", () => {
    const big = Array.from({ length: 6000 }, (_, i) => `line ${i}`).join("\n");
    expect(mergeNormalizedEdit(big, "b", "n")).toBe("n");
  });
});

// #684 — the baselines are what the editor writes for these files.
describe("mergeNormalizedEdit — text the user did not touch stays (#684)", () => {
  const CRLF = "# T\r\n\r\npara one\r\n\r\npara two\r\n";
  const CRLF_BASE = "# T\n\npara one\n\npara two\n";

  it("CRLF: editing the title keeps both paragraphs", () => {
    const n = CRLF_BASE.replace("# T", "# ZT");
    expect(mergeNormalizedEdit(CRLF, CRLF_BASE, n)).toBe(CRLF.replace("# T", "# ZT"));
  });

  it("CRLF: editing a paragraph changes that line only and repeats nothing", () => {
    const n = CRLF_BASE.replace("one", "ONE");
    expect(mergeNormalizedEdit(CRLF, CRLF_BASE, n)).toBe(CRLF.replace("one", "ONE"));
  });

  it.each([
    ["the issue's baseline", "# T\npara one\n* a\n* b\n", "# T\n\npara one\n\n- a\n- b\n"],
    ["the editor's baseline", "# T\npara one\n- a\n- b\n", "# T\n\npara one\n\n* a\n\n* b\n"],
  ])("no blank lines: the list after an edited paragraph stays (%s)", (_name, o, b) => {
    const n = b.replace("one", "ONE");
    expect(mergeNormalizedEdit(o, b, n)).toBe(o.replace("one", "ONE"));
  });

  it("an edited list in a CRLF file is written with CRLF", () => {
    const o = "- a\r\n- b\r\n\r\nend\r\n";
    const b = "* a\n\n* b\n\nend\n";
    expect(mergeNormalizedEdit(o, b, b.replace("b", "bb"))).toBe("* a\r\n\r\n* bb\r\n\r\nend\r\n");
  });

  it("frontmatter keeps its bytes when the body is edited", () => {
    const o = "---\ntitle: x\ntags:\n  - q\n---\n# H\ntext\n";
    const b = "***\n\ntitle: x\ntags:\n\n* q\n\n***\n\n# H\n\ntext\n";
    expect(mergeNormalizedEdit(o, b, b.replace("text", "TEXT"))).toBe(o.replace("text", "TEXT"));
  });

  it("link definitions, which the editor inlines, stay in the file", () => {
    const o = "see [a][x]\n\n[x]: http://u.v\n\nend\n";
    const b = "see [a](http://u.v)\n\nend\n";
    expect(mergeNormalizedEdit(o, b, b.replace("end", "fin"))).toBe(o.replace("end", "fin"));
    expect(mergeNormalizedEdit(o, b, "see [a](http://u.v)\n")).toBe(
      "see [a][x]\n\n[x]: http://u.v\n",
    );
  });

  it("a block the editor failed to load stays in the file", () => {
    const o = ":::panel\n<div>raw</div>\n:::\n\nafter\n";
    expect(mergeNormalizedEdit(o, "after\n", "AFTER\n")).toBe(o.replace("after", "AFTER"));
  });

  it("a file that holds nothing but such a block keeps it", () => {
    const o = ":::panel\n<div>raw</div>\n:::\n";
    expect(mergeNormalizedEdit(o, "<br />\n", "hi\n")).toBe(`hi\n\n${o}`);
  });

  it("a directive the editor dropped from inside an edited block stays in the file", () => {
    const panel = ":::panel\n<div>raw</div>\n:::\n";
    const o = `::::card\nbody\n\n${panel}::::\n\nend\n`;
    expect(
      mergeNormalizedEdit(o, ":::card\nbody\n:::\n\nend\n", ":::card\nBODY\n:::\n\nend\n"),
    ).toBe(`:::card\nBODY\n:::\n\n${panel}\nend\n`);
  });

  it("such a directive also stays when the block around it is deleted", () => {
    const panel = ":::panel\n<div>raw</div>\n:::\n";
    const o = `one\n\n::::card\nbody\n\n${panel}::::\n\nend\n`;
    expect(mergeNormalizedEdit(o, "one\n\n:::card\nbody\n:::\n\nend\n", "one\n\nend\n")).toBe(
      `one\n\n${panel}\nend\n`,
    );
  });

  it("such a directive stays apart from a new last block that would swallow it", () => {
    const panel = ":::panel\n<div>raw</div>\n:::\n";
    const o = `| h |\n|---|\n| b |\n${panel}`;
    expect(mergeNormalizedEdit(o, "| h |\n| - |\n| b |\n", "<br />\n")).toBe(`<br />\n\n${panel}`);
  });

  it("a moved block takes its original spelling along", () => {
    const o = "* a\n* b\n\npara one\n\npara two\n";
    const b = "- a\n- b\n\npara one\n\npara two\n";
    expect(mergeNormalizedEdit(o, b, "para one\n\npara two\n\n- a\n- b\n")).toBe(
      "para one\n\npara two\n\n* a\n* b\n",
    );
  });

  it("the oversized fallback uses the file's line endings", () => {
    const big = Array.from({ length: 6000 }, (_, i) => `line ${i}`).join("\r\n");
    expect(mergeNormalizedEdit(big, "b\n", "n\nm\n")).toBe("n\r\nm\r\n");
  });
});
