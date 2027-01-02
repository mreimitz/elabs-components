/**
 * Seeded property test for the WYSIWYG merge (#684), against the REAL editor
 * parser and serializer: random files, one random edit of each loaded document,
 * and three questions. Does the merged text load as the document on screen? Is
 * everything that is NOT on screen still in the file, as often as before? Are
 * the line endings and the byte order mark kept?
 *
 * `MERGE_FUZZ_RUNS` raises the number of documents, `MERGE_FUZZ_SEED` moves them.
 */
import { Editor, defaultValueCtx, parserCtx, rootCtx, serializerCtx } from "@milkdown/kit/core";
import { Fragment, type Node as ProseNode } from "@milkdown/kit/prose/model";
import { canSplit, Transform } from "@milkdown/kit/prose/transform";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { $remark } from "@milkdown/kit/utils";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { parseMarkdown } from "../../markdown/parse";
import { directivePlugins } from "../../markdown-editor/directive-nodes";
import { keepSourceNodePlugins, keepSourceRemarkPlugins } from "../../markdown-editor/kept-source";
import { unloadedSource, unloadedSourcePlugins } from "../../markdown-editor/unloaded-source";
import { joinFrontmatter, splitFrontmatter } from "./frontmatter";
import { mergeNormalizedEdit, splitBom } from "./merge";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const RUNS = Number(env?.MERGE_FUZZ_RUNS ?? 400);
const SEED = Number(env?.MERGE_FUZZ_SEED ?? 1);

/**
 * Makes `:::broken` a block the parser skips. No markdown does that since #688,
 * but the merge has to put back whatever the editor fails to load.
 */
type Mdast = { type: string; name?: string; children?: Mdast[]; value?: string };
const broken = $remark("broken", () => () => (tree) => {
  const walk = (node: Mdast) => {
    node.children = node.children?.map((child) => {
      walk(child);
      if (child.name !== "broken") return child;
      return { ...child, type: "blockquote", children: [{ type: "text", value: "x" }] };
    });
  };
  walk(tree as Mdast);
});

let editor: Editor;
const lf = (s: string): string => s.replace(/\r\n?/g, "\n");
/** The editor keeps the frontmatter out of its document and writes it back in front. */
const cut = (markdown: string) => splitFrontmatter(splitBom(markdown).text);
const load = (markdown: string): ProseNode =>
  editor.action((ctx) => ctx.get(parserCtx)(cut(markdown).body)!);
const write = (doc: ProseNode): string => editor.action((ctx) => ctx.get(serializerCtx)(doc));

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
    .use(keepSourceRemarkPlugins)
    .use(commonmark)
    .use(keepSourceNodePlugins)
    .use(unloadedSourcePlugins)
    .use(gfm)
    .use(directivePlugins)
    .use(broken)
    .create();
});

afterAll(async () => {
  await editor.destroy();
  vi.restoreAllMocks();
});

