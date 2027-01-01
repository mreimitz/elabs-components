/** The activities an edge runs behind: a sample of its path strictly inside a card. */
export function routeCrossings(canvasElement: HTMLElement, path: SVGPathElement): string[] {
  const ctm = path.getScreenCTM()!;
  const cards = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="flow-node"]')];
  const hits = new Set<string>();
  const length = path.getTotalLength();
  for (let at = 0; at <= length; at += 4) {
    const { x, y } = path.getPointAtLength(at).matrixTransform(ctm);
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      if (x > box.left + 2 && x < box.right - 2 && y > box.top + 2 && y < box.bottom - 2) {
        hits.add(card.textContent ?? "?");
      }
    }
  }
  return [...hits];
}
