/**
 * Seeded property test for the WYSIWYG merge (#684), against the REAL editor
 * serializer: random documents, one random edit each, and three questions.
 * Does the merged text load as the document on screen? Is every word sequence
 * the user did not touch there as often as before? Are the line endings kept?
 *
 * `MERGE_FUZZ_RUNS` raises the number of documents, `MERGE_FUZZ_SEED` moves them.
 */
import { Editor, defaultValueCtx, parserCtx, rootCtx, serializerCtx } from "@milkdown/kit/core";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { parseMarkdown } from "../../markdown/parse";
import { directivePlugins } from "../../markdown-editor/directive-nodes";
import { mergeNormalizedEdit } from "./merge";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const RUNS = Number(env?.MERGE_FUZZ_RUNS ?? 400);
const SEED = Number(env?.MERGE_FUZZ_SEED ?? 1);

let editor: Editor;
/** What the editor writes for `markdown` after loading it. */
const roundTrip = (markdown: string): string =>
  editor.action((ctx) => ctx.get(serializerCtx)(ctx.get(parserCtx)(markdown)!));

beforeAll(async () => {
  // Milkdown logs the blocks it cannot load; the generator makes some on purpose.
  vi.spyOn(console, "error").mockImplementation(() => {});
  const root = document.createElement("div");
  document.body.appendChild(root);
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, "");
    })
    .use(commonmark)
    .use(gfm)
    .use(directivePlugins)
    .create();
});

afterAll(async () => {
  await editor.destroy();
  vi.restoreAllMocks();
});

