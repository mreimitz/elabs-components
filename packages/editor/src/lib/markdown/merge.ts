/**
 * Normalization-aware merge for WYSIWYG markdown editing (review WI-1, #684).
 *
 * Problem: Milkdown serializes the WHOLE document on every edit, normalizing
 * formatting it never touched (list markers, wrapping, spacing). Feeding that
 * back into the buffer turns a one-line edit into a whole-file rewrite —
 * destroying git blame and making PR review impossible.
 *
 * - `original`  — the byte-exact source the editor was opened with.
 * - `baseline`  — the editor's serialization of `original` BEFORE any edit
 *                 (pure normalization drift).
 * - `edited`    — the editor's serialization after user edits.
 *
 * Fix: the output is written block by block from `edited`. A top-level block
 * the user did not touch is written in its `original` spelling, any other block
 * as the editor wrote it. Every edited block is therefore written exactly once:
 * a wrong match can cost formatting, never text. Blocks are matched by their
 * PARSED content, so line endings, blank lines and list markers do not matter.
 *
 * The result is then parsed again and compared with the blocks it was built
 * from. Where two spellings do not fit side by side (say, a heading's `---`
 * underline landing under a paragraph), the blocks there fall back to the
 * editor's spelling; if that does not settle it, `edited` is returned.
 *
 * Guarantees:
 * - no user edit (`baseline === edited`) → returns `original` byte-exact;
 * - no normalization drift (`original === baseline`) → returns `edited`;
 * - an untouched block keeps its original bytes, line endings included;
 * - an edited block is locally normalized, in the file's own line endings;
 * - source the editor cannot show (link definitions, a block it fails to load)
 *   is kept;
 * - oversized inputs (> {@link MAX_DIFF_LINES}) fall back to `edited`.
 */
import type { Root } from "mdast";
import { directiveFromMarkdown } from "mdast-util-directive";
import { directive } from "micromark-extension-directive";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified, type Processor } from "unified";
import { visit } from "unist-util-visit";

import { lcsPairs, MAX_DIFF_LINES } from "./diff";

/* ------------------------------- the dialect ------------------------------ */

/**
 * The WYSIWYG editor's dialect: gfm + BLOCK directives. No frontmatter on
 * purpose: the editor reads it as a rule plus text, and both sides must be cut
 * into the same blocks.
 */
function blockDirectives(this: Processor): void {
  const data = this.data() as Record<string, unknown[] | undefined>;
  (data.micromarkExtensions ??= []).push({ flow: directive().flow });
  (data.fromMarkdownExtensions ??= []).push(directiveFromMarkdown());
}

const processor = unified().use(remarkParse).use(remarkGfm).use(blockDirectives).freeze();

interface MdNode {
  type: string;
  value?: string;
  identifier?: string;
  name?: string;
  url?: string;
  title?: string | null;
  alt?: string | null;
  children?: MdNode[];
  position?: {
    start: { line: number; column: number; offset?: number };
    end: { line: number; offset?: number };
  };
}

/* ---------------------------------- units --------------------------------- */

interface NestedDirective {
  key: string;
  name: string;
  text: string;
  source: string;
}

/** A run of whole lines, `[start, end)`: a top-level block, or a single line. */
interface Unit {
  /** Equal keys = the same content, however it is spelled. */
  key: string;
  /** Looser: node type + bare text. Pairs blocks whose inline structure drifted. */
  text: string;
  start: number;
  end: number;
  /** Directives inside this block, which the editor may fail to load one by one. */
  nested?: NestedDirective[];
}

/** Lines (each with its own ending) cut into units; what lies between is a gap. */
interface Doc {
  lines: string[];
  units: Unit[];
}

const splitLines = (s: string): string[] => s.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? [];
const bare = (line: string): string => line.replace(/[\r\n]+$/, "");
const isBlank = (line: string): boolean => line.trim() === "";
const toEol = (s: string, eol: string): string => s.replace(/\r\n|\r|\n/g, eol);

/** The line ending most lines of the file use. */
function dominantEol(s: string): string {
  const crlf = s.match(/\r\n/g)?.length ?? 0;
  const lf = (s.match(/\n/g)?.length ?? 0) - crlf;
  const cr = (s.match(/\r/g)?.length ?? 0) - crlf;
  if (crlf > 0 && crlf >= lf && crlf >= cr) return "\r\n";
  return cr > lf ? "\r" : "\n";
}

