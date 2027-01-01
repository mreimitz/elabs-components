import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppShell } from "./app-shell";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "../sidebar";

describe("AppShell", () => {
  it("forwards a ref to the root element", () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <AppShell ref={ref} mainId="main">
        Content
      </AppShell>,
    );
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
    // The forwarded node IS the shell root — the flex/overflow box that
    // establishes the fixed-height viewport, not some inner wrapper.
    expect(ref.current?.className).toContain("h-dvh");
  });

  /**
   * Regression lock. `<main>` is the scroll port of a viewport-locked frame: a
   * scroll that runs past its top or bottom must not chain to the document, or
   * macOS elastic overscroll rubber-bands the whole frame, top bar included.
   */
  it("keeps main's scroll inside main", () => {
    render(<AppShell mainId="main">Content</AppShell>);
    expect(screen.getByRole("main").className).toContain("overscroll-y-contain");
  });

  /**
   * With none of the new composition props passed, the render is exactly what
   * it always has been: no header, no brand slot, no secondary panel, and the
   * `sidebar` wrapper carries no attribute this change did not add before.
   */
  it("renders unchanged with none of the new composition props passed", () => {
    const { container } = render(
      <AppShell mainId="main" sidebar={<div data-testid="sidebar-marker">Nav</div>}>
        Content
      </AppShell>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toBe("flex h-dvh w-full overflow-hidden bg-background text-foreground");
    expect(container.querySelector("header")).toBeNull();
    expect(container.querySelector('[data-slot="app-shell-brand"]')).toBeNull();
    expect(container.querySelector('[data-slot="app-shell-secondary-panel"]')).toBeNull();
    const sidebarWrapper = screen.getByTestId("sidebar-marker").parentElement;
    expect(sidebarWrapper?.className).toBe("hidden md:flex");
  });
});

describe("AppShell — brandPlacement", () => {
  it('renders no brand slot with brandPlacement left at its default ("sidebar")', () => {
    render(
      <AppShell mainId="main" brand={<span>Acme Inc.</span>}>
        Content
      </AppShell>,
    );
    expect(screen.queryByText("Acme Inc.")).not.toBeInTheDocument();
  });

  it('composes a TopNav with the brand leading it when brandPlacement="topbar"', () => {
    const { container } = render(
      <AppShell mainId="main" brandPlacement="topbar" brand={<span>Acme Inc.</span>}>
        Content
      </AppShell>,
    );
    const header = container.querySelector("header");
    expect(header).not.toBeNull();
    const brand = container.querySelector('[data-slot="app-shell-brand"]');
    expect(brand).not.toBeNull();
    expect(brand).toHaveTextContent("Acme Inc.");
  });

  it("has no effect when a caller-supplied topNav is passed instead of topBar", () => {
    const { container } = render(
      <AppShell
        mainId="main"
        brandPlacement="topbar"
        brand={<span>Acme Inc.</span>}
        topNav={<div data-testid="custom-top-nav">Custom</div>}
      >
        Content
      </AppShell>,
    );
    expect(screen.queryByText("Acme Inc.")).not.toBeInTheDocument();
    expect(screen.getByTestId("custom-top-nav")).toBeInTheDocument();
    // Only the caller's node rendered — the shell never composes a second bar.
    expect(container.querySelectorAll("header").length).toBe(0);
  });
});

