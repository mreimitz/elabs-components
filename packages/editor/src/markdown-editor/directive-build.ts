/**
 * The safety net for loading a `:::` directive (#688).
 *
 * Milkdown's parser logs a node it cannot create and carries on without it, so
 * its text is gone from the document and from the next save. Here a directive is
 * built completely or not at all, and the caller shows its source text instead.
 */
import type { ParserState } from "@milkdown/kit/transformer";

import { watchFailures } from "./unloaded-source";

/**
 * Run `build`, which adds one node to the parser's open node. Returns false when
 * anything in it could not be created, with the parser back where it was.
 */
export function buildsCompletely(state: ParserState, build: () => void): boolean {
  const failed = watchFailures(state);
  const before = failed.length;
  const depth = state.size();
  const siblings = state.top()?.content;
  const length = siblings?.length ?? 0;
  try {
    build();
    if (failed.length === before) return true;
  } catch (error) {
    // A node no schema handles. Without this the whole document fails to load.
    console.error(error);
  }
  while (state.size() > depth + 1) state.close();
  // The last one is closed properly: that also ends any open bold or link.
  if (state.size() > depth) state.closeNode();
  siblings?.splice(length);
  // The caller shows the text after all: nothing is missing from the document.
  failed.length = before;
  return false;
}
