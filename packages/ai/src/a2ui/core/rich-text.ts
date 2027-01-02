/**
 * rich-text.ts — the text of a stored page (#642): `site-markdown-1`, a small closed subset of
 * Markdown. Paragraphs, `*emphasis*`, `**strong**`, lists of one level, and links whose
 * destination is a link target (`link.ts`). Anything else that reads like markup is refused,
 * and a backslash before a character makes it plain text.
 *
 * One parser serves the validator and every renderer, so what is checked is what is drawn. Its
 * result has no field for markup or an address: HTML can only be text in it, and a link only an
 * `A2uiLinkTarget`. No React and no dependency, and the time it takes is linear in the text.
 */
import {
  A2UI_VISIBLE_TEXT_PATTERN,
  type A2uiLinkTarget,
  isA2uiLinkTarget,
  TARGET_PATTERNS,
} from "./link";
import type { A2uiPropSchema } from "./spec";

/** The name of the subset, as a tree states it. Another set of rules gets another name. */
export const A2UI_RICH_TEXT_SUBSET = "site-markdown-1";

export type A2uiRichTextInline =
  | string
  | { type: "em" | "strong"; children: A2uiRichTextInline[] }
  /** The text of a link is plain, like the `label` of a `SiteLink`. */
  | { type: "link"; to: A2uiLinkTarget; label: string };

export type A2uiRichTextBlock =
  | { type: "paragraph"; children: A2uiRichTextInline[] }
  /** `start`: the number of the first item of an ordered list. */
  | { type: "list"; ordered: boolean; start: number; items: A2uiRichTextInline[][] };

export interface A2uiRichText {
  /** Safe to draw even with `problems`: what was refused is in here as the text it was. */
  blocks: A2uiRichTextBlock[];
  /** Why the text is not in the subset, each reason once. Empty: it is. */
  problems: string[];
}

// ---------------------------------------------------------------------------
// What the subset refuses. The parser and the published pattern are made of the same parts.
// ---------------------------------------------------------------------------

const LINE_END = "(?:[\\r\\n]|$)";
const MARKER = "(?:[\\-*+]|[0-9]{1,9}[.)])";

/** At the start of a line: a regular expression, and what to say. */
const REFUSED_LINES: [string, string][] = [
  [`[ \\t]*#{1,6}(?:[ \\t]|${LINE_END})`, "a heading is not allowed in text; use a Heading block"],
  ["[ \\t]*>", 'a quote is not allowed; write \\> for the character ">"'],
  [`[ \\t]*(?:-{3,}|\\*{3,}|_{3,}|={3,})[ \\t]*${LINE_END}`, "a dividing line is not allowed"],
  ["[ \\t]*\\[[^\\]\\r\\n]*\\]:", "a link definition is not allowed; write [text](page:<id>)"],
  [
    `(?: {2}|\\t| \\t)[ \\t]*${MARKER}[ \\t]`,
    "a list inside a list is not allowed; start an item at the beginning of its line",
  ],
];
const LINE_RULES = REFUSED_LINES.map(([source, why]) => ({ test: new RegExp(`^${source}`), why }));

/** After a `<`: the start of a tag, a comment, a declaration or an autolink. */
const TAG_START = "[A-Za-z/!?]";
const NO_HTML = 'HTML and <address> links are not allowed; write \\< for the character "<"';
const NO_IMAGE = "an image is not allowed in text; use an Image block";
const NO_CODE = 'code is not allowed; write \\` for the character "`"';
const NO_LINK =
  "a link goes to page:<id>, page:<id>#<anchor>, asset:<id>, https://… or mailto:<address>, " +
  "without a title, spaces or parentheses; write \\] for text in brackets before a parenthesis";
const NO_LABEL = "the text of a link is plain and may not be blank; put emphasis around the link";
const NO_TEXT = "needs text a reader can see";

/** ASCII punctuation: what a backslash makes plain, as in Markdown. */
const PUNCTUATION = "[!-\\/:-@\\[-`\\{-~]";

const bare = (pattern: string) => pattern.slice(1, -1);
const { path, anchor, external, mailto } = TARGET_PATTERNS;
const DESTINATION = [
  `page:${bare(path)}(?:#${bare(anchor)})?`,
  `asset:${bare(path)}`,
  bare(external),
  `mailto:${bare(mailto)}`,
].join("|");

const LINE_START = `(?!${REFUSED_LINES.map(([source]) => source).join("|")})`;

/**
 * The subset as one regular expression, for JSON Schema. Its alternatives start with different
 * characters, so it never tries a text twice.
 *
 * The parser is a little stricter, as an expression cannot parse: a link text with emphasis in
 * it or without a visible character, text that is nothing but markup, and an address that is
 * too long or that a URL parser refuses. It never takes a text that this refuses.
 */
