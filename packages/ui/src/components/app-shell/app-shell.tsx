"use client";

import { forwardRef, useCallback, useState, type MouseEvent, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { cn } from "../../lib/cn";
import { NavDrawerOwnerContext } from "../../lib/nav-drawer-context";
import { useIsMobile } from "../../lib/use-mobile";
import { Button } from "../button";
import { useLocale } from "../locale-provider";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "../sheet";
import { SkipLink } from "../skip-link";
import { TopNav } from "../top-nav";

/** `topBar` slots — see `AppShellProps.topBar`. */
export interface AppShellTopBarSlots {
  /** Leading content, after the brand (when `brandPlacement="topbar"`). */
  start?: ReactNode;
  /** Centred content (e.g. a global search field) — see `TopNav`'s `center`. */
  center?: ReactNode;
  /** Trailing content (actions, account menu). */
  end?: ReactNode;
}

export interface AppShellProps {
  /**
   * Persistent left navigation (often a <Sidebar />). Not rendered when
   * `navigation="topbar"` — put the primary navigation in `topBar`/`topNav`
   * instead. Below `md` it moves into a drawer — see `mobileNav`.
   */
  sidebar?: ReactNode;
  /**
   * The way to the navigation below `md`, where the `sidebar` column is
   * hidden. It sits at the start of the top bar row.
   *
   * - Omitted (default): a menu button that opens `sidebar` in a drawer.
   *   Nothing is added when `sidebar` holds a `<Sidebar>` that already brings
   *   its own drawer; give that one a `<SidebarTrigger>`.
   * - A node: rendered instead of that button, e.g. `<SidebarTrigger />`.
   * - `null`: nothing. Use it when your own top bar already opens the
   *   navigation.
   */
  mobileNav?: ReactNode;
  /**
   * Top bar (often a <TopNav />), a fully-formed node the caller already
   * brought. **Wins over `topBar` when both are passed** — this shell never
   * merges the two, so pass one or the other, never both. Use `topNav` when
   * you want to compose `TopNav` (or any other element) yourself; use
   * `topBar` for the common case where this shell should compose `TopNav`
   * for you from plain slots.
   */
  topNav?: ReactNode;
  /**
   * Slots this shell composes into a `TopNav` for you — the convenience path
   * for the common case (see `topNav` for precedence when both are set).
   * `center` renders through `TopNav`'s own `center` prop: a true 3-column
   * grid, so centred content (e.g. a global search field) stays centred
   * regardless of how wide `start`/`end` are.
   */
  topBar?: AppShellTopBarSlots;
  /**
   * Where the brand mark lives. `"sidebar"` (default) is today's behavior:
   * this shell renders no brand of its own — the caller's `sidebar` node
   * (e.g. a `SidebarHeader` / `TeamSwitcher`) owns it. `"topbar"` renders
   * `brand` as the leading element of the top bar, before `topBar.start`.
   * Has no effect without a `brand` node, and no effect when `topNav` is
   * passed instead of `topBar` (bring your own top bar, bring your own
   * brand placement inside it).
   * @default "sidebar"
   */
  brandPlacement?: "sidebar" | "topbar";
  /** Brand mark rendered in the top bar when `brandPlacement="topbar"`. */
  brand?: ReactNode;
  /**
   * Where the primary navigation lives. `"sidebar"` (default) renders
   * `sidebar` in the left column, unchanged. `"topbar"` renders no sidebar
   * column at all — compose the primary navigation into `topBar`/`topNav`
   * instead (e.g. a `NavigationMenu` in `topBar.center`).
   * @default "sidebar"
   */
  navigation?: "sidebar" | "topbar";
  /**
   * A second column beside the sidebar (e.g. a resource/filter panel) —
   * `w-(--shell-secondary-width)` (16rem by default, every theme), hidden
   * below `md` exactly like `sidebar`. Independent of `navigation`/`sidebar`:
   * renders whenever it is passed. Pure layout, like `sidebar` — bring your
   * own chrome (background, border) on the node itself.
   */
  secondaryPanel?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Class for the scrolling main content region. */
  mainClassName?: string;
  /**
   * The `<main>` region's id, and the skip link's target. Override it when a
   * page mounts more than one shell — two elements sharing `main-content`
   * would make the skip link ambiguous. @default "main-content"
   */
  mainId?: string;
}

/**
 * The shell's own narrow-width route to `sidebar`. Mounted only below `md`, so
 * an open drawer does not come back after a trip through the desktop layout.
 */
function NavDrawer({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const closeOnLink = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as Element).closest("a[href]")) setOpen(false);
  };
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("ui.appShell.openNavigation")}
          // Radix points this at the drawer, which is not in the document while closed.
          aria-controls={undefined}
          className="pointer-coarse:size-11"
        >
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        data-slot="app-shell-nav-drawer"
        aria-describedby={undefined}
        onClick={closeOnLink}
        // Same chrome as Sidebar's mobile drawer, but as wide as the node itself.
        // The ring: in a drawer of links only, Radix focuses the panel first.
        className="w-fit max-w-[calc(100vw-3rem)] min-w-56 border-0 bg-sidebar p-0 text-sidebar-foreground focus-ring-inset [&>button]:hidden"
      >
        <SheetTitle className="sr-only">{t("ui.appShell.navigation")}</SheetTitle>
        <div className="flex h-full *:grow">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * App-first layout: fixed-height viewport with an optional sidebar, a top bar,
 * and a scrollable main region. Pure layout — bring your own nav components.
 *
 * The `sidebar` column is hidden below `md`. In its place the shell shows a menu
 * button that opens the same node in a `Sheet` (see `mobileNav`). Following a
 * link in that drawer closes it; a nav row that is a `<button>` leaves it open,
 * because the shell cannot tell a destination from a group toggle.
 *
 * A `<Sidebar>` is the exception: it renders its own offcanvas `Sheet` below the
 * mobile breakpoint, so the shell adds no second drawer. Put a
 * `<SidebarTrigger>` in `topNav`/`topBar`, or pass it as `mobileNav`, inside the
 * same `SidebarProvider`.
 *
 * The hidden column stays mounted while the drawer shows a second instance of
 * the node, so crossing the breakpoint never resets state the navigation holds.
 *
 * `brandPlacement`, `topBar`, `navigation` and `secondaryPanel` are all
 * optional, off by default: with none of them passed this renders exactly
 * what it always has (a `sidebar` column, `topNav` verbatim, `<main>`). They
 * generalise the shape `Layout/App Shell/Flagship` already hand-builds —
 * brand in the top bar, a centred search field, horizontal primary
 * navigation, a second resource column — into props any consumer can reach
 * for without hand-rolling the layout again.
 */
