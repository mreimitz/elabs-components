/**
 * How a comparison reaches the process map (RM-064).
 *
 * The comparison twin of `conformance-overlay/conformance-state.ts`, and it travels the same
 * way: `ProcessMap` folds one entry into every node and edge AFTER the model and the layout,
 * so comparing never re-derives a metric or moves a node.
 *
 * ## Never colour alone (WCAG 1.4.1)
 *
 * | state    | glyph           | activity outline | transition line            |
 * | -------- | --------------- | ---------------- | -------------------------- |
 * | `common` | check           | solid            | plain                      |
 * | `aOnly`  | hollow diamond  | dashed           | hollow: two parallel rails |
 * | `bOnly`  | filled diamond  | dotted           | beaded: dots on the line   |
 *
 * A transition deliberately has no dash of its own. Dashed already means "back edge" there,
 * and the conformance overlay owns the other dash patterns, so a comparison changes the
 * line's BODY instead. The two read independently: a back edge that exists only in A is a
 * dashed line with a hollow body.
 */
import { Check, Diamond, type LucideIcon } from "lucide-react";
import type { DiffState } from "../core/diff-graphs";
import { EDGE_KEY_SEPARATOR } from "../core/discover-graph";
import type { ProcessMapEdge, ProcessMapNode } from "../process-map/map-model";
import { DIFF_STATE_TOKEN } from "./diff-to-graph";

/** One activity's or transition's place in a comparison. */
export interface ProcessMapComparisonEntry {
  state: DiffState;
  /**
   * B relative to A in the metric the map paints, as a signed fraction (`1.8` = +180%).
   * Omitted for a one-sided element and when A measured nothing to divide by.
   */
  change?: number;
}

/** What `ProcessMap`'s `comparison` prop takes. Usually built by `ProcessCompare`. */
export interface ProcessMapComparison {
  /** How side A is named ("Before"). */
  aLabel: string;
  /** How side B is named ("After"). */
  bLabel: string;
  /** Keyed by activity id. An activity absent here is drawn without a comparison mark. */
  activities: ReadonlyMap<string, ProcessMapComparisonEntry>;
  /** Keyed by `processEdgeId(source, target)`. */
  transitions: ReadonlyMap<string, ProcessMapComparisonEntry>;
}

/** Everything that encodes one state, colour included. */
export interface DiffStateEncoding {
  /** Stable glyph name, mirrored to `data-glyph` so a test can assert distinctness. */
  glyph: "check" | "diamond-hollow" | "diamond-filled";
  icon: LucideIcon;
  filled: boolean;
  /** An activity card's outline. */
  outline: "solid" | "dashed" | "dotted";
  /** A transition's line body. */
  line: "plain" | "hollow" | "beaded";
  /** CSS colour reference for a stroke, a glyph or a `--border` override. */
  colorVar: string;
}

/** Every state, in legend order. */
export const DIFF_STATES: readonly DiffState[] = ["common", "aOnly", "bOnly"];

/** The single source of truth for how each state looks. */
export const DIFF_STATE_ENCODING: Readonly<Record<DiffState, DiffStateEncoding>> = Object.freeze({
  common: {
    glyph: "check",
    icon: Check,
    filled: false,
    outline: "solid",
    line: "plain",
    colorVar: `var(${DIFF_STATE_TOKEN.common})`,
  },
  aOnly: {
    glyph: "diamond-hollow",
    icon: Diamond,
    filled: false,
    outline: "dashed",
    line: "hollow",
    colorVar: `var(${DIFF_STATE_TOKEN.aOnly})`,
  },
  bOnly: {
    glyph: "diamond-filled",
    icon: Diamond,
    filled: true,
    outline: "dotted",
    line: "beaded",
    colorVar: `var(${DIFF_STATE_TOKEN.bOnly})`,
  },
});

/** Translator shape this module needs: the same signature `useLocale()` returns. */
export type Translate = (key: string, vars?: Record<string, string | number>) => string;
type FormatNumber = (value: number, options?: Intl.NumberFormatOptions) => string;

/**
 * The localized word for one state. The two single-sided states name the OWNING side by its
 * host-supplied label ("Before only", "After only") rather than a generic "A"/"B".
 */
export function diffStateSuffix(
  state: DiffState,
  aLabel: string,
  bLabel: string,
  t: Translate,
): string {
  if (state === "common") return t("process.compare.diffSuffixCommon");
  return t("process.compare.diffSuffixOnly", { label: state === "aOnly" ? aLabel : bLabel });
}

/** One entry, in words. */
export interface DiffReading {
  state: DiffState;
  /** "common", "Before only", "After only". */
  word: string;
  /** "+180%". Absent when there is no change to state. */
  changeText?: string;
  /** What joins the element's accessible name: "common, +180% compared with Before". */
  name: string;
}

/** Put one entry into words, for the map, its accessible names and the table twin. */
export function readDiff(
  entry: ProcessMapComparisonEntry,
  { aLabel, bLabel }: Pick<ProcessMapComparison, "aLabel" | "bLabel">,
  t: Translate,
  formatNumber: FormatNumber,
): DiffReading {
  const word = diffStateSuffix(entry.state, aLabel, bLabel, t);
  if (entry.change === undefined) return { state: entry.state, word, name: word };
  const percent = formatNumber(entry.change, {
    style: "percent",
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  });
  // "±0%": a bare "0%" beside a count would read as a share, not as "no change".
  const changeText = Math.round(entry.change * 100) === 0 ? `±${percent}` : percent;
  return {
    state: entry.state,
    word,
    changeText,
    name: `${word}, ${t("process.compare.changeName", { change: changeText, label: aLabel })}`,
  };
}

/** Look one activity up. */
export function activityDiff(
  comparison: ProcessMapComparison,
  activity: string,
): ProcessMapComparisonEntry | undefined {
  return comparison.activities.get(activity);
}

/** Look one transition up. */
export function transitionDiff(
  comparison: ProcessMapComparison,
  source: string,
  target: string,
): ProcessMapComparisonEntry | undefined {
  return comparison.transitions.get(`${source}${EDGE_KEY_SEPARATOR}${target}`);
}

/**
 * A map node with its reading folded in: `data.diff` for the mark, the outline and the
 * printed change, `data-diff-state` on React Flow's own node element, and the words on the
 * accessible name.
 */
export function withActivityDiff(node: ProcessMapNode, diff: DiffReading): ProcessMapNode {
  return {
    ...node,
    data: { ...node.data, diff },
    ariaLabel: node.ariaLabel ? `${node.ariaLabel}, ${diff.name}` : diff.name,
    domAttributes: {
      ...node.domAttributes,
      "data-diff-state": diff.state,
    } as ProcessMapNode["domAttributes"],
  };
}

/** A map edge with its reading folded in. See {@link withActivityDiff}. */
export function withTransitionDiff(edge: ProcessMapEdge, diff: DiffReading): ProcessMapEdge {
  const ariaLabel = edge.ariaLabel ? `${edge.ariaLabel}, ${diff.name}` : diff.name;
  return {
    ...edge,
    ariaLabel,
    data: edge.data ? { ...edge.data, diff, ariaLabel } : edge.data,
  };
}