describe("AppShell — topBar slots and topNav precedence", () => {
  it("composes start/center/end through TopNav's true-centred grid layout", () => {
    const { container } = render(
      <AppShell
        mainId="main"
        topBar={{
          start: <span data-testid="tb-start">Start</span>,
          center: <span data-testid="tb-center">Center</span>,
          end: <span data-testid="tb-end">End</span>,
        }}
      >
        Content
      </AppShell>,
    );
    expect(screen.getByTestId("tb-start")).toBeInTheDocument();
    expect(screen.getByTestId("tb-center")).toBeInTheDocument();
    expect(screen.getByTestId("tb-end")).toBeInTheDocument();
    // The grid layout that keeps `center` truly centred — not the plain
    // `flex-1` row TopNav falls back to without a `center` slot. Found via
    // the center wrapper's OWN slot, never a raw escaped-bracket class
    // selector, which would silently stop matching if the Tailwind
    // arbitrary-value syntax it encodes ever changes.
    const centerSlot = container.querySelector('[data-slot="top-nav-center"]');
    expect(centerSlot).not.toBeNull();
    expect(centerSlot?.contains(screen.getByTestId("tb-center"))).toBe(true);
    const grid = centerSlot?.parentElement;
    expect(grid?.className).toContain("grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]");
  });

  it("passing topNav wins over topBar — the shell never merges the two", () => {
    render(
      <AppShell
        mainId="main"
        topNav={<div data-testid="custom-top-nav">Custom</div>}
        topBar={{ center: <span data-testid="tb-center">Center</span> }}
      >
        Content
      </AppShell>,
    );
    expect(screen.getByTestId("custom-top-nav")).toBeInTheDocument();
    expect(screen.queryByTestId("tb-center")).not.toBeInTheDocument();
  });
});

describe("AppShell — navigation placement", () => {
  it('renders the sidebar column by default ("sidebar")', () => {
    render(
      <AppShell mainId="main" sidebar={<div data-testid="sidebar-marker">Nav</div>}>
        Content
      </AppShell>,
    );
    expect(screen.getByTestId("sidebar-marker")).toBeInTheDocument();
  });

  it('renders no sidebar column when navigation="topbar", even with a sidebar node passed', () => {
    render(
      <AppShell
        mainId="main"
        navigation="topbar"
        sidebar={<div data-testid="sidebar-marker">Nav</div>}
        topBar={{ center: <span>Primary nav goes here</span> }}
      >
        Content
      </AppShell>,
    );
    expect(screen.queryByTestId("sidebar-marker")).not.toBeInTheDocument();
  });
});

