/**
 * Carries markdown the commonmark preset has no place for through the editor, so
 * it is written back as it was (#697): the text after a fence's language, an
 * inline `<br>`, and a link definition that no link on screen stands for.
 *
 * The preset removes the last two from the parsed tree before the document is
 * built. So they are put into nodes it does not know first: a `<br>` is shown as a
 * line break, a definition as its source text. None of it becomes live HTML.
 */
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { codeBlockSchema } from "@milkdown/kit/preset/commonmark";
import { $node, $remark } from "@milkdown/kit/utils";

import type { Processor } from "unified";

import { inlinedDefinitions, looseLines } from "../lib/markdown/definitions";

interface Mdast {
  type: string;
  value?: string;
  identifier?: string;
  children?: Mdast[];
  position?: {
    start: { line: number; column: number; offset?: number };
    end: { line: number; offset?: number };
  };
}

const BREAK = /^<br\s*\/?>$/i;
const BREAK_NODE = "keptBreak";
const DEFINITION_NODE = "keptDefinition";

/**
 * A `<br>` with nothing beside it is how an empty paragraph or table cell is
 * saved. The preset turns it back into one, so it stays as it is.
 */
const BLOCKS = new Set([
  "root",
  "blockquote",
  "listItem",
  "footnoteDefinition",
  "containerDirective",
]);
function isInlineBreak(node: Mdast, parent: Mdast): boolean {
  if (node.type !== "html" || !BREAK.test(node.value ?? "")) return false;
  if (BLOCKS.has(parent.type)) return false;
  const holdsText = parent.type === "paragraph" || parent.type === "tableCell";
  return !holdsText || parent.children!.length > 1;
}

/**
 * Definitions on consecutive lines stay on consecutive lines: one node. It stands in
 * a paragraph, so the caret fits beside it; a block that is selected as a whole would
 * be replaced by the first key typed at the start of a document.
 */
function definitionParagraph(run: Mdast[], markdown: string): Mdast {
  const start = run[0]!.position!.start;
  const end = run.at(-1)!.position!.end;
  const lines = looseLines(markdown, start.offset!, end.offset!, start.column);
  // The serializer writes `\n`, so a kept part does too.
  const value = lines.join("").replace(/\r\n?/g, "\n");
  const position = { start, end };
  return { type: "paragraph", position, children: [{ type: DEFINITION_NODE, value, position }] };
}

function keepInTree(tree: Mdast, markdown: string): void {
  const inlined = inlinedDefinitions(tree);
  const walk = (node: Mdast): void => {
    if (!node.children) return;
    const children: Mdast[] = [];
    let run: Mdast[] = [];
    const endRun = (): void => {
      if (run.length > 0) children.push(definitionParagraph(run, markdown));
      run = [];
    };
    for (const child of node.children) {
      const keep = child.type === "definition" && !inlined.has(child) && child.position;
      const last = run.at(-1)?.position!.end.line;
      if (!keep || (last !== undefined && child.position!.start.line !== last + 1)) endRun();
      if (keep) run.push(child);
      // The definition itself stays too: the preset resolves links with it, then
      // removes it.
      children.push(isInlineBreak(child, node) ? { ...child, type: BREAK_NODE } : child);
      walk(child);
    }
    endRun();
    node.children = children;
  };
  walk(tree);
}

interface ToMarkdownState {
  enter: (construct: string) => () => void;
  containerPhrasing: (node: Mdast, info: unknown) => string;
}

/** A definition only works on lines of its own: text beside it gets its own paragraph. */
function writeParagraph(node: Mdast, _: unknown, state: ToMarkdownState, info: unknown): string {
  const parts: Mdast[][] = [[]];
  for (const child of node.children ?? []) {
    if (child.type === DEFINITION_NODE) parts.push([child], []);
    else parts.at(-1)!.push(child);
  }
  const exits = [state.enter("paragraph"), state.enter("phrasing")];
  const written = parts
    .filter((children) => children.length > 0)
    .map((children) => state.containerPhrasing({ ...node, children }, info));
  exits.reverse().forEach((exit) => exit());
  return written.join("\n\n");
}

