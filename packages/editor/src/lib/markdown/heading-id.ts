/**
 * Explicit heading ids: `## Costs {#budget}` (#671).
 *
 * A heading's id normally comes from its text, so renaming the heading breaks
 * every link to it. A trailing `{#id}` pins the id instead. The outline, the
 * preview, the table of contents, the WYSIWYG scroll lookup and the workspace
 * all resolve headings through this module, so they always agree.
 *
 * An id starts with a letter or digit and continues with letters, digits, `_`,
 * `.` or `-`. Anything else (`{#a b}`, `{#sec:x}`) is ordinary heading text.
 */
import { visit } from "unist-util-visit";

import { slugifyHeading, uniqueSlug } from "./slugify";

const TRAILING_ID = /\s\{#([\p{L}\p{N}][\p{L}\p{N}_.-]*)\}\s*$/u;

/**
 * Split a trailing `{#id}` off heading text. Without one (or with nothing
 * before it) the text comes back unchanged and `id` is `undefined`.
 */
export function splitHeadingId(raw: string): { text: string; id?: string } {
  const match = TRAILING_ID.exec(raw);
  if (!match) return { text: raw };
  const text = raw.slice(0, match.index).trimEnd();
  return text ? { text, id: match[1] } : { text: raw };
}

/** The `{#id}` marker, as written after the heading text. */
export function headingIdMarker(id: string): string {
  return ` {#${id}}`;
}

/** A heading in document order: its plain text, plus its explicit id if it has one. */
export interface HeadingSource {
  text: string;
  explicitId?: string;
}

/**
 * The unique id of every heading, in document order.
 *
 * Explicit ids are claimed first, wherever they are in the document, so a
 * generated slug can never take one. When two headings share an explicit id the
 * first keeps it and later ones get the usual `-n` suffix. Documents without
 * explicit ids get exactly the slugs they always had.
 */
export function resolveHeadingIds(headings: readonly HeadingSource[]): string[] {
  const claimed = new Set<string>();
  const used = new Map<string, number>();
  const ids = new Array<string | undefined>(headings.length);
  const nextFree = (base: string): string => {
    let id = uniqueSlug(base, used);
    while (claimed.has(id)) id = uniqueSlug(base, used);
    return id;
  };

  headings.forEach(({ explicitId }, i) => {
    if (!explicitId || claimed.has(explicitId)) return;
    claimed.add(explicitId);
    ids[i] = explicitId;
  });
  // Repeats next, and claimed too, so generated slugs stay clear of them.
  headings.forEach(({ explicitId }, i) => {
    if (!explicitId || ids[i] !== undefined) return;
    ids[i] = nextFree(explicitId);
    claimed.add(ids[i]);
  });
  return headings.map(({ text }, i) => ids[i] ?? nextFree(slugifyHeading(text)));
}

interface HeadingMdast {
  type: string;
  value?: string;
  children?: HeadingMdast[];
  position?: { start?: { offset?: number; column?: number }; end?: { offset?: number } };
  data?: Record<string, unknown>;
}

/** Closing `#`s of an ATX heading (`## Title ##`). */
const ATX_CLOSE = /\s+#+\s*$/;

/**
 * remark transform: take the `{#id}` marker out of the heading text and keep it
 * as `node.data.headingId`.
 *
 * Decided on the SOURCE text, so an escaped `\{#id}` or one inside a code span
 * stays text. Only ATX headings that start a line count, which are the ones
 * `parseMarkdownOutline` lists.
 */
export function remarkHeadingIds() {
  return (tree: unknown, file?: { value?: unknown }) => {
    const source = typeof file?.value === "string" ? file.value : undefined;
    if (!source?.includes("{#")) return;
    visit(tree as never, "heading", (node: HeadingMdast) => {
      const { start, end } = node.position ?? {};
      if (start?.column !== 1 || start.offset == null || end?.offset == null) return;
      const raw = source.slice(start.offset, end.offset);
      if (!raw.startsWith("#")) return;
      const { id } = splitHeadingId(raw.replace(ATX_CLOSE, ""));
      const last = node.children?.at(-1);
      if (!id || last?.type !== "text" || last.value == null) return;

      const marker = `{#${id}}`;
      const value = last.value.trimEnd();
      if (!value.endsWith(marker)) return;
      const rest = value.slice(0, -marker.length).trimEnd();
      if (rest) last.value = rest;
      else if (node.children!.length > 1) node.children!.pop();
      else return;
      node.data = { ...node.data, headingId: id };
    });
  };
}
