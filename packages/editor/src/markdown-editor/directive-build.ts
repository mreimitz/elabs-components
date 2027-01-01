/**
 * The safety net for loading a `:::` directive (#688).
 *
 * Milkdown's parser logs a node it cannot create and carries on without it, so
 * its text is gone from the document and from the next save. Here a directive is
 * built completely or not at all, and the caller shows its source text instead.
 */
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import type { ParserState } from "@milkdown/kit/transformer";

/** Nodes dropped so far, per parser. */
const dropped = new WeakMap<ParserState, { count: number }>();

/** Count the nodes the parser drops; its own methods only log them. */
function countDropped(state: ParserState): { count: number } {
  const known = dropped.get(state);
  if (known) return known;
  const counter = { count: 0 };
  dropped.set(state, counter);

  const { openNode, closeNode, addNode } = state;
  /** For each open node: its parent's content, and how long that was. */
  const opened = new WeakMap<object, { siblings: ProseNode[]; length: number }>();

  state.openNode = (...args) => {
    const siblings = state.top()?.content;
    openNode(...args);
    if (siblings) opened.set(state.top()!, { siblings, length: siblings.length });
    return state;
  };
  state.closeNode = () => {
    const from = opened.get(state.top()!);
    closeNode();
    if (from && from.siblings.length === from.length) counter.count++;
    return state;
  };
  state.addNode = (...args) => {
    const siblings = state.top()?.content;
    const length = siblings?.length;
    addNode(...args);
    if (siblings && siblings.length === length) counter.count++;
    return state;
  };
  return counter;
}

/**
 * Run `build`, which adds one node to the parser's open node. Returns false when
 * anything in it could not be created, with the parser back where it was.
 */
export function buildsCompletely(state: ParserState, build: () => void): boolean {
  const counter = countDropped(state);
  const { count } = counter;
  const depth = state.size();
  const siblings = state.top()?.content;
  const length = siblings?.length ?? 0;
  try {
    build();
    if (counter.count === count) return true;
  } catch (error) {
    // A node no schema handles. Without this the whole document fails to load.
    console.error(error);
  }
  while (state.size() > depth + 1) state.close();
  // The last one is closed properly: that also ends any open bold or link.
  if (state.size() > depth) state.closeNode();
  siblings?.splice(length);
  counter.count = count;
  return false;
}
