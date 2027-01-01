import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProcessMapPane, ProcessMapPaneState } from "../process-map/process-map-viewport";
import { createViewportSync, followViewport } from "./viewport-sync";

const state = (over: Partial<ProcessMapPaneState> = {}): ProcessMapPaneState => ({
  viewport: { x: 0, y: 0, zoom: 1 },
  width: 400,
  height: 300,
  minZoom: 0.1,
  maxZoom: 2,
  ...over,
});

const centre = ({ viewport, width, height }: ProcessMapPaneState) => [
  (width / 2 - viewport.x) / viewport.zoom,
  (height / 2 - viewport.y) / viewport.zoom,
];

describe("followViewport", () => {
  it("moves the other centre the same distance in the process, whatever the pane sizes", () => {
    const own = state({ width: 900, height: 200, viewport: { x: 30, y: -20, zoom: 0.5 } });
    const next = followViewport(state(), state({ viewport: { x: -120, y: 40, zoom: 1 } }), own);
    const [x0, y0] = centre(own);
    const [x1, y1] = centre({ ...own, viewport: next });
    expect([x1! - x0!, y1! - y0!]).toEqual([120, -40]);
    expect(next.zoom).toBe(0.5);
  });

  it("scales the other zoom by the same factor and keeps it inside its limits", () => {
    const own = state({ viewport: { x: 0, y: 0, zoom: 1.5 } });
    expect(followViewport(state(), state({ viewport: { x: 0, y: 0, zoom: 0.5 } }), own).zoom).toBe(
      0.75,
    );
    expect(followViewport(state(), state({ viewport: { x: 0, y: 0, zoom: 2 } }), own).zoom).toBe(2);
  });
});

describe("createViewportSync", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    document.body.replaceChildren();
  });

  function setup() {
    const link = createViewportSync();
    const pane = (over: Partial<ProcessMapPaneState> = {}) => {
      const element = document.createElement("div");
      document.body.append(element);
      const current = state(over);
      const self: ProcessMapPane & { current: ProcessMapPaneState } = {
        element,
        current,
        read: () => ({ ...self.current }),
        // Like React Flow: moving a pane reports the move, synchronously.
        apply: vi.fn((viewport) => {
          self.current = { ...self.current, viewport };
          link.moved(self);
        }),
        fitted: () => ({ x: 7, y: 7, zoom: over.width === 800 ? 0.4 : 0.9 }),
      };
      cleanups.push(link.register(self));
      return self;
    };
    return { link, a: pane(), b: pane({ width: 800 }) };
  }
  const touch = (element: Element, type = "wheel") =>
    element.dispatchEvent(new Event(type, { bubbles: true }));

  it("moves the other map once per move and never answers itself", () => {
    const { a, b } = setup();
    touch(a.element);
    a.apply({ x: -50, y: 0, zoom: 1 });
    a.apply({ x: -80, y: 0, zoom: 1 });
    expect(a.apply).toHaveBeenCalledTimes(2);
    expect(b.apply).toHaveBeenCalledTimes(2);
    expect(b.current.viewport).toEqual({ x: -80, y: 0, zoom: 1 });
  });

  it("lets either map drive, in turn", () => {
    const { a, b } = setup();
    touch(a.element, "pointerdown");
    a.apply({ x: -50, y: 0, zoom: 1 });
    touch(b.element, "focusin");
    b.apply({ x: -60, y: 0, zoom: 1 });
    expect(a.current.viewport.x).toBe(-60);
  });

  it("leaves both alone while nobody touches a map, or while one re-fits itself", () => {
    const { link, a, b } = setup();
    a.apply({ x: -50, y: 0, zoom: 1 });
    touch(a.element);
    link.reframing();
    a.apply({ x: -90, y: 0, zoom: 1 });
    touch(a.element);
    touch(document.body, "pointerdown");
    a.apply({ x: 0, y: 0, zoom: 1 });
    expect(b.apply).not.toHaveBeenCalled();
  });

  it("returns to the same place after the other map hit its zoom limit", () => {
    const { a, b } = setup();
    b.current = state({ width: 800, viewport: { x: 10, y: 20, zoom: 1.8 } });
    touch(a.element);
    a.apply({ x: 0, y: 0, zoom: 1.9 });
    expect(b.current.viewport.zoom).toBe(2);
    a.apply({ x: 0, y: 0, zoom: 1 });
    expect(b.current.viewport.x).toBeCloseTo(10);
    expect(b.current.viewport.zoom).toBeCloseTo(1.8);
  });

  it("fits each map to its own content when one is fitted", () => {
    const { a, b } = setup();
    touch(a.element, "click");
    a.apply({ x: 7, y: 7, zoom: 0.9 });
    expect(b.current.viewport).toEqual({ x: 7, y: 7, zoom: 0.4 });
  });

  it("stops listening once every map is gone", () => {
    const { a } = setup();
    const remove = vi.spyOn(document, "removeEventListener");
    for (const cleanup of cleanups.splice(0)) cleanup();
    expect(remove).toHaveBeenCalledWith("wheel", expect.any(Function), { capture: true });
    touch(a.element);
    remove.mockRestore();
  });
});
