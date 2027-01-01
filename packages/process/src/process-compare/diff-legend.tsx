"use client";

/**
 * The key for a superimposed comparison (RM-064), and the one-state mark the table twin
 * prints. Flow's `Legend` keys by a coloured dot alone; each entry here shows the glyph, the
 * activity outline and the transition line of its state, all read from the one
 * {@link DIFF_STATE_ENCODING} table the map draws from. HTML and Lucide glyphs only.
 */
import { forwardRef, type HTMLAttributes } from "react";
import { useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import type { DiffState } from "../core/diff-graphs";
import { DIFF_STATE_ENCODING, DIFF_STATES, diffStateSuffix } from "./diff-state";

/** A state's glyph, in its colour. Decorative: the word always stands beside it. */
export function DiffGlyph({ state, className }: { state: DiffState; className?: string }) {
  const { icon: Glyph, filled, colorVar } = DIFF_STATE_ENCODING[state];
  return (
    <Glyph
      aria-hidden="true"
      className={cn("shrink-0", className)}
      strokeWidth={filled ? 2 : 3}
      style={{ color: colorVar, fill: filled ? colorVar : "none" }}
    />
  );
}

/** Glyph + word, as a table cell prints one state. */
export function DiffStateMark({ state, word }: { state: DiffState; word: string }) {
  return (
    <span
      data-slot="diff-state-mark"
      data-diff-state={state}
      data-glyph={DIFF_STATE_ENCODING[state].glyph}
      className="inline-flex min-w-0 items-center gap-1.5"
    >
      <DiffGlyph state={state} className="size-3.5" />
      {word}
    </span>
  );
}

/** A short sample of the state's transition line. */
function LineSample({ state }: { state: DiffState }) {
  const { line, colorVar } = DIFF_STATE_ENCODING[state];
  if (line === "hollow") {
    return (
      <span
        aria-hidden="true"
        data-slot="diff-legend-line"
        className="h-1.5 w-8 shrink-0 border-y-2"
        style={{ borderColor: colorVar }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-slot="diff-legend-line"
      className="relative flex h-1.5 w-8 shrink-0 items-center justify-between px-1"
    >
      <span
        className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2"
        style={{ background: colorVar }}
      />
      {line === "beaded"
        ? ["start", "middle", "end"].map((bead) => (
            <span
              key={bead}
              className="relative size-1.5 rounded-full"
              style={{ background: colorVar }}
            />
          ))
        : null}
    </span>
  );
}

const OUTLINE_CLASS = {
  solid: "border-solid",
  dashed: "border-dashed",
  dotted: "border-dotted",
} as const;

export interface DiffLegendProps extends HTMLAttributes<HTMLDivElement> {
  aLabel: string;
  bLabel: string;
}

/** The three-state key, plus one line saying what the percentages compare. */
export const DiffLegend = forwardRef<HTMLDivElement, DiffLegendProps>(function DiffLegend(
  { aLabel, bLabel, className, ...props },
  ref,
) {
  const { t } = useLocale();
  const title = t("process.compare.legendTitle");
  return (
    <div
      ref={ref}
      role="group"
      aria-label={title}
      data-slot="diff-legend"
      className={cn(
        "flex flex-col gap-1.5 rounded-lg bg-surface-elevated p-3 text-caption shadow-ring-sm",
        className,
      )}
      {...props}
    >
      <div aria-hidden="true" className="font-medium text-foreground">
        {title}
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-muted-foreground">
        {DIFF_STATES.map((state) => {
          const encoding = DIFF_STATE_ENCODING[state];
          return (
            <li
              key={state}
              data-slot="diff-legend-item"
              data-diff-state={state}
              data-glyph={encoding.glyph}
              data-outline={encoding.outline}
              data-line={encoding.line}
              className="flex items-center gap-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-8 shrink-0 items-center justify-center rounded-sm border",
                  OUTLINE_CLASS[encoding.outline],
                )}
                style={{ borderColor: encoding.colorVar }}
              >
                <DiffGlyph state={state} className="size-3" />
              </span>
              <LineSample state={state} />
              <span>{diffStateSuffix(state, aLabel, bLabel, t)}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground">{t("process.compare.changeNote", { aLabel, bLabel })}</p>
    </div>
  );
});
