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
 * HIDDEN source is text the editor does not show: definitions of links it writes
 * inline, and nodes it failed to build. The editor reports the latter as `unloaded`
 * ranges, because nothing in `baseline` tells them apart from a node that was merely
 * respelled.
 *
 * Guarantees:
 * - no user edit (`baseline === edited`) → returns `original` byte-exact;
 * - no normalization drift (`original === baseline`) → returns `edited`;
 * - an untouched block keeps its original bytes, line endings included;
 * - an edited block is locally normalized, in the file's own line endings;
 * - hidden source is never deleted: it keeps its place, or moves right behind the
 *   block it was part of when that block is edited or removed;
 * - a byte order mark stays at the start of the file, and so does frontmatter, which
 *   the editor keeps out of its document;
 * - oversized inputs (> {@link MAX_DIFF_LINES}) fall back to `edited`, with the
 *   hidden source at the end.
 */
import type { Root } from "mdast";
import { directiveFromMarkdown } from "mdast-util-directive";
import { directive } from "micromark-extension-directive";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified, type Processor } from "unified";
import { visit } from "unist-util-visit";

import { inlinedDefinitions, looseLines } from "./definitions";
import { lcsPairs, MAX_DIFF_LINES } from "./diff";
import { joinFrontmatter, splitFrontmatter } from "./frontmatter";

/* ------------------------------- the dialect ------------------------------ */

/**
 * The WYSIWYG editor's dialect: gfm + BLOCK directives. No frontmatter on
 * purpose: it is cut off before, and what the editor left in the document it reads
 * as a rule plus text. Both sides must be cut into the same blocks.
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

/** Character offsets, `[start, end)`. */
export interface SourceRange {
  start: number;
  end: number;
}

/** Hidden source inside a block the editor does show. */
interface HiddenSource {
  key: string;
  type: string;
  source: string;
  /** What `source` parses to when it stands on its own. */
  units: string[];
}