const PATTERN =
  `^(?=[\\s\\S]*?${A2UI_VISIBLE_TEXT_PATTERN})${LINE_START}(?:` +
  [
    "[^<\\\\\\]!`\\r\\n]",
    `[\\r\\n]${LINE_START}`,
    `\\\\${PUNCTUATION}`,
    `\\\\(?!${PUNCTUATION})`,
    `<(?!${TAG_START})`,
    "!(?!\\[)",
    "\\](?!\\()",
    `\\]\\((?:${DESTINATION})\\)`,
  ].join("|") +
  ")*$";

/** The schema of a prop that takes rich text, also for a host's own type. Add a `maxLength`. */
export const A2UI_RICH_TEXT_SCHEMA: A2uiPropSchema = {
  type: "text",
  format: A2UI_RICH_TEXT_SUBSET,
  pattern: PATTERN,
  description:
    "Paragraphs with a blank line between them, *emphasis*, **strong**, lists with - or 1. and links: [text](page:<id>), [text](page:<id>#<anchor>), [text](asset:<id>), [text](https://…), [text](mailto:<address>). No other markup and no HTML.",
};

// ---------------------------------------------------------------------------
// The parser
// ---------------------------------------------------------------------------

const VISIBLE = new RegExp(A2UI_VISIBLE_TEXT_PATTERN, "u");
const TAG = new RegExp(TAG_START);
const ESCAPED = new RegExp(PUNCTUATION);
const SPACE = /\s/;
const MARK = /[\p{P}\p{S}]/u;
const ITEM = new RegExp(`^[ \\t]*(?:[\\-*+]|([0-9]{1,9})[.)])[ \\t]+(.*)$`);

type Report = (problem: string) => void;

/** The target a link destination names, or null: nothing but a target becomes a link. */
function readDestination(text: string): A2uiLinkTarget | null {
  const colon = text.indexOf(":");
  const [kind, rest] = [text.slice(0, colon), text.slice(colon + 1)];
  let to: unknown;
  if (kind === "page") {
    const hash = rest.indexOf("#");
    to = hash < 0 ? { page: rest } : { page: rest.slice(0, hash), anchor: rest.slice(hash + 1) };
  } else if (kind === "asset") to = { asset: rest };
  else if (kind === "mailto") to = { mailto: rest };
  else to = { external: text };
  return isA2uiLinkTarget(to) ? to : null;
}

/** What stands in the parentheses that open at `from`, and where they end. */
function destinationAt(text: string, from: number): { to: A2uiLinkTarget; end: number } | null {
  let end = from + 1;
  while (end < text.length && !/[()\s]/.test(text[end]!)) end++;
  if (text[end] !== ")") return null;
  const to = readDestination(text.slice(from + 1, end));
  return to && { to, end: end + 1 };
}

/** The bracket that closes the one at `from`; -1 when another one opens first, or none closes. */
function closingBracket(text: string, from: number): number {
  for (let i = from + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "[") return -1;
    else if (text[i] === "]") return i;
  }
  return -1;
}

/** An open `*`, `**`, `_` or `__`, and what came after it. */
interface Span {
  marker: string;
  children: A2uiRichTextInline[];
  /** Opened by the same run of three as the span around it: either one may close first. */
  twin?: boolean;
}

/**
 * The inline nodes of one paragraph or item. At most one emphasis and one strong span are open
 * at a time, whatever the text holds, so nesting is bounded and no character is moved more than
 * twice.
 */
