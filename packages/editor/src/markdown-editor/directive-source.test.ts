import { defaultValueCtx, Editor, parserCtx, serializerCtx } from "@milkdown/kit/core";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { Transform } from "@milkdown/kit/prose/transform";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { customDirectiveNames, directivePlugins } from "./directive-nodes";

// `panel` has a view, so its `[label]` is an attribute; every other name's is a paragraph.
let editor: Editor;
beforeAll(async () => {
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(defaultValueCtx, "");
      ctx.set(customDirectiveNames.key, new Set(["panel"]));
    })
    .use(commonmark)
    .use(directivePlugins)
    .create();
});
afterAll(() => editor.destroy());

const load = (markdown: string) =>
  editor.action((ctx) => ctx.get(parserCtx)(markdown)) as ProseNode;
const save = (doc: ProseNode) => editor.action((ctx) => ctx.get(serializerCtx)(doc));

/** What the reader sees: block structure, directive settings and text. */
function shape(node: ProseNode): unknown {
  if (node.isTextblock) {
    // Raw HTML shows as its source; typing beside it may turn one piece into several.
    const html = (leaf: ProseNode) => (leaf.type.name === "html" ? leaf.attrs.value : " ");
    const text = node.textBetween(0, node.content.size, undefined, html);
    return [node.type.name, text.replace(/\s+/g, " ")];
  }
  const { name, attributes, label } = node.attrs;
  // Sorted: the order of the settings has no meaning.
  const settings = () => Object.entries(attributes as Record<string, string>).sort();
  const directive = node.type.name.startsWith("brand_") ? [name, label, settings()] : [];
  return [node.type.name, ...directive, ...node.children.map(shape)];
}

/** `doc` with `text` added at the end of the first text block that reads `at`. */
function type(doc: ProseNode, at: string, text: string): ProseNode {
  const tr = new Transform(doc);
  doc.descendants((node, pos) => {
    if (!tr.docChanged && node.isTextblock && node.textContent === at) {
      tr.insert(pos + 1 + node.content.size, doc.type.schema.text(text));
    }
  });
  expect(tr.docChanged).toBe(true);
  return tr.doc;
}

const NESTED = [
  ":::::card[Lab]{title='x'}",
  "outer",
  "",
  "::::card{title='y'}",
  "inner",
  "::::",
  "",
  "after",
  ":::::",
];

describe("#669 — the outer fence is longer than any inside it", () => {
  test("a labelled container whose body was edited", () => {
    const doc = type(load(`${NESTED.join("\n")}\n`), "outer", "s");
    const saved = save(doc);
    expect(saved).toBe(
      ":::::card{title=\"x\"}\nLab\n\nouters\n\n::::card{title='y'}\ninner\n::::\n\nafter\n:::::\n",
    );
    expect(shape(load(saved))).toEqual(shape(doc));
  });

  test("the same one in a quote, untouched", () => {
    const doc = load(`${NESTED.map((line) => `> ${line}`.trimEnd()).join("\n")}\n`);
    expect(shape(load(save(doc)))).toEqual(shape(doc));
  });

  test("a code block holding `:::` in a labelled card", () => {
    const doc = type(load("::::card[Lab]\nouter\n\n```\n:::\n```\n\nafter\n::::\n"), "outer", "s");
    expect(shape(load(save(doc)))).toEqual(shape(doc));
  });
});

test("#669 — an unclosed container only gains its closing line", () => {
  const body = ":::panel{title='x'}\n+ a\n+ b\n\n\ntext";
  expect(save(type(load(`# Title\n\n${body}\n`), "Title", "s"))).toBe(`# Titles\n\n${body}\n:::\n`);
});

test("#669 — a CRLF document is saved with one kind of line ending", () => {
  const markdown = "# Title\n\n:::panel{title='x'}\n+ a\n+ b\n:::\n\n::kpi{a='1'}\n";
  expect(save(load(markdown.replaceAll("\n", "\r\n")))).toBe(markdown);
});

describe("#688 — editing a container that holds raw HTML", () => {
  test.each([
    ["HTML", "::::card\nouter\n\n<div>\n  hi\n</div>\n\n<!-- c -->\n::::\n"],
    ["HTML holding a fence", "::::card\nouter\n\n<pre>\n:::\n</pre>\n::::\n"],
    ["in a quote", "> :::card\n> outer\n>\n> <div>\n> hi\n> </div>\n> :::\n"],
  ])("keeps it: %s", (_name, markdown) => {
    const doc = type(load(markdown), "outer", "s");
    const saved = save(doc);
    expect(saved).toBe(markdown.replace("outer", "outers"));
    expect(shape(load(saved))).toEqual(shape(doc));
  });

  test("an empty paragraph in a container is still there after a save", () => {
    const { schema } = load("").type;
    const paragraph = schema.nodes.paragraph!;
    const body = [
      paragraph.create(null, schema.text("a")),
      paragraph.create(),
      paragraph.create(null, schema.text("b")),
    ];
    const card = schema.nodes.brand_container_directive!.create({ name: "card" }, body);
    const doc = schema.topNodeType.create(null, [card, body[0]!]);
    expect(shape(load(save(doc)))).toEqual(shape(doc));
  });
});

