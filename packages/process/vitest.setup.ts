import "@testing-library/jest-dom/vitest";

// What a real `<ReactFlow>` needs to draw its EDGES under jsdom: the same block as
// `packages/flow/vitest.setup.ts`, which explains each part and what a test may assert on.
// Outside a canvas the observer never reports, which is all Radix's `useSize` (the Slider
// behind `AbstractionControls`) needs to mount.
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

// jsdom does not implement the Pointer Events capture API. Radix's `Select`
// (behind `MetricLayerSwitch`) calls `target.hasPointerCapture` from its
// pointer handlers, which throws under jsdom and aborts the interaction
// before the option list ever opens/selects. Standard no-op stubs — this is
// the package's first test to drive a Radix `Select` option click, so no
// sibling package's setup has this yet.
if (typeof Element.prototype.hasPointerCapture !== "function") {
  Element.prototype.hasPointerCapture = () => false;
}
if (typeof Element.prototype.setPointerCapture !== "function") {
  Element.prototype.setPointerCapture = () => {};
}
if (typeof Element.prototype.releasePointerCapture !== "function") {
  Element.prototype.releasePointerCapture = () => {};
}
if (typeof Element.prototype.scrollIntoView !== "function") {
  Element.prototype.scrollIntoView = () => {};
}