/**
 * Serialize a node without what the editor may respell: positions, tight/loose
 * lists, line endings, and reference links (it writes them inline).
 */
function contentKey(node: MdNode, definitions: Map<string, MdNode>): string {
  let subject = node;
  if (node.type === "linkReference" || node.type === "imageReference") {
    const target = definitions.get(node.identifier ?? "");
    if (target) {
      const type = node.type === "linkReference" ? "link" : "image";
      const { alt, children } = node;
      subject = { type, alt, children, title: target.title, url: target.url };
    }
  }
  const fields = subject as unknown as Record<string, unknown>;
  let key = "{";
  // Sorted, so a resolved reference equals a real link.
  for (const name of Object.keys(fields).sort()) {
    const value = fields[name];
    if (name === "position" || name === "data" || name === "spread") continue;
    if (value === null || value === undefined) continue;
    key += `${name}:`;
    if (name === "children") {
      for (const child of value as MdNode[]) key += contentKey(child, definitions);
    } else {
      key += JSON.stringify(typeof value === "string" ? toEol(value, "\n") : value);
    }
    key += ",";
  }
  return `${key}}`;
}

function plainText(node: MdNode): string {
  return (node.value ?? "") + (node.children ?? []).map(plainText).join("");
}

/** The container directives below `block`, cut loose from its indentation or quote marks. */
function nestedDirectives(
  block: MdNode,
  source: string,
  definitions: Map<string, MdNode>,
): NestedDirective[] {
  const found: NestedDirective[] = [];
  visit(block as Root, "containerDirective", (node) => {
    const directiveNode = node as MdNode;
    if (directiveNode === block) return;
    const { start, end } = directiveNode.position!;
    found.push({
      key: contentKey(directiveNode, definitions),
      name: directiveNode.name ?? "",
      text: plainText(directiveNode).replace(/\s+/g, ""),
      source: splitLines(source.slice(start.offset, end.offset))
        .map((line, i) => (i === 0 ? line : line.slice(leadLength(line, start.column - 1))))
        .join(""),
    });
  });
  return found;
}

/** Up to `width` characters of indentation and quote marks at the start of `line`. */
const leadLength = (line: string, width: number): number =>
  Math.min(width, line.length - line.replace(/^[ \t>]+/, "").length);

interface MarkdownDoc extends Doc {
  /** Source of every link definition, wherever it sits. */
  definitions: string;
}

/** Cut markdown into top-level blocks. */
function readBlocks(source: string): MarkdownDoc {
  const tree = processor.parse(source) as Root;
  const definitions = new Map<string, MdNode>();
  let definitionSource = "";
  visit(tree, "definition", (node) => {
    const def = node as MdNode;
    if (!definitions.has(def.identifier ?? "")) definitions.set(def.identifier ?? "", def);
    const { start, end } = def.position!;
    definitionSource += `${source.slice(start.offset, end.offset)}\n`;
  });
  return {
    lines: splitLines(source),
    definitions: definitionSource,
    units: (tree.children as MdNode[]).map((node) => ({
      key: contentKey(node, definitions),
      text: `${node.type}${node.type === "containerDirective" ? `/${node.name}` : ""}:${plainText(node).replace(/\s+/g, "")}`,
      start: node.position!.start.line - 1,
      end: node.position!.end.line,
      nested: nestedDirectives(node, source, definitions),
    })),
  };
}

/** Cut a block into its non-blank lines (trailing spaces do not count). */
function readLines(lines: string[]): Doc {
  const units: Unit[] = [];
  lines.forEach((line, i) => {
    if (isBlank(line)) return;
    const key = bare(line).trimEnd();
    units.push({ key, text: key, start: i, end: i + 1 });
  });
  return { lines, units };
}

const unitLines = (doc: Doc, i: number): string[] =>
  doc.lines.slice(doc.units[i]!.start, doc.units[i]!.end);

/** Lines before unit `i`; `i === units.length` is the tail of the document. */
const gapLines = (doc: Doc, i: number): string[] =>
  doc.lines.slice(doc.units[i - 1]?.end ?? 0, doc.units[i]?.start ?? doc.lines.length);

/* --------------------------------- matching -------------------------------- */

