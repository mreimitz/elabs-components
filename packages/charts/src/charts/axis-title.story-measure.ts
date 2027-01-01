/**
 * axis-title.story-measure.ts — STORY-ONLY. Measures an axis title against the
 * axis' top tick label in a real browser (#515); jsdom has no layout.
 */

/** One vertical axis: its title's painted box and its highest tick label's box. */
export interface TitleTickBoxes {
  side: string;
  /** Overlap of the two boxes in px², `0` when they are clear of each other. */
  overlap: number;
  /** How far the title sticks out above its chart, in px (`0` = not clipped). */
  aboveChart: number;
}

/** Every titled vertical axis under `root`, measured. */
export function measureTitleVsTopTick(root: HTMLElement): TitleTickBoxes[] {
  return [...root.querySelectorAll<HTMLElement>('[data-slot="y-axis"]')].flatMap((axis) => {
    const title = axis.querySelector<HTMLElement>('[data-slot="axis-title"]');
    const text = title?.querySelector("span, text");
    const ticks = [...axis.querySelectorAll<HTMLElement>(":scope > div:first-child > div > span")];
    if (!title || !text || ticks.length === 0) return [];
    const box = text.getBoundingClientRect();
    const top = ticks
      .map((tick) => tick.getBoundingClientRect())
      .reduce((highest, tick) => (tick.top < highest.top ? tick : highest));
    const w = Math.min(box.right, top.right) - Math.max(box.left, top.left);
    const h = Math.min(box.bottom, top.bottom) - Math.max(box.top, top.top);
    return [
      {
        side: title.dataset.side ?? "",
        overlap: w > 0 && h > 0 ? w * h : 0,
        aboveChart: Math.max(0, axis.getBoundingClientRect().top - box.top),
      },
    ];
  });
}
