import { lazy, type CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Skeleton } from "../skeleton";
import { SurfaceTour, SurfaceTourActions, type SurfaceTourTab } from "./surface-tour";

function Surface({ name }: { name: string }) {
  return (
    <div className="flex size-full flex-col gap-3 p-6">
      <p className="text-title text-foreground">{name}</p>
      <p className="text-body text-muted-foreground">A full-size surface fills the frame.</p>
      <button type="button" className="w-fit rounded-md border px-3 py-1 text-body focus-ring">
        Interact
      </button>
    </div>
  );
}

// A surface whose code arrives later — stands in for a `next/dynamic` / `React.lazy` chunk.
const LazyCanvas = lazy(
  () =>
    new Promise<{ default: () => React.JSX.Element }>((resolve) =>
      setTimeout(() => resolve({ default: () => <Surface name="Canvas (lazy)" /> }), 600),
    ),
);

const TABS: SurfaceTourTab[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    useCase: "KPIs, charts and records on one screen.",
    hint: "Drag a tile",
    render: () => <Surface name="Dashboard" />,
    actions: (
      <SurfaceTourActions
        storybookHref="?path=/docs/layout-surfacetour--docs"
        prompt={"Using brand-ui, build a dashboard.\nKPIs, charts and records on one screen."}
        command="npx -y @elabs-ai/components-cli create my-app --template dashboard"
      />
    ),
  },
  {
    id: "canvas",
    label: "Canvas",
    useCase: "Nodes and edges on a pannable canvas.",
    render: () => <LazyCanvas />,
    fallback: <Skeleton className="size-full min-h-96" />,
    actions: <SurfaceTourActions prompt={"Using brand-ui, build a node canvas."} />,
  },
  {
    id: "settings",
    label: "Settings",
    useCase: "Forms, sections and saved state.",
    render: () => <Surface name="Settings" />,
  },
];

const meta = {
  title: "Layout/SurfaceTour",
  component: SurfaceTour,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A tour of full-size surfaces behind a sticky tab strip: the frame stays put while surfaces crossfade, lazy surfaces show a Skeleton until their code arrives, a one-time corner hint nudges the first interaction, and an actions row sits under the frame. Set `--surface-tour-sticky-top` to your nav height.",
      },
    },
  },
  args: {
    tabs: TABS,
    title: "Seven surfaces, one system",
    description: "Pick a surface; the frame stays, the content changes.",
    frameClassName: "h-112",
  },
  beforeEach: () => {
    window.sessionStorage.clear();
  },
} satisfies Meta<typeof SurfaceTour>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three tabs, one lazy: the canvas shows a Skeleton until its code resolves; arrow keys move between tabs. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const frame = canvasElement.querySelector<HTMLElement>('[data-slot="surface-tour-frame"]')!;
    const heightBefore = frame.getBoundingClientRect().height;
    await userEvent.click(canvas.getByRole("tab", { name: "Canvas" }));
    await waitFor(() => expect(canvas.getByText("Canvas (lazy)")).toBeInTheDocument(), {
      timeout: 3000,
    });
    expect(frame.getBoundingClientRect().height).toBe(heightBefore);
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() =>
      expect(canvas.getByRole("tab", { name: "Settings" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
  },
};

/** The tab strip sticks at `--surface-tour-sticky-top` while the tour scrolls under it. */
export const StickyTabs: Story = {
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="p-4" style={{ "--surface-tour-sticky-top": "16px" } as CSSProperties}>
        <Story />
        <div className="h-screen" />
      </div>
    ),
  ],
  args: { frameClassName: "h-screen" },
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector<HTMLElement>('[data-slot="surface-tour-tabs"]')!;
    const win = canvasElement.ownerDocument.defaultView!;
    win.scrollTo(0, 240);
    await waitFor(() => expect(Math.round(bar.getBoundingClientRect().top)).toBe(16));
    win.scrollTo(0, 400);
    await waitFor(() => expect(Math.round(bar.getBoundingClientRect().top)).toBe(16));
    win.scrollTo(0, 0);
  },
};

/**
 * On a textured ground the strip is transparent at rest, so the ground shows through; it turns
 * opaque only while stuck. Here the tour scrolls inside a container, not the page.
 */
export const OnDecoratedGround: Story = {
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div
        data-testid="scroller"
        tabIndex={0}
        role="region"
        aria-label="Scrolling tour"
        className="h-screen overflow-y-auto focus-ring-inset"
        style={{ "--surface-tour-sticky-top": "16px" } as CSSProperties}
      >
        <div className="bg-grid-paper p-4">
          <Story />
          <div className="h-screen" />
        </div>
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const scroller = canvas.getByTestId("scroller");
    const bar = canvasElement.querySelector<HTMLElement>('[data-slot="surface-tour-tabs"]')!;
    const frame = canvasElement.querySelector<HTMLElement>('[data-slot="surface-tour-frame"]')!;
    const background = () => getComputedStyle(bar).backgroundColor;
    const layout = () => [scroller.scrollHeight, frame.offsetTop, bar.offsetHeight];
    const transparent = "rgba(0, 0, 0, 0)";
    const atRest = layout();
    await expect(bar).not.toHaveAttribute("data-stuck");
    await expect(background()).toBe(transparent);

    const distance = bar.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 16;
    scroller.scrollTop = distance + 40;
    await waitFor(() => expect(bar).toHaveAttribute("data-stuck"));
    await expect(background()).not.toBe(transparent);
    await expect(layout()).toEqual(atRest);

    // Just short of the sticky offset: at rest again.
    scroller.scrollTop = distance - 4;
    await waitFor(() => expect(bar).not.toHaveAttribute("data-stuck"));
    await expect(background()).toBe(transparent);
    scroller.scrollTop = 0;
  },
};

