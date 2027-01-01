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

  /** `part` is what the editor reports as a node it could not build. */
  const unloaded = (original: string, part: string) => {
    const text = original.replace("\uFEFF", "");
    const start = text.indexOf(part);
    return [{ start, end: start + part.trimEnd().length }];
  };
  const PANEL = ":::panel\nkeep me\n<div>raw</div>\n:::\n";

  it("a block the editor failed to load stays in the file", () => {
    const o = `${PANEL}\nafter\n`;
    expect(mergeNormalizedEdit(o, "after\n", "AFTER\n", unloaded(o, PANEL))).toBe(
      o.replace("after", "AFTER"),
    );
  });

  it("a file that holds nothing but such a block keeps it", () => {
    expect(mergeNormalizedEdit(PANEL, "<br />\n", "hi\n", unloaded(PANEL, PANEL))).toBe(
      `hi\n\n${PANEL}`,
    );
  });

  // The editor writes a container it did not touch verbatim (#669), so the
  // baseline can hold source that is not on screen; older spellings did not.
  it.each([
    ["verbatim", `::::card\nbody\n\n${PANEL}::::\n`],
    ["without it", ":::card\nbody\n:::\n"],
  ])("a directive missing inside a container stays when that is edited (%s)", (_, card) => {
    const o = `one\n\n::::card\nbody\n\n${PANEL}::::\n\nend\n`;
    const b = `one\n\n${card}\nend\n`;
    expect(
      mergeNormalizedEdit(o, b, "one\n\n:::card\nBODY\n:::\n\nend\n", unloaded(o, PANEL)),
    ).toBe(`one\n\n:::card\nBODY\n:::\n\n${PANEL}\nend\n`);
    // Removed with everything the user could see of it.
    expect(mergeNormalizedEdit(o, b, "one\n\nend\n", unloaded(o, PANEL))).toBe(
      `one\n\n${PANEL}\nend\n`,
    );
    // Edited elsewhere, or only on its opening line.
    expect(mergeNormalizedEdit(o, b, b.replace("end", "END"), unloaded(o, PANEL))).toBe(
      o.replace("end", "END"),
    );
  });

  it("is written once when the edited container still brings it along", () => {
    const o = `::::card\nbody\n\n${PANEL}::::\n`;
    const n = o.replace("card", "card{#x}");
    expect(mergeNormalizedEdit(o, o, n, unloaded(o, PANEL))).toBe(n);
  });

  it("a directive missing from a list or quote is cut loose from its prefix", () => {
    const o = "> intro\n>\n> :::panel\n> keep me\n> <div>x</div>\n\nend\n";
    const part = ":::panel\n> keep me\n> <div>x</div>";
    // Closed by the end of the quote only, so it gets a fence of its own.
    expect(mergeNormalizedEdit(o, "> intro\n\nend\n", "> INTRO\n\nend\n", unloaded(o, part))).toBe(
      "> INTRO\n\n:::panel\nkeep me\n<div>x</div>\n:::\n\nend\n",
    );
  });

  it("such a directive stays apart from a new last block that would swallow it", () => {
    const o = `| h |\n|---|\n| b |\n${PANEL}`;
    expect(mergeNormalizedEdit(o, "| h |\n| - |\n| b |\n", "<br />\n", unloaded(o, PANEL))).toBe(
      `<br />\n\n${PANEL}`,
    );
  });

  it("a paragraph with a <br>, which the editor drops, is not taken for such a block", () => {
    const o = `first\n\na line<br>two\n\n${PANEL}`;
    const b = "first\n\na linetwo\n";
    const merge = (n: string) => mergeNormalizedEdit(o, b, n, unloaded(o, PANEL));
    expect(merge("FIRST\n\na linetwo\n")).toBe(o.replace("first", "FIRST"));
    expect(merge("first\n\na LINEtwo\n")).toBe(`first\n\na LINEtwo\n\n${PANEL}`);
    expect(merge("first\n")).toBe(`first\n\n${PANEL}`);
  });

  it("with a <br> beside it, the right nested directive is kept", () => {
    const lost = "::::callout\nkeep <b>me</b>\n\n<div>hi</div>\n::::\n";
    const shown = "::::callout\na line<br>two\n::::\n";
    const o = `:::::card\n${lost}\n${shown}\nbody\n:::::\n`;
    const n = `:::::card\n${shown}\nBODY\n:::::\n`;
    for (const b of [o, "::::card\n:::callout\na linetwo\n:::\n\nbody\n::::\n"]) {
      expect(mergeNormalizedEdit(o, b, n, unloaded(o, lost))).toBe(`${n}\n${lost}`);
    }
  });

  it("a byte order mark stays, and does not shift what is kept", () => {
    const o = `\uFEFFfirst\n\n:::::card\n${PANEL}\nbody\n:::::\n`;
    const n = "first\n\n:::::card\nBODY\n:::::\n";
    expect(mergeNormalizedEdit(o, o.slice(1), n, unloaded(o, PANEL))).toBe(`\uFEFF${n}\n${PANEL}`);
    expect(mergeNormalizedEdit("\uFEFF* a\n\nb\n", "- a\n\nb\n", "- a\n\nc\n")).toBe(
      "\uFEFF* a\n\nc\n",
    );
  });

  it("a link definition inside an edited quote or directive stays in the file", () => {
    const quote = "> see this\n>\n> [x]: http://u.v\n\nend\n";
    expect(mergeNormalizedEdit(quote, "> see this\n\nend\n", "> SEE this\n\nend\n")).toBe(
      "> SEE this\n\n[x]: http://u.v\n\nend\n",
    );
    // A directive is written with its reference links as they were.
    const card = ":::card\nsee [t][r]\n:::\n";
    const o = `${card}\n[r]: http://u.v\n`;
    expect(mergeNormalizedEdit(o, card, card.replace("see", "SEE"))).toBe(o.replace("see", "SEE"));
  });

  it("a document too long to compare keeps what the editor never showed", () => {
    const paragraphs = Array.from({ length: 2600 }, (_, i) => `p${i}`).join("\n\n");
    const o = `intro\n\n${PANEL}\n${paragraphs}\n\n[x]: http://u.v\n`;
    const n = `INTRO\n\n${paragraphs}\n`;
    const merged = mergeNormalizedEdit(o, n.replace("INTRO", "intro"), n, unloaded(o, PANEL));
    expect(merged === `${n}\n${PANEL}\n[x]: http://u.v\n`).toBe(true);
  });

  it("text that fits nowhere (the last fallback) goes to the end, not away", () => {
    const rest = "\n:::::card[lab]\n[w][r] x";
    const o = `<details>\n\ny\n\n</details>${rest}\n\n[r]: http://u.v\n:::::\n`;
    const b = `<details>\n\ny\n\n</details>${rest}\n\n\\:::::\n`;
    const n = `<details>\n\ny\n\n**</details>${rest}**\n\n\\:::::\n`;
    expect(mergeNormalizedEdit(o, b, n)).toBe(`${n}\n[r]: http://u.v\n`);
  });

  it("a `---` rule that becomes the first line does not turn into frontmatter", () => {
    const merge = (o: string) => mergeNormalizedEdit(o, "intro\n\n***\n\nend\n", "***\n\nend\n");
    expect(merge("intro\n\n---\n\nend\n")).toBe("***\n\nend\n");
    expect(merge("intro\n\n___\n\nend\n")).toBe("___\n\nend\n");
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