/** Longest common subsequence; the equal head and tail skip the table. */
function matchRuns(a: string[], b: string[]): [number, number][] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++;
  }
  const pairs: [number, number][] = [];
  for (let i = 0; i < head; i++) pairs.push([i, i]);
  const middle = lcsPairs(a.slice(head, a.length - tail), b.slice(head, b.length - tail));
  for (const [i, j] of middle) pairs.push([head + i, head + j]);
  for (let i = tail; i > 0; i--) pairs.push([a.length - i, b.length - i]);
  return pairs;
}

/** Match two index lists on `by`; returns the pairs and the unmatched runs between them. */
function matchUnits(
  a: Unit[],
  b: Unit[],
  as: number[],
  bs: number[],
  by: "key" | "text",
): { pairs: [number, number][]; rest: [number[], number[]][] } {
  const pairs: [number, number][] = [];
  const rest: [number[], number[]][] = [];
  let i = 0;
  let j = 0;
  const found = matchRuns(
    as.map((x) => a[x]![by]),
    bs.map((x) => b[x]![by]),
  );
  for (const [x, y] of [...found, [as.length, bs.length] as const]) {
    if (x > i || y > j) rest.push([as.slice(i, x), bs.slice(j, y)]);
    if (x < as.length && y < bs.length) pairs.push([as[x]!, bs[y]!]);
    i = x + 1;
    j = y + 1;
  }
  return { pairs, rest };
}

const typeOf = (u: Unit): string => u.text.slice(0, u.text.indexOf(":"));
const bareText = (u: Unit): string => u.text.slice(u.text.indexOf(":") + 1);

/** Can `b` be what the editor made of the container `o`, less some of its content? */
function isSameContainer(o: Unit, b: Unit): boolean {
  if (typeOf(o) !== typeOf(b) || !typeOf(o).startsWith("containerDirective")) return false;
  let at = 0;
  for (const char of bareText(b)) {
    at = bareText(o).indexOf(char, at) + 1;
    if (at === 0) return false;
  }
  return true;
}

/**
 * Pair the original's blocks with the baseline's. `hidden` lists the original
 * blocks the editor does not show at all.
 */
function alignBaseline(o: Unit[], b: Unit[]): { oOf: Map<number, number>; hidden: Set<number> } {
  const oOf = new Map<number, number>();
  const hidden = new Set<number>();
  const byKey = matchUnits(o, b, [...o.keys()], [...b.keys()], "key");
  for (const [x, y] of byKey.pairs) oOf.set(y, x);
  for (const [os, bs] of byKey.rest) {
    const byText = matchUnits(o, b, os, bs, "text");
    for (const [x, y] of byText.pairs) oOf.set(y, x);
    for (const [osAll, bsAll] of byText.rest) {
      const osLeft = [...osAll];
      const bsLeft = [...bsAll];
      if (osLeft.length !== bsLeft.length) {
        let next = 0;
        for (const x of osAll) {
          const at = bsAll.findIndex((y, i) => i >= next && isSameContainer(o[x]!, b[y]!));
          if (at < 0) continue;
          const y = bsAll[at]!;
          oOf.set(y, x);
          osLeft.splice(osLeft.indexOf(x), 1);
          bsLeft.splice(bsLeft.indexOf(y), 1);
          next = at + 1;
        }
      }
      const shown = osLeft.filter((x) => typeOf(o[x]!) !== "definition" && bsLeft.length > 0);
      for (const x of osLeft) if (!shown.includes(x)) hidden.add(x);
      if (
        shown.length === bsLeft.length &&
        shown.every((x, i) => typeOf(o[x]!) === typeOf(b[bsLeft[i]!]!))
      ) {
        shown.forEach((x, i) => oOf.set(bsLeft[i]!, x));
        continue;
      }
      // The baseline carries this content in blocks of another shape, unless
      // it shares no text with them (a block that failed to load).
      const texts = bsLeft.map((y) => bareText(b[y]!)).filter(Boolean);
      for (const x of shown) {
        const own = bareText(o[x]!);
        const carried = texts.join("").includes(own) || texts.some((text) => own.includes(text));
        if (!carried) hidden.add(x);
      }
    }
  }
  return { oOf, hidden };
}

/** Where an edited unit comes from in the baseline. */
interface Source {
  b: number;
  how: "kept" | "moved" | "changed";
}

