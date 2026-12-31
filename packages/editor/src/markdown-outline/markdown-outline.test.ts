import { describe, expect, it } from "vitest";

import { parseMarkdownOutline } from "./markdown-outline";

const DOC = `---
title: Plan
---
# Reporting migration plan

Intro text.

## Phase overview

\`\`\`md
# not a heading (fenced)
\`\`\`

### Discovery & *catalog*

## Phase overview
`;

describe("parseMarkdownOutline", () => {
  it("extracts headings with levels and stripped-source lines", () => {
    const items = parseMarkdownOutline(DOC);
    expect(items.map((i) => [i.level, i.text])).toEqual([
      [1, "Reporting migration plan"],
      [2, "Phase overview"],
      [3, "Discovery & catalog"],
      [2, "Phase overview"],
    ]);
    // Line 1 of the STRIPPED body is the H1 (frontmatter removed).
    expect(items[0]!.line).toBe(1);
  });

  it("skips headings inside fenced code blocks", () => {
    expect(parseMarkdownOutline(DOC).some((i) => i.text.includes("not a heading"))).toBe(false);
  });

  it("dedupes repeated slugs", () => {
    const ids = parseMarkdownOutline(DOC).map((i) => i.id);
    expect(ids).toContain("phase-overview");
    expect(ids).toContain("phase-overview-1");
  });

  it("returns [] for heading-free documents", () => {
    expect(parseMarkdownOutline("just text\n\nmore text")).toEqual([]);
  });

  it("#671 — `{#id}` is the heading's id, not its text", () => {
    expect(parseMarkdownOutline("## Costs {#budget}\n\n## *Big* plan ## \n")).toEqual([
      { id: "budget", text: "Costs", level: 2, line: 1 },
      { id: "big-plan", text: "Big plan", level: 2, line: 3 },
    ]);
    expect(parseMarkdownOutline("## Costs {#my_id} ##")[0]).toMatchObject({
      id: "my_id",
      text: "Costs",
    });
  });

  it("#671 — `{#id}` in a code span or fence is left alone", () => {
    const doc = "## Use `{#x}`\n\n````md\n```\n## A {#real}\n```\n````\n\n## B {#real}\n";
    expect(parseMarkdownOutline(doc).map((i) => [i.id, i.text])).toEqual([
      ["use-x", "Use {#x}"],
      ["real", "B"],
    ]);
  });

  it("#671 — reads a file with Windows line endings the same way", () => {
    const doc = "# A\n\n```sh\n# not a heading\n```\n\n## B {#b_id}\n\n## C ##\n";
    const crlf = parseMarkdownOutline(doc.replaceAll("\n", "\r\n"));
    expect(crlf.map((i) => [i.id, i.text])).toEqual([
      ["a", "A"],
      ["b_id", "B"],
      ["c", "C"],
    ]);
    expect(crlf).toEqual(parseMarkdownOutline(doc));
  });
});