type Random = () => number;
function mulberry32(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Generated {
  source: string;
  eol: string;
  /** Holds syntax whose tree differs by dialect or spelling; only the editor compares it. */
  editorOnly: boolean;
}

function generate(random: Random): Generated {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  let words = 0;
  const seq = (): string => {
    words += 1;
    return `alpha${words} beta${words} gamma${words}`;
  };
  const bullet = pick(["*", "+", "-"]);
  let editorOnly = false;
  const paragraphs: string[] = [];
  const paragraph = (): string => {
    const text = pick([
      () => seq(),
      () => `${seq()}\n${seq()}`,
      () => `${seq()}${pick(["  ", " ", "   "])}\n${seq()}`,
      () => `${seq()} **bold** _it_ \`code\``,
      () => `${seq()} __bold__ *it* <http://x.y> a\\*b`,
    ])();
    paragraphs.push(text);
    return text;
  };
  const list = (): string =>
    Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
      const nested = random() < 0.25 ? `\n  ${pick(["*", "-"])} ${seq()}` : "";
      return `${bullet} ${seq()}${nested}`;
    }).join(pick(["\n", "\n", "\n\n"]));
  const block = (): string =>
    pick([
      paragraph,
      paragraph,
      () => (paragraphs.length > 0 ? pick(paragraphs) : paragraph()),
      () => `${pick(["#", "##", "###"])} ${seq()}`,
      () => `${seq()}\n${pick(["===", "---"])}`,
      list,
      list,
      () => `${pick(["1", "3"])}${pick([".", ")"])} ${seq()}\n4. ${seq()}`,
      () => `- [ ] ${seq()}\n- [x] ${seq()}`,
      () => `| h | ${seq()} |\n|---|:-:|\n| ${seq()} | 1 |`,
      () => `${pick(["```js", "~~~", "```"])}\n${seq()}\n\n  ${seq()}\n`,
      () => `> ${seq()}\n>\n> ${seq()}`,
      () => `> ${seq()}\n${seq()}`,
      () => `    ${seq()}`,
      () => pick(["---", "***", "___"]),
      () => `:::card{title='t'}\n${seq()}\n\n${bullet} ${seq()}\n:::`,
      () => `::metric{label=${pick(['"R"', "'R'"])} value="1"}`,
      () => `<div>${seq()}</div>`,
      () => {
        editorOnly = true;
        words += 1;
        return `${seq()} [ref][r${words}]\n\n[r${words}]: http://u.v`;
      },
      () => {
        editorOnly = true;
        return `:::panel\n<div>raw</div>\n:::`;
      },
      () => {
        editorOnly = true;
        return `::::card\n${seq()}\n\n:::panel\n<div>raw</div>\n:::\n::::`;
      },
      () => {
        editorOnly = true;
        return `${seq()} **a _b_ c**`;
      },
    ])().replace(/^(```|~~~)([\s\S]*)$/, "$1$2$1");

  let source = "";
  if (random() < 0.2) {
    editorOnly = true;
    source = `---\ntitle: ${seq()}\ntags:\n  - q\n---\n`;
  }
  const separators = random() < 0.5 ? ["\n\n"] : ["\n", "\n\n", "\n\n\n\n", "\n  \n", " \n\n"];
  const count = 1 + Math.floor(random() * 8);
  for (let i = 0; i < count; i++) source += (i > 0 ? pick(separators) : "") + block();
  source += pick(["", "\n", "\n", "\n\n", "\n \n"]);

  const eol = pick(["\n", "\r\n", "mixed"]);
  source = source.replace(/\n/g, () => (eol === "mixed" ? pick(["\n", "\r\n"]) : eol));
  // A leading `---` that opens no frontmatter makes the frontmatter dialect read
  // the quote after it as plain text, in the source as well. The editor does not.
  if (source.startsWith("---")) editorOnly = true;
  return { source, eol, editorOnly };
}

const EDITS = ["change", "insert", "delete", "split", "join", "swap", "move"] as const;

/** One edit on the editor's own text; `touched` is the text of the blocks it changed. */
function edit(baseline: string, random: Random): { kind: string; edited: string; touched: string } {
  const kind = EDITS[Math.floor(random() * EDITS.length)]!;
  const blocks = parseMarkdown(baseline).children.map((node) =>
    baseline.slice(node.position!.start.offset, node.position!.end.offset),
  );
  const at = Math.floor(random() * blocks.length);
  const block = blocks[at]!;
  const next = blocks[at + 1];
  let touched = "";
  if (kind === "insert") {
    blocks.splice(at + Math.round(random()), 0, random() < 0.5 ? "new para" : "* new item");
  } else if (kind === "swap" && next !== undefined) {
    blocks.splice(at, 2, next, block);
  } else if (kind === "move") {
    blocks.splice(at, 1);
    blocks.splice(Math.floor(random() * (blocks.length + 1)), 0, block);
  } else if (kind === "delete") {
    touched = block;
    blocks.splice(at, 1);
  } else if (kind === "split") {
    touched = block;
    blocks[at] = block.replace(/ (beta\d+)/, "\n\n$1");
  } else if (kind === "join" && next !== undefined) {
    touched = `${block}\n${next}`;
    blocks.splice(at, 2, `${block} ${next}`);
  } else {
    touched = block;
    blocks[at] = block.replace(/alpha(\d+)/, "CHANGED$1");
  }
  return { kind, edited: roundTrip(blocks.join("\n\n")), touched };
}

const lf = (s: string): string => s.replace(/\r\n?/g, "\n");

/** The parsed tree without what may be respelled. */
const tree = (markdown: string): string =>
  JSON.stringify(parseMarkdown(lf(markdown)), (name, value) =>
    name === "position" || name === "spread" ? undefined : value,
  );

function countSequences(markdown: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [seq] of markdown.matchAll(/alpha(\d+) beta\1 gamma\1\b/g)) {
    counts.set(seq, (counts.get(seq) ?? 0) + 1);
  }
  return counts;
}

test(`merged text = the document on screen, for ${RUNS} random documents and edits`, () => {
  const failures: string[] = [];
  let cases = 0;
  let fallbacks = 0;
  for (let run = 0; run < RUNS; run++) {
    const seed = SEED * 1_000_003 + run;
    const random = mulberry32(seed);
    const { source, eol, editorOnly } = generate(random);
    const baseline = roundTrip(source);
    const { kind, edited, touched } = edit(baseline, random);
    if (edited === baseline) continue;
    // A join can build text the editor itself cannot load; that is not an edit.
    const loaded = countSequences(lf(edited));
    const lostByEditor = [...countSequences(lf(baseline))].some(
      ([seq, count]) => !touched.includes(seq) && loaded.get(seq) !== count,
    );
    if (lostByEditor) continue;
    cases += 1;
    const merged = mergeNormalizedEdit(source, baseline, edited);

    const problems: string[] = [];
    if (lf(roundTrip(merged)) !== lf(roundTrip(edited))) problems.push("loads differently");
    if (!editorOnly && tree(merged) !== tree(edited)) problems.push("parses differently");
    const before = countSequences(lf(source));
    const after = countSequences(lf(merged));
    for (const [seq, count] of before) {
      if (!touched.includes(seq) && after.get(seq) !== count) {
        problems.push(`"${seq}" ${count} -> ${after.get(seq) ?? 0}`);
      }
    }
    // Directives the editor cannot load are not on screen, but stay in the file.
    const panels = (s: string): number => s.split(":::panel").length - 1;
    // Without a blank line before it, one can be part of a raw HTML block on screen.
    if (!touched.includes(":::panel") && panels(merged) !== panels(source)) {
      problems.push(`panels ${panels(source)} -> ${panels(merged)}`);
    }
    if (source.includes("\r\n") && eol === "\r\n" && /(^|[^\r])\n/.test(merged))
      problems.push("lost CRLF");
    if (eol === "\n" && merged.includes("\r")) problems.push("gained CR");
    if (lf(merged) === lf(edited) && lf(source) !== baseline) fallbacks += 1;
    if (problems.length > 0) {
      failures.push(
        `seed ${seed} ${kind}: ${problems.join("; ")}\n${JSON.stringify({ source, baseline, edited, merged }, null, 1)}`,
      );
    }
  }
  if (env?.MERGE_FUZZ_RUNS) {
    console.info(`cases ${cases}, failures ${failures.length}, same as edited ${fallbacks}`);
  }
  expect(cases).toBeGreaterThan(RUNS * 0.8);
  expect(failures.length, failures.slice(0, 8).join("\n\n")).toBe(0);
}, 120_000);