/** Trace every edited unit back to the baseline; an inserted one has no entry. */
function traceEdit(b: Unit[], n: Unit[]): Map<number, Source> {
  const from = new Map<number, Source>();
  const { pairs, rest } = matchUnits(b, n, [...b.keys()], [...n.keys()], "key");
  for (const [x, y] of pairs) from.set(y, { b: x, how: "kept" });

  const removed = new Map<string, number[]>();
  for (const [bs] of rest) {
    for (const x of bs) removed.set(b[x]!.key, [...(removed.get(b[x]!.key) ?? []), x]);
  }
  const moved = new Set<number>();
  for (const [, ns] of rest) {
    for (const y of ns) {
      const x = removed.get(n[y]!.key)?.shift();
      if (x === undefined) continue;
      from.set(y, { b: x, how: "moved" });
      moved.add(x);
    }
  }
  for (const [bs, ns] of rest) {
    const left = bs.filter((x) => !moved.has(x));
    ns.filter((y) => !from.has(y)).forEach((y, i) => {
      if (i < left.length) from.set(y, { b: left[i]!, how: "changed" });
    });
  }
  return from;
}

/* --------------------------------- writing --------------------------------- */

/** What the result must parse to: one entry per block, with the edited unit behind it. */
interface Expected {
  key: string;
  n: number | null;
}

interface WeaveInput {
  o: Doc;
  n: Doc;
  /** Edited unit → original unit, for the edited units that have one. */
  oOf: Map<number, number>;
  from: Map<number, Source>;
  /** Original units the editor never showed; they travel with the gap they sit in. */
  hidden: Set<number>;
  eol: string;
  /** Edited units to write exactly as the editor did, set apart by blank lines. */
  plain: Set<number>;
  /** The same for an original unit that is gone from the edited document. */
  orphans?: Map<number, NestedDirective[]>;
  /** Directives inside an original unit that the editor dropped from it. */
  dropped?: (oIndex: number, bIndex: number) => NestedDirective[];
  /** Spelling of a changed unit (default: the editor's). */
  respell?: (nIndex: number, oIndex: number, bIndex: number) => string[] | null;
}