export const AppShell = forwardRef<HTMLDivElement, AppShellProps>(function AppShell(
  {
    sidebar,
    mobileNav,
    topNav,
    topBar,
    brandPlacement = "sidebar",
    brand,
    navigation = "sidebar",
    secondaryPanel,
    children,
    className,
    mainClassName,
    mainId = "main-content",
  },
  ref,
) {
  const showSidebar = navigation !== "topbar" && !!sidebar;
  const showBrandInTopBar = brandPlacement === "topbar" && !!brand;

  // `topNav` is a fully-formed node the caller already brought, so it always
  // wins over `topBar` — the shell's own compose-from-slots convenience path.
  // See the `topNav`/`topBar` JSDoc for the full precedence note.
  const composedTopBar =
    topBar || showBrandInTopBar ? (
      <TopNav
        start={
          showBrandInTopBar ? (
            <>
              <div data-slot="app-shell-brand" className="flex items-center">
                {brand}
              </div>
              {topBar?.start}
            </>
          ) : (
            topBar?.start
          )
        }
        center={topBar?.center}
        end={topBar?.end}
      />
    ) : null;
  const resolvedTopBar = topNav ?? composedTopBar;

  const isMobile = useIsMobile();
  const [sidebarOwnsDrawer, setSidebarOwnsDrawer] = useState(false);
  const registerDrawerOwner = useCallback(() => {
    setSidebarOwnsDrawer(true);
    return () => setSidebarOwnsDrawer(false);
  }, []);
  const defaultMobileNav =
    showSidebar && !sidebarOwnsDrawer ? <NavDrawer>{sidebar}</NavDrawer> : null;
  const resolvedMobileNav = isMobile
    ? mobileNav === undefined
      ? defaultMobileNav
      : mobileNav
    : null;

  return (
    <div
      ref={ref}
      className={cn("flex h-dvh w-full overflow-hidden bg-background text-foreground", className)}
    >
      {/* The first focusable element of the shell, so a keyboard user can pass
          the nav rail instead of tabbing through it on every route (WCAG 2.4.1).
          All four registry app-shell blocks ship one; the primitive they sit
          beside must not be the exception, and it is the surface with the widest
          reach — it is imported, not copy-owned. */}
      <SkipLink targetId={mainId} />
      {showSidebar ? (
        <NavDrawerOwnerContext.Provider value={registerDrawerOwner}>
          <div className="hidden md:flex">{sidebar}</div>
        </NavDrawerOwnerContext.Provider>
      ) : null}
      {secondaryPanel ? (
        <div
          data-slot="app-shell-secondary-panel"
          className="hidden w-(--shell-secondary-width) shrink-0 md:flex"
        >
          {secondaryPanel}
        </div>
      ) : null}
      {/* `topNav` is the caller's own node, so the narrow-width control cannot go
          inside it. A grid puts the two side by side as one bar. Only classes
          change at the breakpoint: no wrapper comes or goes, so neither the top
          bar nor `<main>` remounts. */}
      <div
        className={
          resolvedMobileNav
            ? "grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]"
            : "flex min-w-0 flex-1 flex-col"
        }
      >
        {resolvedMobileNav ? (
          <div
            data-slot="app-shell-mobile-nav"
            className={cn(
              "flex items-center border-b bg-surface-elevated/80 ps-2 pe-1",
              // `pe-1` keeps the focus ring clear of the top bar, which would cover it.
              // Beside a top bar the grid row sets the height; alone it is the bar.
              !resolvedTopBar && "col-span-full h-header",
            )}
          >
            {resolvedMobileNav}
          </div>
        ) : null}
        {resolvedTopBar}
        {/* `<main>` IS the scroll port here (in the blocks the skip target and
            the scroll port are separate elements), so it takes `tabIndex={0}`
            rather than `{-1}`: a region that scrolls has to be keyboard-operable
            even when the content inside it is not focusable (WCAG 2.1.1, axe
            `scrollable-region-focusable`). `focus-ring-inset`, not `focus-ring`
            — the root above carries `overflow-hidden`, which clips both layers
            of the plain rung. `overscroll-y-contain`: a scroll past main's top
            or bottom stays in main — chained to the document, macOS/iOS elastic
            overscroll rubber-bands the whole frame, top bar included. */}
        <main
          id={mainId}
          tabIndex={0}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-y-contain focus-ring-inset",
            resolvedMobileNav && "col-span-full row-start-2",
            mainClassName,
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
});