/** A run of whole lines, `[start, end)`: a top-level block, or a single line. */
interface Unit {
  /** Equal keys = the same content, however it is spelled. */
  key: string;
  /** Looser: node type + bare text. Pairs blocks whose inline structure drifted. */
  text: string;
  start: number;
  end: number;
  node?: MdNode;
  /** The editor does not show this block. */
  isHidden?: boolean;
  /** `text` without `nested`: what the editor shows of this block. */
  shownText?: string;
  nested?: HiddenSource[];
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

/** Bare text. A `<br>` does not count: it may stand for an empty paragraph. */
function plainText(node: MdNode, skip?: (node: MdNode) => boolean): string {
  if (skip?.(node)) return "";
  const own = node.type === "html" ? node.value!.replace(/<br\s*\/?>/gi, "") : node.value;
  return (own ?? "") + (node.children ?? []).map((child) => plainText(child, skip)).join("");
}

/** The source of `node`, cut loose from the indentation or quote marks around it. */
function looseSource(node: MdNode, source: string): string {
  const { start, end } = node.position!;
  const lines = looseLines(source, start.offset!, end.offset!, start.column);
  // A container closed only by the end of its parent needs a fence of its own.
  const fence = node.type === "containerDirective" ? /^:+/.exec(lines[0]!)?.[0] : undefined;
  const last = lines.at(-1)!.trim();
  const closed = lines.length > 1 && /^:{3,}$/.test(last) && last.length >= (fence?.length ?? 0);
  if (!fence || closed) return lines.join("");
  return `${lines.join("").trimEnd()}${dominantEol(source)}${fence}`;
}

interface MarkdownDoc extends Doc {
  definitions: Map<string, MdNode>;
  /** Source of every link definition the editor does not show, wherever it sits. */
  definitionSource: string;
}

interface ReadOptions {
  /** Link definitions of the original, which the editor's own text lacks. */
  definitionSource?: string;
  /** Content keys of the definitions in the baseline, which the editor can show. */
  written?: ReadonlySet<string>;
  /** Nodes the editor failed to build. */
  unloaded?: readonly SourceRange[];
}

const NO_DEFINITIONS = new Map<string, MdNode>();

/** Content keys of all link definitions in `source`. */
function definitionKeys(source: string): Set<string> {
  const keys = new Set<string>();
  if (!source.includes("]:")) return keys;
  visit(processor.parse(source), "definition", (node) => {
    keys.add(contentKey(node as MdNode, NO_DEFINITIONS));
  });
  return keys;
}

/** Cut markdown into top-level blocks. */
function readBlocks(source: string, options: ReadOptions = {}): MarkdownDoc {
  const { definitionSource: extra = "", unloaded = [], written } = options;
  let blocks = (processor.parse(extra ? `${source}\n\n${extra}` : source) as MdNode).children!;
  const definitions = new Map<string, MdNode>();
  let definitionSource = "";
  let allDefinitions = "";
  const root: MdNode = { type: "root", children: blocks };
  const inlined = written && written.size > 0 ? inlinedDefinitions(root) : undefined;
  const isShown = (def: MdNode): boolean =>
    inlined !== undefined && !inlined.has(def) && written!.has(contentKey(def, NO_DEFINITIONS));
  visit(root as Root, "definition", (node) => {
    const def = node as MdNode;
    if (!definitions.has(def.identifier ?? "")) definitions.set(def.identifier ?? "", def);
    if (extra) return;
    const loose = `${looseSource(def, source)}\n`;
    allDefinitions += loose;
    if (!isShown(def)) definitionSource += loose;
  });
  if (extra) {
    const own = blocks.filter((node) => node.position!.start.offset! < source.length);
    // An unclosed block at the end of `source` took the definitions in.
    if (own.length === blocks.length) return readBlocks(source, { unloaded });
    blocks = own;
  }

  const isHidden = (node: MdNode): boolean => {
    if (node.type === "definition" && !isShown(node)) return true;
    if (unloaded.length === 0 || !node.position) return false;
    const { start, end } = node.position;
    return unloaded.some((range) => range.start <= start.offset! && end.offset! <= range.end);
  };
  const nestedIn = (node: MdNode): HiddenSource[] =>
    (node.children ?? []).flatMap((child) => {
      if (!isHidden(child)) return nestedIn(child);
      const loose = looseSource(child, source);
      return {
        key: contentKey(child, definitions),
        type: child.type,
        source: loose,
        units: readBlocks(loose, { definitionSource: allDefinitions }).units.map(
          (unit) => unit.key,
        ),
      };
    });

  return {
    lines: splitLines(source),
    definitions,
    definitionSource,
    units: blocks.map((node) => {
      const type = `${node.type}${node.type === "containerDirective" ? `/${node.name}` : ""}:`;
      const nested = isHidden(node) ? [] : nestedIn(node);
      const text = type + plainText(node).replace(/\s+/g, "");
      return {
        key: contentKey(node, definitions),
        text,
        shownText: nested.length > 0 ? type + plainText(node, isHidden).replace(/\s+/g, "") : text,
        start: node.position!.start.line - 1,
        end: node.position!.end.line,
        node,
        isHidden: isHidden(node),
        nested,
      };
    }),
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
  aBy: "key" | "text" | "shownText" = by,
): { pairs: [number, number][]; rest: [number[], number[]][] } {
  const pairs: [number, number][] = [];
  const rest: [number[], number[]][] = [];
  let i = 0;
  let j = 0;
  const found = matchRuns(
    as.map((x) => a[x]![aBy]!),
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
const bareText = (text: string): string => text.slice(text.indexOf(":") + 1);

/**
 * Pair the original's blocks with the baseline's. `hidden` lists the original
 * blocks the editor does not show at all.
 */
function alignBaseline(o: Unit[], b: Unit[]): { oOf: Map<number, number>; hidden: Set<number> } {
  const oOf = new Map<number, number>();
  const hidden = new Set([...o.keys()].filter((i) => o[i]!.isHidden));
  let rest: [number[], number[]][] = [[[...o.keys()].filter((i) => !hidden.has(i)), [...b.keys()]]];
  // The editor writes an untouched directive with everything in it, other
  // containers without what it could not load: hence both texts.
  for (const [by, aBy] of [
    ["key", "key"],
    ["text", "text"],
    ["text", "shownText"],
  ] as const) {
    rest = rest.flatMap(([os, bs]) => {
      const found = matchUnits(o, b, os, bs, by, aBy);
      for (const [x, y] of found.pairs) oOf.set(y, x);
      return found.rest;
    });
  }
  for (const [os, bs] of rest) {
    if (os.length === bs.length && os.every((x, i) => typeOf(o[x]!) === typeOf(b[bs[i]!]!))) {
      os.forEach((x, i) => oOf.set(bs[i]!, x));
      continue;
    }
    // The baseline carries this content in blocks of another shape, unless it
    // shares no text with them (a lone `<br>`, which the editor drops).
    const texts = bs.map((y) => bareText(b[y]!.text)).filter(Boolean);
    for (const x of os) {
      const own = bareText(o[x]!.shownText!);
      const carried =
        own !== "" && (texts.join("").includes(own) || texts.some((text) => own.includes(text)));
      if (!carried) hidden.add(x);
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
  /** Hidden source inside original units that no edited unit brings along. */
  lost?: Map<number, HiddenSource[]>;
  /** Spelling of a changed unit (default: the editor's). */
  respell?: (nIndex: number, oIndex: number, bIndex: number) => string[] | null;
}

/** Write every edited unit once, in the original's spelling and spacing where it has one. */
function weave(input: WeaveInput): { text: string; expected: Expected[] } {
  const { n, oOf, from, hidden, eol, plain, respell, lost } = input;
  // Number the original's units without the hidden ones: those are gap content.
  const shown = [...input.o.units.keys()].filter((i) => !hidden.has(i));
  const slotOf = new Map(shown.map((unit, slot) => [unit, slot]));
  const o: Doc = { lines: input.o.lines, units: shown.map((i) => input.o.units[i]!) };
  const hiddenIn: number[][] = Array.from({ length: shown.length + 1 }, () => []);
  const written = new Set(oOf.values());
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
  const putNested = (sources: HiddenSource[]): void => {
    for (const { source, units } of sources) {
      putBlankLine();
      put(splitLines(source));
      for (const key of units) expected.push({ key, n: null });
    }
    if (sources.length > 0) putBlankLine();
  };
  const flushHidden = (last: number): void => {
    for (; nextGap <= last; nextGap++) {
      const removed = shown[nextGap - 1];
      if (removed !== undefined && !written.has(removed)) putNested(lost?.get(removed) ?? []);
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

    const asEdited = unitLines(n, i).map((line) => toEol(line, eol));
    if (at !== null && source!.how !== "changed" && !plain.has(i)) {
      put(unitLines(o, at));
      expected.push({ key: o.units[at]!.key, n: i });
    } else {
      const respelled = at !== null && !plain.has(i) ? respell?.(i, oIndex!, source!.b) : null;
      put(respelled ?? asEdited);
      if (at !== null) keepEnding(unitLines(o, at).at(-1)!);
      expected.push({ key: unit.key, n: i });
      // The new spelling lacks what the editor could not load inside the
      // original block; keep that source right behind it.
      const behind = (at !== null && lost?.get(oIndex!)) || [];
      putNested(behind);
      if (behind.length > 0) {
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
  unloaded: readonly SourceRange[];
  o: MarkdownDoc;
  b: MarkdownDoc;
  oOf: Map<number, number>;
  hidden: Set<number>;
}

/** The last alignment: `original` and `baseline` stay the same for a whole editing session. */
let lastAlignment: Alignment | null = null;

function alignmentFor(
  original: string,
  baseline: string,
  unloaded: readonly SourceRange[],
): Alignment {
  if (
    lastAlignment?.original === original &&
    lastAlignment.baseline === baseline &&
    lastAlignment.unloaded === unloaded
  ) {
    return lastAlignment;
  }
  const o = readBlocks(original, { unloaded, written: definitionKeys(baseline) });
  const b = readBlocks(baseline, { definitionSource: o.definitionSource });
  lastAlignment = { original, baseline, unloaded, o, b, ...alignBaseline(o.units, b.units) };
  return lastAlignment;
}

/**
 * The hidden source of every original unit in `sources` that is not among the
 * edited units `inN`. A unit's own counterpart (`nOf`) is searched first.
 */
function findLost(
  sources: Map<number, HiddenSource[]>,
  n: MarkdownDoc,
  inN: number[],
  nOf: Map<number, number>,
): Map<number, HiddenSource[]> {
  const lost = new Map<number, HiddenSource[]>();
  if (sources.size === 0) return lost;
  const wanted = [...sources.values()].flat();
  const types = new Set(wanted.map((hidden) => hidden.type));
  const keys = new Set(wanted.map((hidden) => hidden.key));
  const keysIn = (node: MdNode): string[] => {
    const own = types.has(node.type) ? contentKey(node, n.definitions) : "";
    return keys.has(own) ? [own] : (node.children ?? []).flatMap(keysIn);
  };
  const present = new Map(inN.map((i) => [i, keysIn(n.units[i]!.node!)]));
  const take = (from: string[] | undefined, key: string): boolean => {
    const at = from?.indexOf(key) ?? -1;
    if (at >= 0) from!.splice(at, 1);
    return at >= 0;
  };
  for (const [oIndex, hidden] of sources) {
    const own = present.get(nOf.get(oIndex) ?? -1);
    lost.set(
      oIndex,
      hidden.filter(({ key }) => !take(own, key)),
    );
  }
  for (const [oIndex, hidden] of lost) {
    lost.set(
      oIndex,
      hidden.filter(({ key }) => ![...present.values()].some((from) => take(from, key))),
    );
  }
  return lost;
}

/** `edited` as it is, followed by all hidden source that is not in it. */
function appendHidden(o: MarkdownDoc, hidden: Set<number>, edited: string, eol: string): string {
  const sources = new Map<number, HiddenSource[]>();
  o.units.forEach((unit, i) => {
    if (hidden.has(i)) {
      const { key, node } = unit;
      const source = unitLines(o, i).join("").trimEnd();
      sources.set(i, [{ key, type: node!.type, source, units: [key] }]);
    } else if (unit.nested!.length > 0) sources.set(i, unit.nested!);
  });
  const text = toEol(edited, eol);
  if (sources.size === 0) return text;
  const n = readBlocks(edited, { definitionSource: o.definitionSource });
  const lost = [...findLost(sources, n, [...n.units.keys()], new Map()).values()].flat();
  if (lost.length === 0) return text;
  return (
    [text.trimEnd(), ...lost.map(({ source }) => source)].filter(Boolean).join(eol + eol) + eol
  );
}

/** How often the merge may give up original spelling around a clash before it gives up. */
const MAX_REPAIRS = 6;

/** The original, read once per editing session of an oversized document. */
let lastOversized: {
  original: string;
  unloaded: readonly SourceRange[];
  o: MarkdownDoc;
} | null = null;

const NONE: readonly SourceRange[] = [];

/** Split off a byte order mark, which the parser would not count in its offsets. */
export function splitBom(markdown: string): { bom: string; text: string } {
  const bom = markdown.startsWith("\uFEFF") ? "\uFEFF" : "";
  return { bom, text: markdown.slice(bom.length) };
}

/**
 * Merge a WYSIWYG serialization back onto the original source, keeping
 * original bytes for everything the user didn't touch. `unloaded` are the ranges
 * of `original` (not counting a byte order mark and the frontmatter) that the
 * editor failed to show.
 */
export function mergeNormalizedEdit(
  original: string,
  baseline: string,
  edited: string,
  unloaded: readonly SourceRange[] = NONE,
): string {
  if (baseline === edited) return original;
  const { bom, text } = splitBom(original);
  const o = splitFrontmatter(text);
  const b = splitFrontmatter(splitBom(baseline).text);
  const n = splitFrontmatter(splitBom(edited).text);
  if (o.frontmatter === "" || toEol(o.frontmatter, "\n") !== b.frontmatter) {
    const eol = dominantEol(text);
    return bom + mergeText(text, splitBom(baseline).text, splitBom(edited).text, unloaded, eol);
  }
  // A body of one line or none does not tell which line ending the file uses.
  const eol = dominantEol(/[\r\n]/.test(o.body) ? o.body : text);
  const body = mergeText(o.body, b.body, n.body, unloaded, eol);
  return bom + joinFrontmatter(o.frontmatter, body, eol);
}

function mergeText(
  original: string,
  baseline: string,
  edited: string,
  unloaded: readonly SourceRange[],
  eol: string,
): string {
  // `]:` may be a link definition inside a directive, which goes with its text.
  if (original === baseline && unloaded.length === 0 && !original.includes("]:")) {
    return toEol(edited, eol);
  }

  if ([original, baseline, edited].some((s) => splitLines(s).length > MAX_DIFF_LINES)) {
    if (lastOversized?.original !== original || lastOversized.unloaded !== unloaded) {
      lastOversized = { original, unloaded, o: readBlocks(original, { unloaded }) };
    }
    const { o } = lastOversized;
    const hidden = new Set([...o.units.keys()].filter((i) => o.units[i]!.isHidden));
    return appendHidden(o, hidden, edited, eol);
  }

  const { o, b, oOf: oOfBaseline, hidden } = alignmentFor(original, baseline, unloaded);
  if (o.units.length === 0) return toEol(edited, eol);
  const { definitionSource } = o;
  const n = readBlocks(edited, { definitionSource });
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
    const { units } = readBlocks(text, { definitionSource });
    return units.length === 1 && units[0]!.key === n.units[i]!.key ? splitLines(text) : null;
  };
  const respelled = new Map<number, string[] | null>();
  const respellOnce = (i: number, oIndex: number, bIndex: number): string[] | null => {
    if (!respelled.has(i)) respelled.set(i, respell(i, oIndex, bIndex));
    return respelled.get(i)!;
  };

  const nested = new Map<number, HiddenSource[]>();
  o.units.forEach((unit, i) => {
    if (!hidden.has(i) && unit.nested!.length > 0) nested.set(i, unit.nested!);
  });
  const nOf = new Map([...oOf].map(([i, oIndex]) => [oIndex, i]));
  /** Hidden source of the original units that are not written in their original spelling. */
  const lostNow = (): Map<number, HiddenSource[]> => {
    const asEdited = (i: number): boolean =>
      !oOf.has(i) || from.get(i)!.how === "changed" || plain.has(i);
    const open = [...nested].filter(([oIndex]) => asEdited(nOf.get(oIndex) ?? -1));
    return findLost(new Map(open), n, [...n.units.keys()].filter(asEdited), nOf);
  };

  const plain = new Set<number>();
  // A `---` rule moved to the first line would open frontmatter.
  const first = oOf.get(0);
  if (first && unitLines(o, first)[0]!.startsWith("---")) plain.add(0);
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
      lost: lostNow(),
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
  return appendHidden(o, hidden, edited, eol);
}