/** Write every edited unit once, in the original's spelling and spacing where it has one. */
function weave(input: WeaveInput): { text: string; expected: Expected[] } {
  const { n, oOf, from, hidden, eol, plain, respell, dropped, orphans } = input;
  // Number the original's units without the hidden ones: those are gap content.
  const shown = [...input.o.units.keys()].filter((i) => !hidden.has(i));
  const slotOf = new Map(shown.map((unit, slot) => [unit, slot]));
  const o: Doc = { lines: input.o.lines, units: shown.map((i) => input.o.units[i]!) };
  const hiddenIn: number[][] = Array.from({ length: shown.length + 1 }, () => []);
  let slot = 0;
  for (const i of input.o.units.keys()) {
    if (hidden.has(i)) hiddenIn[slot]!.push(i);
    else slot++;
  }

  const out: string[] = [];
  const expected: Expected[] = [];
  const put = (lines: string[]): void => {
    const last = out.at(-1);
    if (lines.length > 0 && last !== undefined && bare(last) === last) out.push(eol);
    out.push(...lines);
  };
  /** In a file with mixed endings, a changed unit still ends the way it did. */
  const keepEnding = (line: string): void => {
    const last = out.at(-1)!;
    const ending = line.slice(bare(line).length);
    if (ending && bare(last) !== last) out[out.length - 1] = bare(last) + ending;
  };
  const putBlankLine = (): void => {
    if (out.length > 0 && !isBlank(out.at(-1)!)) put([eol]);
  };
  const expectHidden = (gap: number): void => {
    for (const i of hiddenIn[gap]!) expected.push({ key: input.o.units[i]!.key, n: null });
  };
  /** Hidden source whose surroundings changed still gets written, up to gap `last`. */
  let nextGap = 0;
  const putNested = (directives: NestedDirective[]): void => {
    for (const { key, source } of directives) {
      putBlankLine();
      put(splitLines(source));
      expected.push({ key, n: null });
    }
    if (directives.length > 0) putBlankLine();
  };
  const flushHidden = (last: number): void => {
    for (; nextGap <= last; nextGap++) {
      if (nextGap > 0) putNested(orphans?.get(shown[nextGap - 1]!) ?? []);
      if (hiddenIn[nextGap]!.length === 0) continue;
      const lines = gapLines(o, nextGap);
      while (lines.length > 0 && isBlank(lines[0]!)) lines.shift();
      while (lines.length > 0 && isBlank(lines.at(-1)!)) lines.pop();
      putBlankLine();
      put(lines);
      expectHidden(nextGap);
      putBlankLine();
    }
  };

  /** Slot of the unit just written; -1 = start of file, null = not from the original. */
  let previous: number | null = -1;
  n.units.forEach((unit, i) => {
    const source = from.get(i);
    const oIndex = oOf.get(i);
    const at = oIndex === undefined ? null : slotOf.get(oIndex)!;
    const inOrder = at !== null && source?.how !== "moved" && at >= nextGap;
    const loose = plain.has(i) || plain.has(i - 1);

    if (inOrder && previous === at - 1 && nextGap === at && !loose) {
      put(gapLines(o, at));
      expectHidden(at);
      nextGap = at + 1;
    } else {
      if (inOrder) flushHidden(at);
      const gap = gapLines(n, i).map((line) => toEol(line, eol));
      if (gap.some((line) => !isBlank(line)) || out.length === 0) put(gap);
      else if (gap.length > 0 && !isBlank(out.at(-1)!)) put(gap);
      if (loose) putBlankLine();
    }

    const written = unitLines(n, i).map((line) => toEol(line, eol));
    if (at !== null && source!.how !== "changed" && !plain.has(i)) {
      put(unitLines(o, at));
      expected.push({ key: o.units[at]!.key, n: i });
    } else {
      const respelled = at !== null && !plain.has(i) ? respell?.(i, oIndex!, source!.b) : null;
      put(respelled ?? written);
      if (at !== null) keepEnding(unitLines(o, at).at(-1)!);
      expected.push({ key: unit.key, n: i });
      // The new spelling lacks what the editor could not load inside the
      // original block; keep that source right behind it.
      const lost = at === null ? [] : (dropped?.(oIndex!, source!.b) ?? []);
      putNested(lost);
      if (lost.length > 0) {
        previous = null;
        return;
      }
    }
    previous = inOrder ? at : null;
  });

  const tail = o.units.length;
  if (previous === tail - 1 && nextGap === tail && !plain.has(n.units.length - 1)) {
    put(gapLines(o, tail));
    expectHidden(tail);
  } else {
    flushHidden(tail);
    while (out.length > 0 && isBlank(out.at(-1)!)) out.pop();
  }
  // The end of the file follows the original: with or without a final newline.
  const last = out.at(-1);
  if (last !== undefined) {
    const originalLast = o.lines.at(-1) ?? "";
    if (bare(originalLast) === originalLast) out[out.length - 1] = bare(last);
    else if (bare(last) === last) out.push(eol);
  }
  return { text: out.join(""), expected };
}

/* ---------------------------------- merge ---------------------------------- */

interface Alignment {
  original: string;
  baseline: string;
  o: MarkdownDoc;
  b: MarkdownDoc;
  oOf: Map<number, number>;
  hidden: Set<number>;
}

/** The last alignment: `original` and `baseline` stay the same for a whole editing session. */
let lastAlignment: Alignment | null = null;

function alignmentFor(original: string, baseline: string): Alignment {
  if (lastAlignment?.original === original && lastAlignment.baseline === baseline) {
    return lastAlignment;
  }
  const o = readBlocks(original);
  const b = readBlocks(baseline);
  lastAlignment = { original, baseline, o, b, ...alignBaseline(o.units, b.units) };
  return lastAlignment;
}

/** Directives inside `o` that its baseline block does not have, outermost only. */
function droppedDirectives(o: Unit, b: Unit): NestedDirective[] {
  const dropped: NestedDirective[] = [];
  const inO = o.nested ?? [];
  for (const name of new Set(inO.map((d) => d.name))) {
    const loaded = (b.nested ?? []).filter((d) => d.name === name).map((d) => d.text);
    const own = inO.filter((d) => d.name === name);
    const missing = own.length - loaded.length;
    if (missing <= 0) continue;
    const unmatched = own.filter((d) => {
      const at = loaded.indexOf(d.text);
      if (at >= 0) loaded.splice(at, 1);
      return at < 0;
    });
    // Inner ones come last: a directive that lost its inside is still there.
    dropped.push(...unmatched.slice(-missing));
  }
  return dropped.filter((d) => !dropped.some((x) => x !== d && x.source.includes(d.source)));
}