describe("AppShell — secondaryPanel", () => {
  it("renders nothing extra when secondaryPanel is not passed", () => {
    const { container } = render(<AppShell mainId="main">Content</AppShell>);
    expect(container.querySelector('[data-slot="app-shell-secondary-panel"]')).toBeNull();
  });

  it("renders a hidden-below-md column sized from --shell-secondary-width, between sidebar and main", () => {
    const { container } = render(
      <AppShell
        mainId="main"
        sidebar={<div data-testid="sidebar-marker">Nav</div>}
        secondaryPanel={<div data-testid="secondary-marker">Resources</div>}
      >
        Content
      </AppShell>,
    );
    const panel = container.querySelector('[data-slot="app-shell-secondary-panel"]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.className).toContain("hidden");
    expect(panel.className).toContain("md:flex");
    expect(panel.className).toContain("w-(--shell-secondary-width)");
    expect(screen.getByTestId("secondary-marker")).toBeInTheDocument();

    // Column order: sidebar, then secondaryPanel, then the main content column.
    const root = container.firstElementChild as HTMLElement;
    const children = Array.from(root.children);
    const sidebarIndex = children.findIndex((el) =>
      el.contains(screen.getByTestId("sidebar-marker")),
    );
    const panelIndex = children.indexOf(panel);
    const mainIndex = children.findIndex((el) => el.querySelector("main"));
    expect(sidebarIndex).toBeGreaterThanOrEqual(0);
    expect(sidebarIndex).toBeLessThan(panelIndex);
    expect(panelIndex).toBeLessThan(mainIndex);
  });
});

describe("AppShell — mobile navigation (#review 2.1: sidebar disappears below md)", () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  /**
   * `<Sidebar>` renders its own `Sheet` below the mobile breakpoint, through a
   * portal the `hidden md:flex` wrapper does not reach. The shell must leave
   * that route alone and add no second drawer next to it.
   */
  it("reaches sidebar navigation through Sidebar's own Sheet fallback at a mobile width", async () => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 500,
    });
    const user = userEvent.setup();
    render(
      <SidebarProvider>
        <AppShell
          mainId="main"
          topNav={<SidebarTrigger />}
          sidebar={
            <Sidebar>
              <SidebarContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton>Dashboard</SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarContent>
            </Sidebar>
          }
        >
          Main content
        </AppShell>
      </SidebarProvider>,
    );

    // Below `md`, the desktop sidebar branch renders nothing (it is inside
    // AppShell's `hidden md:flex` slot AND `<Sidebar>` itself renders `null`
    // desktop markup on mobile) — the nav item is reachable only once the
    // trigger opens the portal-rendered Sheet.
    expect(screen.queryByRole("button", { name: "Dashboard" })).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

    expect(await screen.findByRole("button", { name: "Dashboard" })).toBeInTheDocument();

    // Its Sheet has no trigger of its own, so the Sidebar hands focus back itself.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Toggle Sidebar" })).toHaveFocus();
  });

  const setWidth = (value: number) =>
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value });
  const plainNav = (
    <nav>
      <a href="#reports">Reports</a>
      <button type="button">More</button>
    </nav>
  );

  it("opens a plain nav in a drawer and returns focus to its trigger", async () => {
    setWidth(500);
    const user = userEvent.setup();
    render(
      <AppShell mainId="main" sidebar={plainNav}>
        Content
      </AppShell>,
    );
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).not.toHaveAttribute("aria-controls");

    trigger.focus();
    await user.keyboard("{Enter}");
    const drawer = within(await screen.findByRole("dialog", { name: "Navigation" }));
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    // A button may only unfold a group, so it leaves the drawer open; a link closes it.
    await user.click(drawer.getByRole("button", { name: "More" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(drawer.getByRole("link", { name: "Reports" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("offers the drawer for a Sidebar that has none of its own", () => {
    setWidth(500);
    render(
      <SidebarProvider>
        <AppShell mainId="main" sidebar={<Sidebar collapsible="none">Nav</Sidebar>}>
          Content
        </AppShell>
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "Open navigation" })).toBeInTheDocument();
  });

  it("lets mobileNav replace the trigger, and null remove it", () => {
    setWidth(500);
    const { container, rerender } = render(
      <AppShell mainId="main" sidebar={plainNav} mobileNav={<button>Menu</button>}>
        Content
      </AppShell>,
    );
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();

    rerender(
      <AppShell mainId="main" sidebar={plainNav} mobileNav={null}>
        Content
      </AppShell>,
    );
    expect(container.querySelector('[data-slot="app-shell-mobile-nav"]')).toBeNull();
  });

  it("adds nothing at a desktop width", () => {
    setWidth(1280);
    const { container } = render(
      <AppShell
        mainId="main"
        sidebar={plainNav}
        topNav={<header>Bar</header>}
        mobileNav={<button>Menu</button>}
      >
        Content
      </AppShell>,
    );
    // The whole markup, as it was before the drawer existed.
    expect(container.querySelector("button[aria-expanded]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Menu" })).not.toBeInTheDocument();
    const column = container.querySelector("main")!.parentElement!;
    expect(column.className).toBe("flex min-w-0 flex-1 flex-col");
    expect(Array.from(column.children, (el) => el.tagName)).toEqual(["HEADER", "MAIN"]);
    expect(container.querySelector("main")!.className).toBe(
      "min-h-0 flex-1 overflow-y-auto overscroll-y-contain focus-ring-inset",
    );
  });

  it("keeps the state of the navigation, top bar and content across the breakpoint", () => {
    const listeners = new Set<() => void>();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    })) as unknown as typeof window.matchMedia;
    try {
      setWidth(1280);
      const { container } = render(
        <AppShell
          mainId="main"
          sidebar={<input aria-label="nav" />}
          topNav={<input aria-label="bar" />}
        >
          <input aria-label="page" />
        </AppShell>,
      );
      const before = Array.from(container.querySelectorAll("input"));
      act(() => {
        setWidth(500);
        listeners.forEach((fn) => fn());
      });
      expect(screen.getByRole("button", { name: "Open navigation" })).toBeInTheDocument();
      expect(Array.from(container.querySelectorAll("input"))).toEqual(before);
      before.forEach((el) => expect(el.isConnected).toBe(true));
    } finally {
      window.matchMedia = original;
    }
  });
});
