/**
 * axis-title.story-measure.ts — STORY-ONLY. Measures a value axis in a real
 * browser: its title against its top tick label (#515), and the pixel rows its
 * tick labels sit on (#483). jsdom has no layout.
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

/**
 * The pixel rows (centre of each tick label, px from the axis' own top) of the
 * value axis on `side`. Measured from the painted boxes, never from a style
 * property: the axis moves its ticks with `transform`, so reading `top` gives
 * 0 for every tick and two axes always look aligned.
 */
export function measureTickRows(root: HTMLElement, side: "left" | "right"): number[] {
  const axis = [...root.querySelectorAll<HTMLElement>('[data-slot="y-axis"]')].find((el) => {
    const column = el.firstElementChild as HTMLElement | null;
    return column?.style[side] === "0px";
  });
  if (!axis) return [];
  const { top } = axis.getBoundingClientRect();
  return [...axis.querySelectorAll<HTMLElement>(":scope > div:first-child > div")].map((tick) => {
    const box = tick.getBoundingClientRect();
    return Math.round(box.top + box.height / 2 - top);
  });
}
