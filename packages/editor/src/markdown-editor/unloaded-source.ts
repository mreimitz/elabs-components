/**
 * Records which parts of the markdown the WYSIWYG engine could not build (#684).
 *
 * Milkdown logs a node that does not fit the schema (raw HTML right inside a
 * `:::panel`, say) and goes on without it, so its text is neither on screen nor
 * in what the editor writes. The merge has to put that text back, and can only do
 * so when it is told which text is meant.
 */
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { ParserState } from "@milkdown/kit/transformer";
import { $ctx, $node } from "@milkdown/kit/utils";

import type { SourceRange } from "../lib/markdown/merge";

/** The ranges the last parse failed to build, in offsets of the parsed text. */
export const unloadedSource = $ctx<readonly SourceRange[], "brandUnloadedSource">(
  [],
  "brandUnloadedSource",
);

interface ParsedNode {
  children?: ParsedNode[];
  position?: { start?: { offset?: number }; end?: { offset?: number } };
}

/** Where `node` sits in the source; a node made up by a plugin has only its children's place. */
function rangeOf(node: ParsedNode): SourceRange | null {
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  if (start !== undefined && end !== undefined) return { start, end };
  const inner = (node.children ?? []).map(rangeOf).filter((range) => range !== null);
  if (inner.length === 0) return null;
  return {
    start: Math.min(...inner.map((range) => range.start)),
    end: Math.max(...inner.map((range) => range.end)),
  };
}

/** A node that failed; `null` when nothing tells where it sits in the source. */
type Failure = SourceRange | null;

/** One list per parser, which is reused for every parse of an editor. */
const watched = new WeakMap<ParserState, Failure[]>();

/**
 * The failures of `state` so far, a live list. Milkdown swallows the failure
 * inside `closeNode`/`addNode`, without a hook. A node that failed is one its
 * parent did not receive. Whoever puts a failed node's text on screen another way
 * takes its entries off the list again (see directive-build.ts); the merge would
 * write that text a second time otherwise.
 */
export function watchFailures(state: ParserState): Failure[] {
  const known = watched.get(state);
  if (known) return known;
  const failed: Failure[] = [];
  watched.set(state, failed);

  const { next, closeNode, addNode } = state;
  const { elements } = state as unknown as { elements: { content: unknown[] }[] };
  const current: ParsedNode[] = [];
  state.next = (nodes = []) => {
    for (const node of [nodes].flat()) {
      current.push(node as ParsedNode);
      try {
        next(node);
      } finally {
        current.pop();
      }
    }
    return state;
  };
  const check = (parent: { content: unknown[] } | undefined, run: () => void) => {
    const before = parent?.content.length;
    run();
    if (!parent || parent.content.length !== before) return state;
    const node = current.at(-1);
    failed.push(node ? rangeOf(node) : null);
    return state;
  };
  state.closeNode = () => check(elements.at(-2), closeNode);
  state.addNode = (...args) => check(elements.at(-1), () => addNode(...args));
  return failed;
}

/** Milkdown's own document node, with the parser watched from its first step on. */
const watchedDoc = $node("doc", (ctx) => ({
  content: "block+",
  parseMarkdown: {
    match: ({ type }) => type === "root",
    runner: (state, node, type) => {
      const failed = watchFailures(state);
      failed.length = 0;
      state.injectRoot(node, type);
      ctx.set(
        unloadedSource.key,
        failed.filter((range) => range !== null),
      );
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "doc",
    runner: (state, node) => {
      state.openNode("root");
      state.next(node.content);
    },
  },
}));

/** Use after the `commonmark` preset, whose document node this replaces. */
export const unloadedSourcePlugins: MilkdownPlugin[] = [unloadedSource, watchedDoc];
