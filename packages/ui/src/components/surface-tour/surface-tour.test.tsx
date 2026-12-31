import { beforeEach, describe, expect, it, vi } from "vitest";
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

describe("AffordanceHint", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("appears after the delay, leaves on the first keydown and never returns this session", () => {
    vi.useFakeTimers();
    const view = render(
      <div data-testid="host">
        <AffordanceHint storageKey="hint-a">Drag a tile</AffordanceHint>
      </div>,
    );
    const hint = screen.getByText("Drag a tile");
    expect(hint).toHaveAttribute("aria-hidden", "true");
    expect(hint).not.toHaveAttribute("data-visible");
    act(() => vi.advanceTimersByTime(800));
    expect(hint).toHaveAttribute("data-visible");
    fireEvent.keyDown(screen.getByTestId("host"), { key: "a" });
    expect(hint).not.toHaveAttribute("data-visible");
    view.unmount();
    render(
      <div>
        <AffordanceHint storageKey="hint-a">Again</AffordanceHint>
      </div>,
    );
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText("Again")).not.toHaveAttribute("data-visible");
    vi.useRealTimers();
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