/** How often the merge may give up original spelling around a clash before it gives up. */
const MAX_REPAIRS = 6;

/**
 * Merge a WYSIWYG serialization back onto the original source, keeping
 * original bytes for everything the user didn't touch.
 */
export function mergeNormalizedEdit(original: string, baseline: string, edited: string): string {
  if (baseline === edited) return original;
  if (original === baseline) return edited;

  const eol = dominantEol(original);
  const fallback = toEol(edited, eol);
  if ([original, baseline, edited].some((s) => splitLines(s).length > MAX_DIFF_LINES)) {
    return fallback;
  }

  const { o, b, oOf: oOfBaseline, hidden } = alignmentFor(original, baseline);
  if (o.units.length === 0) return fallback;
  const n = readBlocks(edited);
  const from = traceEdit(b.units, n.units);
  const oOf = new Map<number, number>();
  for (const [i, source] of from) {
    const oIndex = oOfBaseline.get(source.b);
    if (oIndex !== undefined) oOf.set(i, oIndex);
  }

  /** Inside a changed block, keep the original's lines the editor had left alone. */
  const respell = (i: number, oIndex: number, bIndex: number): string[] | null => {
    const oLines = readLines(unitLines(o, oIndex));
    const bLines = readLines(unitLines(b, bIndex));
    const nLines = readLines(unitLines(n, i));
    const lineFrom = traceEdit(bLines.units, nLines.units);
    const lineOOf = new Map<number, number>();
    const same = matchUnits(
      oLines.units,
      bLines.units,
      [...oLines.units.keys()],
      [...bLines.units.keys()],
      "key",
    );
    const oOfLine = new Map(same.pairs.map(([x, y]) => [y, x]));
    for (const [y, source] of lineFrom) {
      const x = oOfLine.get(source.b);
      if (x !== undefined) lineOOf.set(y, x);
    }
    const { text } = weave({
      o: oLines,
      n: nLines,
      oOf: lineOOf,
      from: lineFrom,
      hidden: new Set(),
      eol,
      plain: new Set(),
    });
    // Only if it still reads as the block the user made.
    const [first, ...others] = readBlocks(`${text}\n\n${o.definitions}`).units;
    const fits =
      first?.key === n.units[i]!.key && others.every((unit) => typeOf(unit) === "definition");
    return fits ? splitLines(text) : null;
  };
  const respelled = new Map<number, string[] | null>();
  const respellOnce = (i: number, oIndex: number, bIndex: number): string[] | null => {
    if (!respelled.has(i)) respelled.set(i, respell(i, oIndex, bIndex));
    return respelled.get(i)!;
  };

  const dropped = (oIndex: number, bIndex: number) =>
    droppedDirectives(o.units[oIndex]!, b.units[bIndex]!);

  const orphans = new Map<number, NestedDirective[]>();
  const written = new Set([...from.values()].map((source) => source.b));
  for (const [bIndex, oIndex] of oOfBaseline) {
    if (!written.has(bIndex)) orphans.set(oIndex, dropped(oIndex, bIndex));
  }

  const plain = new Set<number>();
  for (let repair = 0; repair <= MAX_REPAIRS; repair++) {
    // Last try: the editor's spelling throughout, plus the source it cannot show.
    if (repair === MAX_REPAIRS) for (const i of n.units.keys()) plain.add(i);
    const { text, expected } = weave({
      o,
      n,
      oOf,
      from,
      hidden,
      eol,
      plain,
      respell: respellOnce,
      dropped,
      orphans,
    });
    const { units } = readBlocks(text);
    let clash = 0;
    while (clash < expected.length && units[clash]?.key === expected[clash]!.key) clash++;
    if (clash === expected.length && units.length === expected.length) return text;

    const before = plain.size;
    for (const entry of expected.slice(Math.max(0, clash - 1), clash + 2)) {
      if (entry.n !== null) plain.add(entry.n);
    }
    if (plain.size === before) repair = Math.max(repair, MAX_REPAIRS - 1);
  }
  return fallback;
}