type ProseJson = { type: string; attrs?: { value?: string }; content?: ProseJson[] };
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
      () => {
        editorOnly = true; // a `<br>` on its own line is an empty paragraph to it
        return `${seq()}${pick(["<br>", " <br /> ", "<br/>\n"])}${seq()}`;
      },
    ])();
    paragraphs.push(text);
    return text;
  };
  const list = (): string =>
    Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
      const nested = random() < 0.25 ? `\n  ${pick(["*", "-"])} ${seq()}` : "";
      return `${bullet} ${seq()}${nested}`;
    }).join(pick(["\n", "\n", "\n\n"]));
  /** The editor skips `broken`: its words are in the file, but not on screen unless a card is around it. */
  const panel = (): string => {
    editorOnly = true;
    return `:::${pick(["broken", "panel"])}\n${seq()}\n<div>raw</div>\n:::`;
  };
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
      () =>
        `${pick(["```js", "~~~", "```", '```js title="x"', "~~~ts {1,3} a`b"])}\n${seq()}\n\n  ${seq()}\n`,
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
        const definition = () => `[u${(words += 1)}]: http://u.v/${seq().replaceAll(" ", "-")}`;
        const lines = [definition(), `${definition()} "t"`].slice(Math.floor(random() * 2));
        return pick([
          () => lines.join("\n"),
          () => `> ${seq()}\n>\n> ${lines.join("\n> ")}`,
          () => `${bullet} ${seq()}\n\n  ${lines.join("\n  ")}`,
          () => `:::card\n${seq()} [see][u${words}]\n:::\n\n${lines.join("\n")}`,
        ])();
      },
      panel,
      () => `::::card\n${seq()}\n\n${panel()}\n::::`,
      () => `::::card\n${panel()}\n\n:::callout\n${paragraph()}\n:::\n\n${seq()}\n::::`,
      () => `> ${seq()}\n>\n${panel().replace(/^/gm, "> ")}`,
      () => `${bullet} ${seq()}\n\n${panel().replace(/^/gm, "  ")}\n${bullet} ${seq()}`,
      () => {
        editorOnly = true;
        words += 1;
        return `> ${seq()}\n>\n> [q${words}]: http://u.v/${seq().replaceAll(" ", "-")}`;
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
  // Text right below a table is a row with missing cells, which the editor fills in.
  if (/^\|.*\|\s*\r?\n(?![|\s])/m.test(source)) editorOnly = true;
  if (random() < 0.1) source = `\uFEFF${source}`;
  return { source, eol, editorOnly };
}

const EDITS = ["change", "insert", "delete", "split", "join", "swap", "move"] as const;

/** One edit of the loaded document, as the user would make it on screen. */
function edit(doc: ProseNode, random: Random): { kind: string; edited: ProseNode } {
  const kind = EDITS[Math.floor(random() * EDITS.length)]!;
  const tr = new Transform(doc);
  const { schema } = doc.type;
  const blocks = [...doc.children];
  const at = Math.floor(random() * blocks.length);
  const textblocks: number[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock && node.content.size > 0) textblocks.push(pos);
  });
  const inText = textblocks[Math.floor(random() * textblocks.length)];
  const rebuild = () => tr.replaceWith(0, doc.content.size, Fragment.from(blocks));
  if (kind === "insert") {
    const added = schema.nodes.paragraph!.create(null, schema.text("new para"));
    blocks.splice(at + Math.round(random()), 0, added);
    rebuild();
  } else if (kind === "swap" && at + 1 < blocks.length) {
    blocks.splice(at, 2, blocks[at + 1]!, blocks[at]!);
    rebuild();
  } else if (kind === "move") {
    const [moved] = blocks.splice(at, 1);
    blocks.splice(Math.floor(random() * (blocks.length + 1)), 0, moved!);
    rebuild();
  } else if (kind === "delete" && blocks.length > 1) {
    blocks.splice(at, 1);
    rebuild();
  } else if (kind === "join") {
    const pos = tr.doc.resolve(0).posAtIndex(at);
    const [before, after] = [blocks[at - 1], blocks[at]!];
    if (before?.isTextblock && after.isTextblock) tr.join(pos);
  } else if (inText !== undefined) {
    const { size } = doc.nodeAt(inText)!.content;
    const pos = inText + 1 + Math.floor(random() * (size + 1));
    if (kind !== "split") tr.insert(pos, schema.text("CHANGED"));
    else if (canSplit(doc, pos)) tr.split(pos);
  }
  return { kind, edited: tr.doc };
}

/** The parsed tree without what may be respelled. */
const tree = (markdown: string): string =>
  JSON.stringify(parseMarkdown(lf(markdown)), (name, value) =>
    name === "position" || name === "spread" ? undefined : value,
  );

/** The lines of every link definition the editor shows. */
function shownDefinitions(markdown: string): Set<string> {
  const lines = new Set<string>();
  load(lf(markdown)).descendants((node) => {
    if (node.type.name !== "brand_link_definition") return;
    for (const line of (node.attrs.value as string).split("\n")) lines.add(line);
  });
  return lines;
}

