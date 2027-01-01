import type { ReactNode } from "react";

/**
 * A React key for each item of a list without ids, made of its text. So an item keeps its state,
 * such as an open answer, when the list around it changes. Equal texts are told apart by their
 * order.
 */
export function contentKeys(contents: readonly ReactNode[]): string[] {
  const seen = new Map<string, number>();
  return contents.map((content) => {
    const text = typeof content === "string" ? content : "";
    const nth = seen.get(text) ?? 0;
    seen.set(text, nth + 1);
    return `${nth}:${text}`;
  });
}
