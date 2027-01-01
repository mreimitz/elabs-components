import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CSSProperties } from "react";
import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  AffordanceHint,
  SurfaceTour,
  SurfaceTourActions,
  type SurfaceTourTab,
} from "./surface-tour";

function makeTabs(prefetch = vi.fn()): SurfaceTourTab[] {
  return [
    { id: "one", label: "One", useCase: "First surface.", render: () => <p>Surface one</p> },
    { id: "two", label: "Two", render: () => <p>Surface two</p>, prefetch },
    { id: "three", label: "Three", render: () => <p>Surface three</p>, hint: "Try me" },
  ];
}

describe("SurfaceTour", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("renders the default tab with data-slots and only mounts the active surface", () => {
    const { container } = render(<SurfaceTour title="Tour" tabs={makeTabs()} />);
    expect(container.querySelector('[data-slot="surface-tour"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="surface-tour-frame"]')).not.toBeNull();
    expect(screen.getByText("Surface one")).toBeInTheDocument();
    expect(screen.queryByText("Surface two")).toBeNull();
    expect(screen.getByText("First surface.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Tour" })).toBeInTheDocument();
  });

  it("switches tabs, unmounts the previous surface and writes the hash without a history entry", async () => {
    const onTabChange = vi.fn();
    render(<SurfaceTour tabs={makeTabs()} hashKey="tour" onTabChange={onTabChange} />);
    const before = window.history.length;
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Two" }), { button: 0, ctrlKey: false });
    await waitFor(() => expect(screen.getByText("Surface two")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Surface one")).toBeNull());
    expect(onTabChange).toHaveBeenCalledWith("two");
    expect(window.location.hash).toBe("#tour=two");
    expect(window.history.length).toBe(before);
  });

  it("opens the tab named in the hash on mount", async () => {
    window.history.replaceState(null, "", "/#tour=three");
    Element.prototype.scrollIntoView = vi.fn();
    render(<SurfaceTour tabs={makeTabs()} hashKey="tour" />);
    await waitFor(() => expect(screen.getByText("Surface three")).toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Three" })).toHaveAttribute("aria-selected", "true");
  });

  it("prefetches a tab's code once on hover or focus", () => {
    const prefetch = vi.fn();
    render(<SurfaceTour tabs={makeTabs(prefetch)} />);
    const tab = screen.getByRole("tab", { name: "Two" });
    fireEvent.pointerEnter(tab);
    fireEvent.focus(tab);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });
});

describe("SurfaceTour hash changes after load", () => {
  const scrollIntoView = vi.fn();
  const selected = () => screen.getByRole("tab", { selected: true }).textContent;
  /** Sets the hash and waits until its `hashchange` has been delivered. */
  const go = (navigate: () => void) =>
    act(async () => {
      const delivered = new Promise((resolve) =>
        window.addEventListener("hashchange", resolve, { once: true }),
      );
      navigate();
      await delivered;
    });

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it("follows a later hash change, with the latest tabs and callback", async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const view = render(<SurfaceTour tabs={makeTabs()} hashKey="tour" onTabChange={first} />);
    const more = [...makeTabs(), { id: "four", label: "Four", render: () => <p>Surface four</p> }];
    view.rerender(<SurfaceTour tabs={more} hashKey="tour" onTabChange={latest} />);
    await go(() => (window.location.hash = "#tour=four"));
    expect(selected()).toBe("Four");
    expect(screen.getByText("Surface four")).toBeInTheDocument();
    expect(first).not.toHaveBeenCalled();
    expect(latest.mock.calls).toEqual([["four"]]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it.each(["#tour=nope", "#tour=%", "#pricing", "#other=three", "#tour=three&x=1"])(
    "ignores %s: tab, URL and scroll position stay as they are",
    async (hash) => {
      const onTabChange = vi.fn();
      render(<SurfaceTour tabs={makeTabs()} hashKey="tour" onTabChange={onTabChange} />);
      await go(() => (window.location.hash = "#tour=two"));
      onTabChange.mockClear();
      scrollIntoView.mockClear();
      await go(() => (window.location.hash = hash));
      expect(selected()).toBe("Two");
      expect(window.location.hash).toBe(hash);
      expect(onTabChange).not.toHaveBeenCalled();
      expect(scrollIntoView).not.toHaveBeenCalled();
    },
  );

  it("survives a malformed hash on load", () => {
    window.history.replaceState(null, "", "/#tour=%");
    render(<SurfaceTour tabs={makeTabs()} hashKey="tour" />);
    expect(selected()).toBe("One");
  });

  it("follows Back and Forward, down to the URL without a hash", async () => {
    render(<SurfaceTour tabs={makeTabs()} defaultTab="two" hashKey="tour" />);
    await go(() => (window.location.hash = "#tour=three"));
    await go(() => (window.location.hash = "#tour=one"));
    const entries = window.history.length;
    await go(() => window.history.back());
    expect(selected()).toBe("Three");
    scrollIntoView.mockClear();
    await go(() => window.history.back());
    expect(window.location.hash).toBe("");
    expect(selected()).toBe("Two");
    expect(scrollIntoView).not.toHaveBeenCalled();
    await go(() => window.history.forward());
    expect(selected()).toBe("Three");
    expect(window.history.length).toBe(entries);
  });

  it("does not answer the hash it writes itself", async () => {
    const onTabChange = vi.fn();
    const onHashChange = vi.fn();
    window.addEventListener("hashchange", onHashChange);
    render(<SurfaceTour tabs={makeTabs()} hashKey="tour" onTabChange={onTabChange} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Two" }), { button: 0, ctrlKey: false });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    window.removeEventListener("hashchange", onHashChange);
    expect(window.location.hash).toBe("#tour=two");
    expect(onHashChange).not.toHaveBeenCalled();
    expect(onTabChange.mock.calls).toEqual([["two"]]);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("removes every listener it added, and adds none without a hashKey", () => {
    const live = new Set<unknown>();
    const add = vi.spyOn(window, "addEventListener").mockImplementation((type, listener) => {
      if (type === "hashchange") live.add(listener);
    });
    const remove = vi.spyOn(window, "removeEventListener").mockImplementation((type, listener) => {
      if (type === "hashchange") live.delete(listener);
    });
    try {
      const view = render(<SurfaceTour tabs={makeTabs()} hashKey="tour" />);
      view.rerender(<SurfaceTour tabs={makeTabs()} hashKey="tour" />);
      expect(live.size).toBe(1);
      view.rerender(<SurfaceTour tabs={makeTabs()} />);
      expect(live.size).toBe(0);
      view.rerender(<SurfaceTour tabs={makeTabs()} hashKey="tour" />);
      expect(live.size).toBe(1);
      view.unmount();
      expect(live.size).toBe(0);
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
  });
});

describe("SurfaceTour strip", () => {
  /** Lays the strip out `offset` px below the top of the `Tabs` root it sits in. */
  function layOut(strip: HTMLElement, offset: number) {
    strip.parentElement!.getBoundingClientRect = () => new DOMRect(0, 16 - offset, 300, 900);
    strip.getBoundingClientRect = () => new DOMRect(0, 16, 300, 52);
  }

  it("is marked stuck only while displaced, in a scrolling container too", async () => {
    const { container } = render(
      <div data-testid="scroller">
        <SurfaceTour tabs={makeTabs()} />
      </div>,
    );
    const strip = container.querySelector<HTMLElement>('[data-slot="surface-tour-tabs"]')!;
    const scroller = screen.getByTestId("scroller");
    expect(strip).not.toHaveAttribute("data-stuck");
    expect(strip.className.split(" ")).not.toContain("bg-background");
    layOut(strip, 40);
    fireEvent.scroll(scroller);
    await waitFor(() => expect(strip).toHaveAttribute("data-stuck"));
    layOut(strip, 0);
    fireEvent.scroll(scroller);
    await waitFor(() => expect(strip).not.toHaveAttribute("data-stuck"));
  });

  it("fades the tab list's end only while tabs are cut off there", async () => {
    render(<SurfaceTour tabs={makeTabs()} />);
    const list = screen.getByRole("tablist");
    expect(list.className).not.toContain("mask-");
    Object.defineProperty(list, "clientWidth", { value: 300 });
    Object.defineProperty(list, "scrollWidth", { value: 500 });
    fireEvent.scroll(list);
    await waitFor(() => expect(list.className).toContain("mask-"));
    list.scrollLeft = 200;
    fireEvent.scroll(list);
    await waitFor(() => expect(list.className).not.toContain("mask-"));
  });

  it("moves one tab's hint with hintClassName and leaves the others in the corner", () => {
    const [first, second] = makeTabs();
    const tabs = [
      { ...first!, hint: "Drag a tile", hintClassName: "top-auto bottom-3" },
      { ...second!, hint: "Sort a column" },
    ];
    const { rerender } = render(<SurfaceTour tabs={tabs} />);
    const moved = screen.getByText("Drag a tile").className.split(" ");
    expect(moved).toEqual(expect.arrayContaining(["top-auto", "bottom-3", "end-3"]));
    expect(moved).not.toContain("top-3");
    rerender(<SurfaceTour key="second" tabs={tabs} defaultTab={second!.id} />);
    const corner = screen.getByText("Sort a column").className.split(" ");
    expect(corner).toEqual(expect.arrayContaining(["top-3", "end-3"]));
  });

  it("renders on the server, at rest", () => {
    const html = renderToString(<SurfaceTour tabs={makeTabs()} />);
    expect(html).toContain('data-slot="surface-tour-tabs"');
    expect(html).not.toContain("data-stuck=");
  });
});

describe("AffordanceHint", () => {
  /** Reports the share of the hint on screen, one entry per crossing in the batch. */
  let report: (...ratios: number[]) => void;
  const observe = vi.fn();
  const disconnect = vi.fn();
  const hint = () => screen.getByText("Drag a tile");
  const seen = () => window.sessionStorage.getItem("hint-a");
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const mount = (style?: CSSProperties) =>
    render(
      <div data-testid="host">
        <AffordanceHint storageKey="hint-a" style={style}>
          Drag a tile
        </AffordanceHint>
      </div>,
    );

  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useFakeTimers();
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { intersectionRatio: number }[]) => void) {
          report = (...ratios) =>
            act(() => callback(ratios.map((intersectionRatio) => ({ intersectionRatio }))));
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("appears after the delay, leaves on the first keydown and never returns this session", () => {
    const view = mount();
    expect(hint()).toHaveAttribute("aria-hidden", "true");
    report(1);
    wait(799);
    expect(hint()).not.toHaveAttribute("data-visible");
    expect(seen()).toBeNull();
    wait(1);
    expect(hint()).toHaveAttribute("data-visible");
    expect(seen()).toBe("1");
    expect(disconnect).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId("host"), { key: "a" });
    expect(hint()).not.toHaveAttribute("data-visible");
    view.unmount();
    observe.mockClear();
    mount();
    wait(2000);
    expect(observe).not.toHaveBeenCalled();
    expect(hint()).not.toHaveAttribute("data-visible");
  });

  it("waits off screen without being used up, and counts from when it comes into view", () => {
    mount();
    expect(observe).toHaveBeenCalledWith(hint());
    report(0);
    wait(10_000);
    expect(hint()).not.toHaveAttribute("data-visible");
    expect(seen()).toBeNull();
    report(0.2); // Only a sliver: not readable yet.
    wait(10_000);
    expect(seen()).toBeNull();
    report(1);
    wait(799);
    expect(hint()).not.toHaveAttribute("data-visible");
    wait(1);
    expect(hint()).toHaveAttribute("data-visible");
  });

  it("starts the wait over when it leaves the screen before the delay ends", () => {
    mount();
    report(1);
    wait(500);
    report(0);
    wait(5000);
    expect(hint()).not.toHaveAttribute("data-visible");
    expect(seen()).toBeNull();
    report(0, 1, 0); // A fast scroll past, delivered as one batch.
    wait(5000);
    expect(seen()).toBeNull();
    report(1);
    wait(799);
    expect(hint()).not.toHaveAttribute("data-visible");
    wait(1);
    expect(hint()).toHaveAttribute("data-visible");
  });

  it("skips the delay under reduced motion, but still waits to be on screen", () => {
    // jsdom does not inherit custom properties, so the dial sits on the hint itself.
    mount({ "--motion-factor": "0.0001" } as CSSProperties);
    wait(5000);
    expect(seen()).toBeNull();
    report(1);
    wait(0);
    expect(hint()).toHaveAttribute("data-visible");
  });

  it("is used up by an interaction with its host before it shows", () => {
    mount();
    report(1);
    wait(100);
    fireEvent.pointerDown(screen.getByTestId("host"));
    expect(seen()).toBe("1");
    expect(disconnect).toHaveBeenCalled();
    wait(5000);
    expect(hint()).not.toHaveAttribute("data-visible");
  });

  it("leaves no timer, observer or mark behind when it unmounts during the delay", () => {
    const view = mount();
    report(1);
    wait(100);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(disconnect).toHaveBeenCalled();
    wait(5000);
    expect(seen()).toBeNull();
  });

  it("counts from mount where IntersectionObserver is missing", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    mount();
    wait(799);
    expect(hint()).not.toHaveAttribute("data-visible");
    wait(1);
    expect(hint()).toHaveAttribute("data-visible");
  });
});

describe("SurfaceTourActions", () => {
  it("links to Storybook, copies the multi-line prompt and shows the command", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
      writable: true,
    });
    render(
      <SurfaceTourActions
        storybookHref="/storybook/?path=/docs/x--docs"
        prompt={"line one\nline two"}
        command="npx create"
      />,
    );
    const storybook = screen.getByRole("link", { name: "Open in Storybook" });
    expect(storybook).toHaveAttribute("href", "/storybook/?path=/docs/x--docs");
    expect(storybook).toHaveAttribute("target", "_blank");
    expect(storybook).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("npx create")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("line one\nline two"));
    await waitFor(() => expect(screen.getByText("Prompt copied")).toBeInTheDocument());
  });
});