function remarkKeepSource(this: Processor) {
  const data = this.data() as Record<string, unknown[] | undefined>;
  (data.toMarkdownExtensions ??= []).push({
    handlers: { paragraph: writeParagraph, [DEFINITION_NODE]: (node: Mdast) => node.value ?? "" },
  });
  return (tree: unknown, file: { value?: unknown }) =>
    keepInTree(tree as Mdast, String(file.value ?? ""));
}

const keepSourceRemark = $remark("brandKeepSource", () => remarkKeepSource);

const definitions = $node("brand_link_definition", () => ({
  inline: true,
  atom: true,
  group: "inline",
  attrs: { value: { default: "", validate: "string" } },
  parseDOM: [
    {
      tag: 'span[data-type="link-definition"]',
      getAttrs: (dom: HTMLElement) => ({ value: dom.dataset.value ?? "" }),
    },
  ],
  toDOM: ({ attrs: { value } }) => [
    "span",
    { "data-type": "link-definition", "data-value": value },
    value,
  ],
  parseMarkdown: {
    match: ({ type }) => type === DEFINITION_NODE,
    runner: (state, node, type) => {
      state.addNode(type, { value: node.value as string });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "brand_link_definition",
    runner: (state, node) => {
      state.addNode(DEFINITION_NODE, undefined, node.attrs.value as string);
    },
  },
}));

const htmlBreak = $node("brand_html_break", () => ({
  inline: true,
  group: "inline",
  // Like a hard break: an invisible node must not be selected and typed over.
  selectable: false,
  attrs: { value: { default: "<br>", validate: "string" } },
  leafText: () => "\n",
  parseDOM: [
    {
      tag: 'br[data-type="html-break"]',
      // Before the preset's rule for any `br`.
      priority: 60,
      getAttrs: (dom: HTMLElement) => {
        const value = dom.dataset.value ?? "";
        return BREAK.test(value) && { value };
      },
    },
  ],
  toDOM: (node) => ["br", { "data-type": "html-break", "data-value": node.attrs.value }],
  parseMarkdown: {
    match: ({ type }) => type === BREAK_NODE,
    runner: (state, node, type) => {
      state.addNode(type, { value: node.value as string });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "brand_html_break",
    runner: (state, node) => {
      state.addNode("html", undefined, node.attrs.value as string);
    },
  },
}));

/** The preset's code block, with the text after the language (` ```js title="x" `). */
const codeBlockWithMeta = codeBlockSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, meta: { default: "", validate: "string" } },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (dom: HTMLElement) => ({
          language: dom.dataset.language ?? "",
          meta: dom.dataset.meta ?? "",
        }),
      },
    ],
    toDOM: (node) => {
      const [tag, attrs, ...content] = base.toDOM!(node) as unknown as [string, object];
      const meta = node.attrs.meta as string;
      return [tag, { ...attrs, ...(meta && { "data-meta": meta }) }, ...content];
    },
    parseMarkdown: {
      ...base.parseMarkdown,
      runner: (state, node, type) => {
        state.openNode(type, { language: node.lang ?? "", meta: node.meta ?? "" });
        if (node.value) state.addText(node.value as string);
        state.closeNode();
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner: (state, node) => {
        const { language, meta } = node.attrs as { language: string; meta: string };
        state.addNode("code", undefined, node.textContent, {
          lang: language,
          ...(meta && { meta }),
        });
      },
    },
  };
});

/** Use BEFORE the `commonmark` preset, whose own tree plugins would drop the text. */
export const keepSourceRemarkPlugins: MilkdownPlugin[] = [keepSourceRemark].flat();

/** Use AFTER the `commonmark` preset, whose code block this replaces. */
export const keepSourceNodePlugins: MilkdownPlugin[] = [
  htmlBreak,
  definitions,
  codeBlockWithMeta,
].flat();
