/**
 * bar-group-rows.ts — the row arithmetic of a bar chart's `groupBy` (RM-113). Pure and apart
 * from `bar-groups.tsx`, which draws the headers, so `validateChartSpec` can read it without
 * loading a chart.
 */

import { groupRows } from "./group-rows";

/** Marks a synthetic group-header row; its value is the group name. */
export const BAR_GROUP_HEADER_KEY = "__barGroupHeader";

const HEADER_CATEGORY_PREFIX = "⁣group:";

/** The category value a header row carries — unique, and never a real label. */
export function barGroupHeaderCategory(name: string): string {
  return `${HEADER_CATEGORY_PREFIX}${name}`;
}

export function isBarGroupHeaderCategory(category: string): boolean {
  return category.startsWith(HEADER_CATEGORY_PREFIX);
}

export function isBarGroupHeaderRow(row: Record<string, unknown> | undefined): boolean {
  return row !== undefined && typeof row[BAR_GROUP_HEADER_KEY] === "string";
}

/**
 * Rows in group order. `withHeaders` (horizontal bars) inserts one header
 * row before each group; otherwise the rows are only regrouped.
 */
export function arrangeBarGroups(
  rows: readonly Record<string, unknown>[],
  groupBy: string,
  xDataKey: string,
  withHeaders: boolean,
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const group of groupRows(rows, (row) => row[groupBy])) {
    if (withHeaders) {
      out.push({
        [xDataKey]: barGroupHeaderCategory(group.name),
        [BAR_GROUP_HEADER_KEY]: group.name,
      });
    }
    out.push(...group.rows);
  }
  return out;
}