function parseInline(text: string, report: Report): A2uiRichTextInline[] {
  const root: A2uiRichTextInline[] = [];
  const open: Span[] = [];
  let plain = "";

  const add = (into: A2uiRichTextInline[], node: A2uiRichTextInline) => {
    const last = into.at(-1);
    if (typeof node === "string" && typeof last === "string") into[into.length - 1] = last + node;
    else if (node !== "") into.push(node);
  };
  const around = (index: number) => open[index - 1]?.children ?? root;
  const flush = () => {
    add(around(open.length), plain);
    plain = "";
  };
  /** The span at `index` never closed: its marker is text, and its content moves out. */
  const unwrap = (index: number) => {
    const [span] = open.splice(index, 1);
    add(around(index), span!.marker);
    for (const child of span!.children) add(around(index), child);
  };
  const find = (test: (marker: string) => boolean) => {
    for (let i = open.length - 1; i >= 0; i--) if (test(open[i]!.marker)) return i;
    return -1;
  };

  /** Closes what the run `marks` can close; returns how many of its characters are left. */
  const close = (marks: string): number => {
    let left = marks.length;
    while (left) {
      const index = find((m) => m[0] === marks[0] && m.length <= left);
      if (index < 0) break;
      const inner = open[index + 1];
      if (inner?.twin && !open[index]!.children.length) {
        [inner.marker, open[index]!.marker] = [open[index]!.marker, inner.marker];
        inner.twin = false;
        continue;
      }
      while (open.length > index + 1) unwrap(open.length - 1);
      const { marker, children } = open.pop()!;
      add(around(open.length), { type: marker.length === 1 ? "em" : "strong", children });
      left -= marker.length;
    }
    return left;
  };
  const start = (marker: string, twin = false) => {
    const same = find((m) => m.length === marker.length);
    if (same >= 0) unwrap(same);
    open.push({ marker, children: [], twin });
  };

  /** A run of `*` or `_` from `i`: opens, closes or is text, by what stands on both sides. */
  const run = (i: number): number => {
    let end = i + 1;
    while (text[end] === text[i]) end++;
    const marks = text.slice(i, end);
    const [before, after] = [text[i - 1] ?? " ", text[end] ?? " "];
    const opens =
      !SPACE.test(after) && (!MARK.test(after) || SPACE.test(before) || MARK.test(before));
    const closes =
      !SPACE.test(before) && (!MARK.test(before) || SPACE.test(after) || MARK.test(after));
    // An underscore inside a word is part of it: `snake_case`.
    const inWord = marks[0] === "_" && opens && closes;
    if (marks.length > 3) {
      plain += marks;
      return end;
    }
    flush();
    let left = closes && (!inWord || MARK.test(after)) ? close(marks) : marks.length;
    if (left && opens && (!inWord || MARK.test(before))) {
      if (left !== 2) start(marks[0]!);
      if (left !== 1) start(marks.slice(0, 2), left === 3);
      left = 0;
    }
    plain += marks.slice(0, left);
    return end;
  };

  for (let i = 0; i < text.length; ) {
    const [char, next = ""] = [text[i]!, text[i + 1]];
    if (char === "\\" && ESCAPED.test(next)) {
      plain += next;
      i += 2;
      continue;
    }
    if (char === "*" || char === "_") {
      i = run(i);
      continue;
    }
    if (char === "[") {
      const closing = closingBracket(text, i);
      const link =
        closing > 0 && text[closing + 1] === "(" ? destinationAt(text, closing + 1) : null;
      if (link) {
        const [label = "", more] = parseInline(text.slice(i + 1, closing), report);
        if (typeof label === "string" && more === undefined && VISIBLE.test(label)) {
          flush();
          add(around(open.length), { type: "link", to: link.to, label: label.trim() });
          i = link.end;
          continue;
        }
        report(NO_LABEL);
      }
    } else if (char === "]" && next === "(") {
      if (!destinationAt(text, i + 1)) report(NO_LINK);
    } else if (char === "!" && next === "[") {
      // Both characters, so that what follows does not become a link to the image.
      report(NO_IMAGE);
      plain += "![";
      i += 2;
      continue;
    } else if (char === "<" && TAG.test(next)) report(NO_HTML);
    else if (char === "`") report(NO_CODE);
    plain += char;
    i++;
  }
  flush();
  while (open.length) unwrap(open.length - 1);
  return root;
}

const hasVisibleText = (nodes: A2uiRichTextInline[]): boolean =>
  nodes.some((node) =>
    typeof node === "string"
      ? VISIBLE.test(node)
      : node.type === "link" || hasVisibleText(node.children),
  );

/**
 * Parses rich text. Never throws and never fails: a text that is not in the subset comes back
 * with `problems`, and with what was refused in it as text.
 */
export function parseA2uiRichText(text: string): A2uiRichText {
  const problems = new Set<string>();
  const report: Report = (problem) => problems.add(problem);

  type Draft = { lines: string; list?: undefined } | { list: A2uiRichTextList; items: string[] };
  const drafts: Draft[] = [];
  let current: Draft | undefined;
  let afterBlank = false;
  for (const line of text.split(/\r\n?|\n/)) {
    if (!line.trim()) {
      afterBlank = true;
      continue;
    }
    for (const { test, why } of LINE_RULES) if (test.test(line)) report(why);
    const [, number, item] = ITEM.exec(line) ?? [];
    const inParagraph = current && !current.list && !afterBlank;
    // Only a bullet or a 1 starts a list inside a paragraph: "in\n2027. Then" is a sentence.
    if (item !== undefined && !(inParagraph && number !== undefined && Number(number) !== 1)) {
      const ordered = number !== undefined;
      if (current?.list && current.list.ordered === ordered) current.items.push(item);
      else {
        current = { list: { ordered, start: ordered ? Number(number) : 1 }, items: [item] };
        drafts.push(current);
      }
    } else if (!current || afterBlank) {
      current = { lines: line.trim() };
      drafts.push(current);
    } else if (current.list) current.items.push(`${current.items.pop()} ${line.trim()}`);
    else current.lines += ` ${line.trim()}`;
    afterBlank = false;
  }

  const blocks = drafts.map(
    (draft): A2uiRichTextBlock =>
      draft.list
        ? {
            type: "list",
            ...draft.list,
            items: draft.items.map((item) => parseInline(item.trim(), report)),
          }
        : { type: "paragraph", children: parseInline(draft.lines, report) },
  );
  const visible = blocks.some((block) =>
    block.type === "list" ? block.items.some(hasVisibleText) : hasVisibleText(block.children),
  );
  if (!visible) report(NO_TEXT);
  return { blocks, problems: [...problems] };
}

type A2uiRichTextList = Pick<Extract<A2uiRichTextBlock, { type: "list" }>, "ordered" | "start">;
