import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  Sidebar,
  SidebarContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarProvider,
  SidebarTrigger,
} from "./sidebar";

function renderFrame() {
  return render(
    <SidebarProvider>
      <Sidebar>
        <span>chrome</span>
      </Sidebar>
      <SidebarInset>
        <p>canvas</p>
      </SidebarInset>
    </SidebarProvider>,
  );
}

describe("SidebarProvider", () => {
  /**
   * Regression lock. The wrapper spans the whole app frame — chrome AND content —
   * so painting the CHROME's ink on it leaks that ink onto the canvas: every
   * element that inherits its colour (an outline Button, a list row) renders in
   * sidebar ink on a page background. That is invisible only while a theme gives
   * `--sidebar` and `--background` the same polarity; a theme with dark chrome
   * under a light canvas renders near-white text on white.
   */
  it("paints the app frame with the page ink, never the chrome ink", () => {
    const { container } = renderFrame();
    const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]');
    expect(wrapper).not.toBeNull();
    expect(wrapper?.className).toContain("text-foreground");
    expect(wrapper?.className).not.toContain("text-sidebar-foreground");
  });

  /**
   * Regression lock. The rail is a scroll port inside a viewport-locked frame:
   * a scroll that runs past its end must not chain to the document, or macOS
   * elastic overscroll rubber-bands the whole frame, top bar included.
   */
  it("keeps the rail's scroll inside the rail", () => {
    render(
      <SidebarProvider>
        <Sidebar>
          <SidebarContent>chrome</SidebarContent>
        </Sidebar>
      </SidebarProvider>,
    );
    expect(screen.getByText("chrome").className).toContain("overscroll-contain");
  });

  it("keeps the chrome ink on the sidebar itself", () => {
    renderFrame();
    // The desktop sidebar root owns the chrome colour pair, so the chrome is
    // still correct without the wrapper carrying it.
    const chrome = screen.getByText("chrome").closest('[class*="text-sidebar-foreground"]');
    expect(chrome).not.toBeNull();
  });

  it("marks the active menu button with a non-colour cue, not hue alone", () => {
    render(
      <SidebarProvider>
        <Sidebar>
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive>Active item</SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton>Resting item</SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
      </SidebarProvider>,
    );
    const active = screen.getByRole("button", { name: "Active item" });
    const resting = screen.getByRole("button", { name: "Resting item" });
    // Asserting the two class strings merely DIFFER passes on colour-only code and
    // is not sufficient (.claude/rules/accessibility.md §1.4.1). Assert the cues
    // that survive greyscale: a drawn bar, and a heavier weight.
    expect(active.className).toContain("data-[active=true]:before:w-(--sidebar-indicator-width)");
    expect(active.className).toContain("data-[active=true]:font-semibold");
    expect(resting).toHaveAttribute("data-active", "false");
  });

  it("does not re-bind the global keydown listener on every toggle", async () => {
    const user = userEvent.setup();
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    render(
      <SidebarProvider>
        <Sidebar>chrome</Sidebar>
        <SidebarInset>
          <SidebarTrigger />
        </SidebarInset>
      </SidebarProvider>,
    );
    const keydownAddCallsAtMount = addSpy.mock.calls.filter((c) => c[0] === "keydown").length;
    expect(keydownAddCallsAtMount).toBe(1);

    // Each click flips `open`, which recreates `toggleSidebar` (it closes
    // over `setOpen`, which closes over `open`) — a `useEffect` depending on
    // that callback directly would tear down and re-add the `keydown`
    // listener on every single toggle.
    await user.click(screen.getByRole("button"));
    await user.click(screen.getByRole("button"));
    await user.click(screen.getByRole("button"));

    const keydownAddCallsAfterToggles = addSpy.mock.calls.filter((c) => c[0] === "keydown").length;
    const keydownRemoveCalls = removeSpy.mock.calls.filter((c) => c[0] === "keydown").length;
    expect(keydownAddCallsAfterToggles).toBe(1);
    expect(keydownRemoveCalls).toBe(0);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});

describe("Sidebar containerPosition", () => {
  const frame = (position?: "viewport" | "inset") =>
    render(
      <SidebarProvider>
        <Sidebar containerPosition={position}>
          <span>chrome</span>
        </Sidebar>
        <SidebarInset>
          <p>canvas</p>
        </SidebarInset>
      </SidebarProvider>,
    ).container;

  it("pins the rail to the window by default — today's behaviour, unchanged", () => {
    const container = frame().querySelector('[data-slot="sidebar-container"]');
    expect(container?.className).toContain("fixed");
    expect(container?.className).not.toContain("absolute");
    expect(frame().querySelector('[data-slot="sidebar"]')?.className).not.toContain("relative");
  });

  it('pins the rail to its own place in the layout with containerPosition="inset"', () => {
    const root = frame("inset");
    const container = root.querySelector('[data-slot="sidebar-container"]');
    expect(container?.className).toContain("absolute");
    expect(container?.className).not.toContain("fixed");
    // The absolute container needs a positioned ancestor of the rail's own height.
    expect(root.querySelector('[data-slot="sidebar"]')?.className).toContain("relative");
  });
});

describe("SidebarMenuSkeleton — server rendering", () => {
  const rows = (
    <>
      {Array.from({ length: 8 }, (_, i) => (
        <SidebarMenuSkeleton key={i} />
      ))}
    </>
  );
  const widths = (root: Element) =>
    Array.from(root.querySelectorAll<HTMLElement>('[data-sidebar="menu-skeleton-text"]'), (el) =>
      el.style.getPropertyValue("--skeleton-width"),
    );

  it("hydrates the server markup without a mismatch", async () => {
    const serverMarkup = renderToString(rows);
    const container = document.createElement("div");
    container.innerHTML = serverMarkup;
    document.body.appendChild(container);
    const serverWidths = widths(container);

    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const onRecoverableError = vi.fn();
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, rows, { onRecoverableError });
    });

    expect(errors).not.toHaveBeenCalled();
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe(serverMarkup);
    expect(widths(container)).toEqual(serverWidths);
    // The same tree renders the same markup every time.
    expect(renderToString(rows)).toBe(serverMarkup);

    act(() => root?.unmount());
    container.remove();
    errors.mockRestore();
  });

  it("still varies the width from row to row, between 50% and 89%", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(rows);
    const all = widths(host);
    expect(new Set(all).size).toBeGreaterThan(3);
    for (const width of all) {
      expect(Number.parseInt(width, 10)).toBeGreaterThanOrEqual(50);
      expect(Number.parseInt(width, 10)).toBeLessThanOrEqual(89);
    }
  });
});

