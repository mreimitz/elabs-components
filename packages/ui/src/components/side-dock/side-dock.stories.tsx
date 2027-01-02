import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import {
  Sidebar,
  SidebarContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "../sidebar";
import { SideDock } from "./side-dock";

const meta = {
  title: "Layout/SideDock",
  component: SideDock,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "A summoned, resizable panel that docks to one edge of the content area — closed by default, opened by something the user does, resizable by pointer and keyboard, and rendered as an overlay `Sheet` below `overlayBreakpoint` (default 1100) instead of a fixed-width column. Crossing that width mounts the children again, so keep unsaved input in state above the dock. Unlike `ContextRail` (a persistent rail with a 48px icon collapsed state), `SideDock` has no persistent strip: closed means gone. See `docs/ADR/0035-context-rail-and-side-dock.md` §5.",
      },
    },
  },
} satisfies Meta<typeof SideDock>;
export default meta;
type Story = StoryObj<typeof meta>;

const dockBody = <p className="text-body text-muted-foreground">Dock body content.</p>;

/**
 * Open, right-hand (the default `side`). The play function tabs from the
 * close button to the resize handle, widens it twice with the keyboard
 * (`ArrowLeft` on a right-hand dock), and asserts the CONTAINER's actual
 * rendered width grew — a real layout measurement, not just the `aria-*`
 * bookkeeping the unit tests already cover.
 */
export const Default: Story = {
  render: () => (
    <div className="flex h-[560px] w-full">
      <div className="flex-1 bg-background p-6 text-muted-foreground">Canvas content</div>
      <SideDock title="Assistant" open>
        {dockBody}
      </SideDock>
    </div>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const closeButton = canvas.getByRole("button", { name: "Close" });
    const handle = canvas.getByRole("separator");
    const container = canvasElement.querySelector(
      '[data-slot="side-dock-container"]',
    ) as HTMLElement;

    await userEvent.tab();
    await expect(closeButton).toHaveFocus();

    /* The scroll port sits BETWEEN the two, and that is the point: a dock's
     * children are caller-supplied and routinely have no focusable descendant,
     * so before this stop existed a keyboard user could reach the close button
     * and the resize handle but never the region that actually scrolls (WCAG
     * 2.1.1, axe `scrollable-region-focusable`). `getAttribute`, not the
     * `tabIndex` IDL getter, which reads -1 whether or not the attribute is
     * there; and `classList`, because `toHaveClass` is a subset check that
     * would pass with BOTH rungs applied — the inset rung is required here
     * because the dock container clips anything drawn outside this box. */
    const body = canvasElement.querySelector('[data-slot="side-dock-body"]') as HTMLElement;
    await userEvent.tab();
    await expect(body).toHaveFocus();
    await expect(body.getAttribute("tabindex")).toBe("0");
    await expect(body.classList.contains("focus-ring-inset")).toBe(true);
    await expect(body.classList.contains("focus-ring")).toBe(false);

    await userEvent.tab();
    await expect(handle).toHaveFocus();

    const before = container.getBoundingClientRect().width;
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.keyboard("{ArrowLeft}");

    await waitFor(() => {
      const after = container.getBoundingClientRect().width;
      expect(after).toBeGreaterThan(before);
    });
  },
};

/** `open={false}` (the default) — collapsed, `inert`, off-screen; its body content stays mounted for the closing transition. */
export const Closed: Story = {
  render: () => (
    <div className="flex h-[560px] w-full">
      <div className="flex-1 bg-background p-6 text-muted-foreground">Canvas content</div>
      <SideDock title="Assistant">{dockBody}</SideDock>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector('[data-slot="side-dock"]');
    const container = canvasElement.querySelector('[data-slot="side-dock-container"]');
    await expect(root).toHaveAttribute("data-state", "collapsed");
    await expect(container).toHaveAttribute("inert");
  },
};

/** `side="left"` — the handle sits on the trailing edge and the keyboard direction inverts (`ArrowRight` widens). */
export const LeftHanded: Story = {
  render: () => (
    <div className="flex h-[560px] w-full">
      <SideDock title="Assistant" open side="left">
        {dockBody}
      </SideDock>
      <div className="flex-1 bg-background p-6 text-muted-foreground">Canvas content</div>
    </div>
  ),
  play: async ({ canvas }) => {
    const handle = canvas.getByRole("separator");
    await expect(handle).toHaveAttribute("aria-orientation", "vertical");
  },
};