// ---------------------------------------------------------------------------
// Random nested documents, one edit each: the saved text must load as the
// document on screen. Seeded, so a failure repeats.
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomTools(seed: number) {
  const random = mulberry32(seed);
  const int = (n: number) => Math.floor(random() * n);
  const pick = <T>(items: readonly T[]): T => items[int(items.length)]!;
  let words = 0;
  const word = () => `w${++words}`;

  const container = (depth: number, unclosed = false): string[] => {
    const body = blocks(depth - 1);
    const inner = Math.max(2, ...body.map((l) => /^[ >*]*(:{3,})/.exec(l)?.[1]!.length ?? 0));
    const fence = ":".repeat(inner + 1 + int(2));
    const label = pick(["", "", `[${word()}]`]);
    const attributes = pick(["", "{title='x'}", "{b=2   a='1'}", '{a="1" .wide #k}']);
    const head = `${fence}${pick(["panel", "card", "mystery"])}${label}${attributes}`;
    return [head, ...body, ...(unclosed ? [] : [fence])];
  };
  const block = (depth: number): string[] => {
    const kind = int(depth > 0 ? 11 : 7);
    if (kind === 0) return [`## ${word()}`];
    if (kind === 1) return ["```", word(), pick([":::", "::::", "text"]), "```"];
    if (kind === 2) return [`::kpi${pick(["", `[${word()}]`])}{v='${int(9)}'}`];
    if (kind <= 4) return [`${word()} ${word()}`];
    if (kind <= 6) {
      return pick([
        [`<div>${word()}</div>`],
        ["<div>", `  <b>${word()}</b>`, "</div>"],
        ["<table>", `<tr><td>${word()}</td></tr>`, "</table>"],
        [`<div class="${word()}">`],
        [`<!-- ${word()} -->`],
      ]);
    }
    if (kind === 7) return blocks(depth - 1).map((line) => (line ? `> ${line}` : ">"));
    if (kind === 8) {
      return [`* ${word()}`, "", ...blocks(depth - 1).map((line) => (line ? `  ${line}` : ""))];
    }
    return container(depth);
  };
  const blocks = (depth: number): string[] =>
    // A paragraph after each block keeps two lists or quotes from merging.
    Array.from({ length: 1 + int(2) }, () => [...block(depth), "", word(), ""])
      .flat()
      .slice(0, -1);

  const document = () =>
    [...blocks(3), ...(int(3) === 0 ? ["", ...container(2, true)] : []), ""].join("\n");

  /** Type a letter, change a directive's settings, or put a block in a new container. */
  const edit = (doc: ProseNode): ProseNode => {
    const tr = new Transform(doc);
    const { schema } = doc.type;
    const card = schema.nodes.brand_container_directive!;
    const edits: (() => void)[][] = [[], [], []];
    doc.descendants((node, pos, parent, index) => {
      if (node.isTextblock) {
        // Not before HTML of several lines: markdown then reads its last line as a
        // block of its own, in or out of a directive. No text is lost.
        const splits =
          node.firstChild?.type.name === "html" && /\n/.test(node.firstChild.attrs.value);
        const at = pos + 1 + (pick([0, 1]) === 0 && !splits ? 0 : node.content.size);
        edits[0]!.push(() => tr.insert(at, schema.text("x")));
      }
      if (node.type.name.startsWith("brand_")) {
        edits[1]!.push(() => tr.setNodeAttribute(pos, "attributes", { new: "1" }));
      }
      if (node.isBlock && parent?.canReplaceWith(index, index + 1, card)) {
        const wrapped = card.create({ name: "card" }, node);
        edits[2]!.push(() => tr.replaceWith(pos, pos + node.nodeSize, wrapped));
      }
    });
    pick(pick(edits.filter((list) => list.length > 0)))();
    return tr.doc;
  };
  return { document, edit };
}

test("#669 — random documents load as they were on screen after a save", () => {
  const failures: { seed: number; markdown: string; saved: string }[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const { document, edit } = randomTools(seed);
    const markdown = document();
    const doc = load(markdown);
    for (const next of [doc, edit(doc), edit(doc), edit(doc)]) {
      const saved = save(next);
      if (JSON.stringify(shape(load(saved))) !== JSON.stringify(shape(next))) {
        failures.push({ seed, markdown, saved });
      }
    }
  }
  expect(failures.slice(0, 2), `${failures.length} of 800 saves failed`).toEqual([]);
}, 30_000);
