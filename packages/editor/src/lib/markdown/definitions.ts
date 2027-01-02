/**
 * Link definitions (`[x]: http://u.v "t"`) in the WYSIWYG editor (#697).
 *
 * The editor writes a reference link as an inline link and drops its definition.
 * That is safe only when every use is written inline. The editor and the merge
 * both ask here which definitions those are, so they agree on what is on screen.
 */
export interface DefinitionTree {
  type: string;
  identifier?: string;
  children?: DefinitionTree[];
}

/**
 * The definitions whose text lives on in the links written from them. Not among
 * them: one that nothing uses, a repeated one (the first wins), and one used in a
 * `:::` directive, which is written back with its reference links as they were.
 */
export function inlinedDefinitions<T extends DefinitionTree>(tree: T): Set<T> {
  const first = new Map<string, T>();
  const used = new Set<string>();
  const needed = new Set<string>();
  const walk = (node: T, inDirective: boolean): void => {
    const id = node.identifier ?? "";
    if (node.type === "definition" && !first.has(id)) first.set(id, node);
    if (node.type === "linkReference" || node.type === "imageReference") {
      (inDirective ? needed : used).add(id);
    }
    const inside =
      inDirective || node.type === "containerDirective" || node.type === "leafDirective";
    for (const child of (node.children ?? []) as T[]) walk(child, inside);
  };
  walk(tree, false);
  return new Set([...first].filter(([id]) => used.has(id) && !needed.has(id)).map(([, n]) => n));
}

/**
 * `source` from the start of one block to the end of another, cut loose from the
 * indentation or quote marks around it. `column` is where the first one starts.
 */
export function looseLines(source: string, start: number, end: number, column: number): string[] {
  const lines = source.slice(start, end).match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? [];
  return lines.map((line, i) => (i === 0 ? line : line.slice(leadLength(line, column - 1))));
}

/** Up to `width` characters of indentation and quote marks at the start of `line`. */
const leadLength = (line: string, width: number): number =>
  Math.min(width, line.length - line.replace(/^[ \t>]+/, "").length);