describe("SidebarMenuButton tooltip (#493)", () => {
  const menu = (
    <SidebarContent>
      <SidebarMenu>
        {["Home", "Blocks"].map((label) => (
          <SidebarMenuItem key={label}>
            <SidebarMenuButton tooltip={label}>{label}</SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarContent>
  );

  it.each(["Home", "Blocks"])(
    "closes the mobile menu on the first Escape with focus on %s",
    async (label) => {
      const width = window.innerWidth;
      window.innerWidth = 390;
      try {
        const user = userEvent.setup();
        render(
          <SidebarProvider>
            <Sidebar>{menu}</Sidebar>
            <SidebarTrigger />
          </SidebarProvider>,
        );
        await user.click(screen.getByRole("button", { name: /toggle sidebar/i }));
        const button = await screen.findByRole("button", { name: label });
        act(() => button.focus());
        await user.keyboard("{Escape}");
        expect(screen.queryByRole("dialog")).toBeNull();
      } finally {
        window.innerWidth = width;
      }
    },
  );

  it("shows the tooltip only while the desktop rail is collapsed", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SidebarProvider open>
        <Sidebar collapsible="icon">{menu}</Sidebar>
      </SidebarProvider>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Home" })).toHaveFocus();
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();

    rerender(
      <SidebarProvider open={false}>
        <Sidebar collapsible="icon">{menu}</Sidebar>
      </SidebarProvider>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Blocks" })).toHaveFocus();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Blocks");
  });
});