/** On a phone the end of the strip fades only while tabs are cut off there. */
export const NarrowOverflow: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    tabs: ["Dashboard", "Canvas", "Settings", "Assistant", "Process explorer"].map((name) => ({
      id: name,
      label: name,
      render: () => <Surface name={name} />,
    })),
  },
  play: async ({ canvas }) => {
    const list = canvas.getByRole("tablist");
    const mask = () => getComputedStyle(list).maskImage;
    await expect(window.innerWidth).toBeLessThan(768);
    await waitFor(() => expect(mask()).toContain("gradient"));
    list.scrollLeft = list.scrollWidth;
    await waitFor(() => expect(mask()).toBe("none"));
    list.scrollLeft = 0;
    await waitFor(() => expect(mask()).toContain("gradient"));
  },
};

/** The corner hint appears after a beat, leaves on the first interaction and stays gone this session. */
export const AffordanceHintOnce: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hint = await waitFor(
      () => {
        const el = canvasElement.querySelector<HTMLElement>('[data-slot="affordance-hint"]');
        expect(el).toHaveAttribute("data-visible");
        return el!;
      },
      { timeout: 3000 },
    );
    expect(hint).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Interact" }));
    await waitFor(() => expect(hint).not.toHaveAttribute("data-visible"));
    await userEvent.click(canvas.getByRole("tab", { name: "Settings" }));
    await userEvent.click(canvas.getByRole("tab", { name: "Dashboard" }));
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const again = canvasElement.querySelector('[data-slot="affordance-hint"]');
    expect(again).not.toHaveAttribute("data-visible");
  },
};

/** Below the fold the hint waits: it is neither shown nor used up until its corner is on screen. */
export const AffordanceHintBelowFold: Story = {
  decorators: [
    (Story) => (
      <div>
        <p className="h-screen text-body text-muted-foreground">Scroll down to the tour.</p>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const win = canvasElement.ownerDocument.defaultView!;
    const hint = canvasElement.querySelector<HTMLElement>('[data-slot="affordance-hint"]')!;
    const seen = () => win.sessionStorage.getItem("surface-tour-hint:tour:dashboard");
    win.scrollTo(0, 0);
    await expect(hint.getBoundingClientRect().top).toBeGreaterThan(win.innerHeight);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await expect(hint).not.toHaveAttribute("data-visible");
    await expect(seen()).toBeNull();
    hint.scrollIntoView({ block: "center" });
    await waitFor(() => expect(hint).toHaveAttribute("data-visible"), { timeout: 3000 });
    await expect(seen()).toBe("1");
  },
};

/** A surface with controls in its top end corner moves the hint off them with `hintClassName`. */
export const AffordanceHintMoved: Story = {
  args: {
    tabs: [
      {
        id: "toolbar",
        label: "Toolbar",
        hint: "Drag a tile",
        hintClassName: "top-auto bottom-3",
        render: () => (
          <div className="flex min-h-96 flex-col bg-background">
            <div className="flex items-center justify-between border-b border-border-strong p-3">
              <p className="text-title text-foreground">Dashboard</p>
              <button type="button" className="rounded-md border px-3 py-1 text-body focus-ring">
                Reset
              </button>
            </div>
          </div>
        ),
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const hint = canvasElement.querySelector<HTMLElement>('[data-slot="affordance-hint"]')!;
    await waitFor(() => expect(hint).toHaveAttribute("data-visible"), { timeout: 3000 });
    const reset = within(canvasElement).getByRole("button", { name: "Reset" });
    await expect(hint.getBoundingClientRect().top).toBeGreaterThan(
      reset.getBoundingClientRect().bottom,
    );
  },
};

/** With `hashKey`, the active tab follows the URL: in-page links, Back and Forward all switch it. */
export const HashDeepLink: Story = {
  args: { hashKey: "tour" },
  beforeEach: () => {
    const { pathname, search } = window.location;
    const reset = () => window.history.replaceState(null, "", `${pathname}${search}`);
    reset();
    return reset;
  },
  decorators: [
    (Story) => (
      <div className="flex flex-col gap-6">
        {/* `target="_self"`: Storybook's preview frame sets a `<base target>` of its own. */}
        <nav aria-label="Jump to a surface" className="flex gap-4 text-body">
          <a className="rounded-sm underline focus-ring" href="#tour=canvas" target="_self">
            See the canvas
          </a>
          <a className="rounded-sm underline focus-ring" href="#tour=settings" target="_self">
            See the settings
          </a>
        </nav>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const win = canvasElement.ownerDocument.defaultView!;
    const expectTab = (name: string) =>
      waitFor(() =>
        expect(canvas.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true"),
      );
    await userEvent.click(canvas.getByRole("link", { name: "See the canvas" }));
    await expectTab("Canvas");
    await userEvent.click(canvas.getByRole("link", { name: "See the settings" }));
    await expectTab("Settings");
    win.history.back();
    await expectTab("Canvas");
    win.history.forward();
    await expectTab("Settings");
    await userEvent.click(canvas.getByRole("tab", { name: "Dashboard" }));
    await expectTab("Dashboard");
    await expect(win.location.hash).toBe("#tour=dashboard");
  },
};
