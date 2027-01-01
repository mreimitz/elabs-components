export function computeSeriesBarWidth(input: {
  innerWidth: number;
  dataLength: number;
  columnWidth: number;
  seriesCount: number;
  composedBarSize?: number;
  composedMaxBarSize?: number;
  composedBarGap?: number;
  stacked?: boolean;
}): number {
  const {
    innerWidth,
    dataLength,
    columnWidth,
    seriesCount,
    composedBarSize,
    composedMaxBarSize,
    composedBarGap = 4,
    stacked = false,
  } = input;

  const gap = composedBarGap;
  const groupCount = stacked ? 1 : Math.max(1, seriesCount);
  let slot = columnWidth;
  if (slot <= 0) {
    slot = dataLength < 2 ? innerWidth : innerWidth / (dataLength - 1);
  }

  let width =
    composedBarSize ?? Math.min(slot * 0.88, composedMaxBarSize ?? Number.POSITIVE_INFINITY);
  if (composedMaxBarSize != null) {
    width = Math.min(width, composedMaxBarSize);
  }
  if (groupCount > 1) {
    const maxGroup = slot * 0.92;
    const needed = groupCount * width + (groupCount - 1) * gap;
    if (needed > maxGroup && maxGroup > 0) {
      width = Math.max(4, (maxGroup - (groupCount - 1) * gap) / groupCount);
    }
  }

  return Math.max(2, width);
}

/** Drawn width of the whole bar group at one x: every grouped bar and its gaps, or one stacked bar. */
export function computeSeriesBarGroupWidth(input: {
  barWidth: number;
  seriesCount: number;
  gap?: number;
  stacked?: boolean;
}): number {
  const { barWidth, seriesCount, gap = 4, stacked = false } = input;
  if (stacked || seriesCount <= 1) {
    return barWidth;
  }
  return seriesCount * barWidth + (seriesCount - 1) * gap;
}

/**
 * How far the x range moves in at each end so the first and last bar group stay
 * inside the plot: half a slot, or half the group when it is wider than its slot
 * (an explicit `barSize`, or the minimum bar width on dense data). At most a
 * quarter of the plot, the inset two columns get anyway, so the points always
 * keep half the plot; a group wider than half the plot overhangs by the rest.
 */
export function computeSeriesBarInset(input: {
  innerWidth: number;
  slotCount: number;
  groupWidth: number;
}): number {
  const { innerWidth, slotCount, groupWidth } = input;
  if (slotCount < 2) {
    return 0;
  }
  return Math.max(innerWidth / (2 * slotCount), Math.min(groupWidth / 2, innerWidth / 4));
}