/**
 * Below `overlayBreakpoint` the dock renders as an overlay `Sheet` instead of
 * a column, with no resize handle. A very high `overlayBreakpoint` forces
 * this branch deterministically under a headless run, mirroring
 * `ContextRail`'s own `Narrow` story.
 */
export const Overlay: Story = {
  render: () => (
    <div className="flex h-[560px] w-full">
      <div className="flex-1 bg-background p-6 text-muted-foreground">Canvas content</div>
      <SideDock title="Assistant" open overlayBreakpoint={4000} description="A helper panel.">
        {dockBody}
      </SideDock>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const dialog = await waitFor(() => {
      const el = document.querySelector('[role="dialog"]');
      if (!el) throw new Error("overlay Sheet has not mounted yet");
      return el;
    });
    await expect(dialog).toHaveAccessibleName("Assistant");
    await expect(canvasElement.querySelector('[data-slot="side-dock-resize-handle"]')).toBeNull();
  },
};

/**
 * `containerPosition="inset"` (#432): nested inside a `Sidebar` + `SidebarInset`
 * host layout — mirroring the real composition (`DashboardAssetPanel` on the
 * left, `DashboardPropertiesPanel` on the right of a sheet inside an app
 * `Sidebar`) — `side="left"` would otherwise race the Sidebar's own `fixed
 * left-0` container for the SAME viewport edge — the later-mounted dock wins
 * the paint and hides the app's own nav (`wave-4-review-visual.md` P0-1). The
 * play function proves the fix geometrically for BOTH edges: the Sidebar's
 * nav stays visible, and neither dock's rect ever intersects the Sidebar's or
 * the canvas's.
 */
export const InSidebar: Story = {
  render: () => (
    <SidebarProvider>
      <Sidebar>
        <SidebarContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton isActive>Dashboards</SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarContent>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <div className="flex h-[560px] min-w-0 flex-1">
          <SideDock title="Assets" open side="left" containerPosition="inset">
            {dockBody}
          </SideDock>
          <div
            data-testid="canvas"
            className="min-w-0 flex-1 bg-background p-6 text-muted-foreground"
          >
            Canvas content
          </div>
          <SideDock title="Properties" open side="right" containerPosition="inset">
            {dockBody}
          </SideDock>
        </div>
      </SidebarInset>
    </SidebarProvider>
  ),
  play: async ({ canvas, canvasElement }) => {
    const nav = await canvas.findByRole("button", { name: "Dashboards" });
    await expect(nav).toBeVisible();

    const sidebar = canvasElement.querySelector('[data-slot="sidebar-container"]') as HTMLElement;
    const docks = canvasElement.querySelectorAll('[data-slot="side-dock-container"]');
    const leftDock = docks[0] as HTMLElement;
    const rightDock = docks[1] as HTMLElement;
    const dockCanvas = canvas.getByTestId("canvas");

    const sidebarRect = sidebar.getBoundingClientRect();
    const leftDockRect = leftDock.getBoundingClientRect();
    const rightDockRect = rightDock.getBoundingClientRect();
    const canvasRect = dockCanvas.getBoundingClientRect();
    const viewport = canvasElement.getBoundingClientRect();

    const intersects = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

    // The Sidebar and the left dock never intersect.
    await expect(intersects(sidebarRect, leftDockRect)).toBe(false);
    // The left dock starts exactly where the Sidebar ends...
    await expect(leftDockRect.left).toBeGreaterThanOrEqual(sidebarRect.right);
    // ...and the canvas starts exactly where the left dock ends (no dead gap).
    await expect(Math.abs(canvasRect.left - leftDockRect.right)).toBeLessThanOrEqual(1);

    // The right dock never intersects the canvas, and stays inside the viewport.
    await expect(intersects(rightDockRect, canvasRect)).toBe(false);
    await expect(rightDockRect.right).toBeLessThanOrEqual(viewport.right + 1);
    await expect(rightDockRect.left).toBeGreaterThanOrEqual(viewport.left - 1);
  },
};