const onlyDefinition = (node?: ProseJson) =>
  node?.content?.length === 1 && node.content[0]!.type === "brand_link_definition"
    ? node.content[0]!.attrs
    : undefined;

/**
 * The loaded document without what the editor may respell, `**a _b_**` included.
 * `definitions` leaves out any other definition: one whose last link was edited is
 * still in the file, so it is on screen the next time the file is opened. A blank
 * line between two definitions counts as spelling.
 */
function screen(markdown: string, definitions?: Set<string>): string {
  const doc = load(write(load(lf(markdown)))).toJSON() as ProseJson;
  const prune = (node: ProseJson): boolean => {
    if (node.type === "brand_link_definition" && definitions) {
      const lines = node.attrs!.value!.split("\n").filter((line) => definitions.has(line));
      node.attrs!.value = lines.join("\n");
      return lines.length > 0;
    }
    const before = node.content?.length ?? 0;
    node.content = node.content?.filter(prune).reduce<ProseJson[]>((kept, child) => {
      const [above, below] = [onlyDefinition(kept.at(-1)), onlyDefinition(child)];
      if (above && below) above.value = `${above.value}\n${below.value}`;
      else kept.push(child);
      return kept;
    }, []);
    return before === 0 || node.content!.length > 0;
  };
  prune(doc);
  return (
    cut(lf(markdown)).frontmatter.trimEnd() +
    JSON.stringify(doc, (name, value) =>
      name === "source" || name === "spread" ? undefined : value,
    )
  );
}

/** How often each word is in the file without being on screen. */
function hiddenWords(markdown: string): Map<string, number> {
  const counts = new Map<string, number>();
  const count = (text: string, step: number) => {
    for (const [word] of text.matchAll(/(?:alpha|beta|gamma)\d+/g)) {
      counts.set(word, (counts.get(word) ?? 0) + step);
    }
  };
  count(markdown, 1);
  count(screen(markdown), -1);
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
    const doc = load(source);
    const unloaded = editor.action((ctx) => ctx.get(unloadedSource.key));
    const save = (node: ProseNode) => joinFrontmatter(lf(cut(source).frontmatter), write(node));
    const baseline = save(doc);
    const { kind, edited: editedDoc } = edit(doc, random);
    const edited = save(editedDoc);
    if (edited === baseline) continue;
    cases += 1;
    const merged = mergeNormalizedEdit(source, baseline, edited, unloaded);

    const problems: string[] = [];
    const shown = shownDefinitions(source);
    if (screen(merged, shown) !== screen(edited, shown)) problems.push("loads differently");
    if (!editorOnly && tree(merged) !== tree(edited)) problems.push("parses differently");
    const before = hiddenWords(source);
    const after = hiddenWords(merged);
    // An edit can hide text itself: a definition that was part of raw HTML, say.
    const byEdit = hiddenWords(edited);
    for (const word of new Set([...before.keys(), ...after.keys()])) {
      const [was, is] = [before.get(word) ?? 0, after.get(word) ?? 0];
      const edits = byEdit.get(word) ?? 0;
      // Below zero: on screen twice, as a URL typed into a heading is (link and text).
      if (is < was + Math.min(0, edits) || is > Math.max(was, edits)) {
        problems.push(`hidden "${word}" ${was} -> ${is}`);
      }
    }
    if (source.startsWith("\uFEFF") !== merged.startsWith("\uFEFF")) problems.push("lost BOM");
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
  expect(cases).toBeGreaterThan(RUNS * 0.7);
  expect(failures.length, failures.slice(0, 8).join("\n\n")).toBe(0);
}, 120_000);

test("a directive shown as its source text stays deleted when the user deletes it (#688)", () => {
  const source = "body\n\n::::card\nkeep me\n\n:::broken\nhidden\n:::\n::::\n";
  const doc = load(source);
  const unloaded = editor.action((ctx) => ctx.get(unloadedSource.key));
  expect(doc.textBetween(0, doc.content.size)).toContain("body");
  expect(screen(source)).toContain("hidden");
  expect(mergeNormalizedEdit(source, write(doc), "body\n", unloaded)).toBe("body\n");
});
