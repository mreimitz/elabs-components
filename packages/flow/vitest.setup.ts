import "@testing-library/jest-dom/vitest";

/*
 * What a real `<ReactFlow>` needs to draw its EDGES under jsdom. jsdom has no layout, so
 * React Flow cannot measure a node, and it skips every edge of an unmeasured node without
 * an error: nodes render, edges do not, and the suite stays green. All three parts are
 * needed: an observer that reports each element it is given, `DOMMatrixReadOnly` (read for
 * the zoom while measuring), and a non-zero `offsetWidth`/`offsetHeight`. Only elements in
 * a canvas get a box; everything else keeps jsdom's 0 × 0.
 *
 * The boxes are made up. Assert on which edges exist, their attributes, stroke width and
 * labels; never on path coordinates or handle positions, which belong in a story.
 *
 * `packages/process/vitest.setup.ts` carries the same block: sharing it would take an
 * export from this package, and test setup stays out of what we publish.
 */
class ResizeObserverStub implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    if (!target.closest(".react-flow")) return;
    this.callback([{ target } as ResizeObserverEntry], this);
  }
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverStub;

globalThis.DOMMatrixReadOnly = class {
  m22: number;
  constructor(transform = "") {
    this.m22 = Number(/scale\(([\d.]+)\)/.exec(transform)?.[1] ?? 1);
  }
} as unknown as typeof DOMMatrixReadOnly;

const canvasBox = (element: HTMLElement, canvas: number, inside: number) =>
  element.classList.contains("react-flow") ? canvas : element.closest(".react-flow") ? inside : 0;
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: {
    configurable: true,
    get(this: HTMLElement) {
      return canvasBox(this, 800, 160);
    },
  },
  offsetHeight: {
    configurable: true,
    get(this: HTMLElement) {
      return canvasBox(this, 600, 60);
    },
  },
});
