"use client";

/**
 * SideDock — a *summoned* panel that docks to one edge of the content area:
 * closed by default, opened by something the user does, resizable by
 * pointer AND keyboard, and — below a viewport threshold — presented as an
 * overlay `Sheet` instead of a column. See
 * `docs/ADR/0035-context-rail-and-side-dock.md` §5. `ContextRail` (the
 * sibling in this package) is a *persistent* rail with a 48px icon collapsed
 * state; SideDock is not persistent and has no icon state.
 *
 * Built on the mandatory `useCollapsiblePanel` mechanism (open/close tween)
 * and `useIsMobile(overlayBreakpoint)` (the column/overlay switch) — both
 * shared with `ContextRail`, never re-implemented here.
 */
import {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { mergeRefs } from "../../lib/merge-refs";
import { useIsMobile } from "../../lib/use-mobile";
import { useCollapsiblePanel, type CollapsiblePanelContainerPosition } from "../collapsible-panel";
import { useLocale } from "../locale-provider/locale-provider";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../sheet";

export interface SideDockProps extends Omit<ComponentProps<"aside">, "title"> {
  /**
   * The dock's name. Rendered as its header heading, and as the `SheetTitle`
   * of the overlay presentation. REQUIRED: the overlay cannot be accessible
   * without it, and an optional prop with a generic default would ship a
   * meaningless announced name into real apps.
   */
  title: ReactNode;
  /**
   * Optional longer description. Visible at the top of the body in the column
   * presentation — never inside the header band, which is fixed at the app
   * shell's header height; `sr-only` in the overlay presentation (the compact
   * sheet header has no room for it, but it still reaches assistive tech).
   */
  description?: ReactNode;
  /** Optional controls placed in the header row beside the built-in close button. */
  headerActions?: ReactNode;

  /** Controlled open state. Closed means zero width (content stays mounted, inert). */
  open?: boolean;
  /** Uncontrolled initial open state. Default `false` — a dock is summoned. */
  defaultOpen?: boolean;
  /** Called with the next open state. */
  onOpenChange?: (open: boolean) => void;

  /** Which edge it docks to. Default `"right"`. */
  side?: "left" | "right";

  /**
   * Where the column presentation's fixed/absolute container positions
   * itself. Default `"viewport"` (pins to the viewport edge — byte-identical
   * pre-#432 behavior). `"inset"` pins to the dock's OWN position in the
   * layout instead (`absolute` against a `relative` wrapper this component
   * provides) — use this when the dock is nested inside another element that
   * already pins itself to the same viewport edge (e.g. an app `Sidebar`),
   * so the two never race for the same edge (#432). Has no effect on the
   * overlay `Sheet` presentation below `overlayBreakpoint`.
   */
  containerPosition?: CollapsiblePanelContainerPosition;

  /**
   * `width`, `defaultWidth`, `minWidth`, `maxWidth`, `minContentWidth` and
   * `resizable` (below) govern the COLUMN presentation only — viewport at or
   * above `overlayBreakpoint`. Below that breakpoint the dock renders as an
   * overlay `Sheet` sized by the viewport (`Sheet`'s own `w-3/4 max-w-sm`),
   * so none of these props have any effect there.
   */
  /** Controlled width in px. */
  width?: number;
  /** Uncontrolled initial width in px. Default `400`. */
  defaultWidth?: number;
  /** Fires continuously during a resize — drive layout from this. */
  onWidthChange?: (width: number) => void;
  /** Fires once when an interaction ends — PERSIST from this. */
  onWidthCommit?: (width: number) => void;

  /** Lower bound in px. Default `320`. */
  minWidth?: number;
  /** Upper bound in px. Default `640`. */
  maxWidth?: number;
  /** Content width preserved when clamping against the live viewport, px. Default `480`. */
  minContentWidth?: number;
  /** Whether the resize handle renders. Default `true`. */
  resizable?: boolean;

  /**
   * Viewport width in px below which the dock renders as an overlay `Sheet`
   * instead of a column. Default `1100`. Deliberately ABOVE the library's
   * 768px mobile breakpoint: a 400px dock at 768px leaves ~360px of content.
   * This is the switch point for the column-only sizing props above — the
   * overlay presentation ignores them entirely.
   *
   * Crossing it (dragging a window, rotating a tablet) mounts `children` again,
   * because the two presentations are different trees: text in an uncontrolled
   * field, a scroll position or a component's own state is lost. Keep what must
   * survive in state ABOVE `SideDock`.
   */
  overlayBreakpoint?: number;
}

const DEFAULT_WIDTH = 400;
const DEFAULT_MIN_WIDTH = 320;
const DEFAULT_MAX_WIDTH = 640;
const DEFAULT_MIN_CONTENT_WIDTH = 480;
// The column's `max-[1100px]:hidden` below repeats this number.
const DEFAULT_OVERLAY_BREAKPOINT = 1100;
// A single arrow-key step, and Shift's multiplier on it (Mechanism §3).
const KEY_STEP = 16;
const KEY_STEP_SHIFT_MULTIPLIER = 4;
// SSR-only fallback — "use client" means this never actually renders on a
// server, but a hook initializer still runs once during any non-browser
// render pass (e.g. a framework's SSR pass before hydration).
const FALLBACK_VIEWPORT_WIDTH = 1024;

/**
 * The clamp, written out exactly as specified (Ruling 26 §3):
 * `minWidth` wins last, so a hostile viewport can never render a
 * sub-minimum dock.
 */
function clampWidth(
  requested: number,
  viewportWidth: number,
  minWidth: number,
  maxWidth: number,
  minContentWidth: number,
): number {
  const upperBound = Math.min(maxWidth, viewportWidth - minContentWidth);
  return Math.max(minWidth, Math.min(requested, upperBound));
}

export const SideDock = forwardRef<HTMLElement, SideDockProps>(function SideDock(
  {
    title,
    description,
    headerActions,
    open,
    defaultOpen = false,
    onOpenChange,
    side = "right",
    containerPosition = "viewport",
    width,
    defaultWidth = DEFAULT_WIDTH,
    onWidthChange,
    onWidthCommit,
    minWidth = DEFAULT_MIN_WIDTH,
    maxWidth = DEFAULT_MAX_WIDTH,
    minContentWidth = DEFAULT_MIN_CONTENT_WIDTH,
    resizable = true,
    overlayBreakpoint = DEFAULT_OVERLAY_BREAKPOINT,
    className,
    style,
    children,
    ...props
  },
  ref,
) {
  const { t, formatNumber } = useLocale();
  const titleId = useId();
  const resizeLabelId = useId();

  const panel = useCollapsiblePanel({ side, open, defaultOpen, onOpenChange, containerPosition });
  const isOverlay = useIsMobile(overlayBreakpoint);

  // Focus restoration for the COLUMN presentation only (Finding 2,
  // task-11f-brief.md). The overlay presentation is a Radix `Dialog` and
  // already restores focus to its opener on close; the column `<aside>`
  // has no such mechanism, and marking it `inert` while closed makes the
  // browser's own HTML focus-fixup rule drop focus to `<body>` the instant
  // a focused descendant becomes inert — the exact stranding this repairs
  // (see `.claude/rules/interaction-guidelines.md`'s identical note about
  // the native `disabled` attribute).
  //
  // `containerRef` is an internal mirror of the forwarded `ref` (merged
  // below) so this effect can ask "was focus inside the dock?" regardless
  // of what the caller's own `ref` points at. `groupRef` targets the outer
  // wrapper, which never becomes `inert`, as the in-page fallback when the
  // recorded opener is no longer usable.
  const containerRef = useRef<HTMLElement | null>(null);
  const mergedContainerRef = useMemo(() => mergeRefs<HTMLElement>(ref, containerRef), [ref]);
  const groupRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const wasOpenRef = useRef(panel.open);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    const isOpen = panel.open;
    wasOpenRef.current = isOpen;

    if (isOpen && !wasOpen) {
      // Closed → open: remember whatever summoned the dock, so a later
      // close can hand focus back to it.
      openerRef.current = document.activeElement;
      return;
    }

    if (!isOpen && wasOpen) {
      // Open → closed: only act if focus was actually inside the dock —
      // never steal focus the user had already moved elsewhere.
      const container = containerRef.current;
      const active = document.activeElement;
      const focusWasInside = container != null && active != null && container.contains(active);
      if (!focusWasInside) return;

      const opener = openerRef.current;
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus();
      } else {
        // The recorded opener unmounted (or there wasn't one) — land on
        // the outer wrapper rather than let focus fall through to
        // `<body>`. It never joins the tab order (`tabIndex={-1}`).
        groupRef.current?.focus();
      }
    }
  }, [panel.open]);

  // The live viewport width the clamp reads — `useIsMobile` only exposes a
  // boolean threshold, not the pixel value clamping needs.
  // Starts at the fallback on the server AND on the client's first render, then reads the real
  // width on mount: a lazy `window.innerWidth` initialiser made the first client render differ
  // from the server HTML (`aria-valuemax`), which React reports as a hydration mismatch.
  const [viewportWidth, setViewportWidth] = useState<number>(FALLBACK_VIEWPORT_WIDTH);
  useEffect(() => {
    setViewportWidth(window.innerWidth);
    // `resize` can fire dozens of times per second while a window is being
    // dragged — coalesce every event inside one frame into a single state
    // update via rAF, instead of re-rendering on each raw event.
    let rafId: number | null = null;
    const onResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        setViewportWidth(window.innerWidth);
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const isWidthControlled = width !== undefined;
  const [uncontrolledWidth, setUncontrolledWidth] = useState(defaultWidth);
  const requestedWidth = isWidthControlled ? (width as number) : uncontrolledWidth;
  const upperBound = Math.min(maxWidth, viewportWidth - minContentWidth);
  const clampedWidth = clampWidth(
    requestedWidth,
    viewportWidth,
    minWidth,
    maxWidth,
    minContentWidth,
  );

  // A ref mirror of the currently-rendered clamped width, refreshed on every
  // render (not via an effect) so the keyboard/pointer handlers below can
  // read and update it synchronously between two native browser events —
  // React may not have committed a re-render from the previous event yet.
  const latestWidthRef = useRef(clampedWidth);
  latestWidthRef.current = clampedWidth;

  // Convergence (fixed contract decision): a CONTROLLED width outside the
  // clamp renders the clamped number and reports it back once — on mount,
  // and again whenever a viewport resize moves the bound. Deps are scoped to
  // the VALUES only (not the callback props), so an inline
  // onWidthChange/onWidthCommit from the caller can't re-trigger this on
  // every render — it fires only when what it reports actually changes.
  useEffect(() => {
    if (!isWidthControlled) return;
    if (clampedWidth === width) return;
    onWidthChange?.(clampedWidth);
    onWidthCommit?.(clampedWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWidthControlled, clampedWidth, width]);

  /** A no-op never emits (Ruling 26 §2). Returns whether it actually changed. */
  function requestWidth(next: number): boolean {
    if (next === latestWidthRef.current) return false;
    latestWidthRef.current = next;
    if (!isWidthControlled) setUncontrolledWidth(next);
    onWidthChange?.(next);
    return true;
  }

  // Shared across the keyboard and pointer gestures below: did THIS gesture
  // (the run of keydowns between focus and keyup, or the pointerdown-to-
  // pointerup drag) actually change the value? `onWidthCommit` is a
  // persistence trigger — firing it for a no-op gesture is noise.
  const gestureChangedRef = useRef(false);

  function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // Physical, not logical/RTL-aware (Mechanism §3): on a right-hand dock
    // ArrowLeft widens (the handle moves toward the content); a left-hand
    // dock swaps the two.
    const widenKey = side === "right" ? "ArrowLeft" : "ArrowRight";
    const narrowKey = side === "right" ? "ArrowRight" : "ArrowLeft";
    const step = event.shiftKey ? KEY_STEP * KEY_STEP_SHIFT_MULTIPLIER : KEY_STEP;
    let requested: number | undefined;
    if (event.key === widenKey) requested = latestWidthRef.current + step;
    else if (event.key === narrowKey) requested = latestWidthRef.current - step;
    else if (event.key === "Home") requested = minWidth;
    else if (event.key === "End") requested = upperBound;
    else return;
    event.preventDefault();
    const next = clampWidth(requested, viewportWidth, minWidth, maxWidth, minContentWidth);
    if (requestWidth(next)) gestureChangedRef.current = true;
  }

  function handleResizeKeyUp() {
    if (gestureChangedRef.current) onWidthCommit?.(latestWidthRef.current);
    gestureChangedRef.current = false;
  }

  const pointerStartRef = useRef<{ x: number; width: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    gestureChangedRef.current = false;
    pointerStartRef.current = { x: event.clientX, width: latestWidthRef.current };
    setIsDragging(true);
  }

  function handleResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start) return;
    const delta = event.clientX - start.x;
    const signedDelta = side === "right" ? -delta : delta;
    const next = clampWidth(
      start.width + signedDelta,
      viewportWidth,
      minWidth,
      maxWidth,
      minContentWidth,
    );
    if (requestWidth(next)) gestureChangedRef.current = true;
  }

  function endPointerGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointerStartRef.current) return;
    pointerStartRef.current = null;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (gestureChangedRef.current) onWidthCommit?.(latestWidthRef.current);
    gestureChangedRef.current = false;
  }

  // The generic `close` key (messages.ts "Generic" section) — reused per the
  // brief rather than minting a new one.
  const closeLabel = t("close");
  const resizeValueText = t("ui.sideDock.widthValue", {
    count: Math.round(clampedWidth),
    size: formatNumber(Math.round(clampedWidth)),
  });

  const resizeHandle = resizable && (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-labelledby={`${resizeLabelId} ${titleId}`}
      aria-valuenow={Math.round(clampedWidth)}
      aria-valuemin={minWidth}
      aria-valuemax={Math.round(upperBound)}
      aria-valuetext={resizeValueText}
      tabIndex={0}
      data-slot="side-dock-resize-handle"
      onPointerDown={handleResizePointerDown}
      onPointerMove={handleResizePointerMove}
      onPointerUp={endPointerGesture}
      onPointerCancel={endPointerGesture}
      onKeyDown={handleResizeKeyDown}
      onKeyUp={handleResizeKeyUp}
      className={cn(
        // A literal px hit box, not a `w-*` spacing utility — `--spacing` is
        // what `data-density="compact"` rescales (Mechanism §3).
        "absolute inset-y-0 w-[min(24px,50%)] cursor-col-resize touch-none select-none",
        side === "right" ? "left-0" : "right-0",
        "focus-visible:outline-none",
        isDragging
          ? cn(
              "after:absolute after:inset-y-0 after:w-1 after:bg-primary after:content-['']",
              side === "right" ? "after:left-0" : "after:right-0",
            )
          : cn(
              "after:absolute after:inset-y-0 after:w-px after:bg-muted-foreground after:content-['']",
              "hover:after:w-1 focus-visible:after:w-1",
              side === "right" ? "after:left-0" : "after:right-0",
            ),
        "focus-visible:after:focus-ring-static",
      )}
    >
      <span id={resizeLabelId} className="sr-only">
        {t("ui.sideDock.resize")}
      </span>
    </div>
  );

  if (isOverlay) {
    return (
      <Sheet open={panel.open} onOpenChange={panel.setOpen}>
        <SheetContent
          // Runtime-safe: Radix's Content ref resolves to a plain
          // HTMLDivElement, same as the column branch's <aside> ref target
          // at the type level (both extend HTMLElement).
          ref={ref as unknown as Ref<HTMLDivElement>}
          side={side}
          data-slot="side-dock"
          className={cn("flex flex-col bg-card p-0", className)}
          style={style}
          // With no description the dialog is still named by its title, so
          // opt out of `aria-describedby` explicitly rather than let Radix
          // warn about a missing description (mirrors ExpandDialogContent).
          {...(description ? {} : { "aria-describedby": undefined })}
          {...props}
        >
          <SheetHeader
            data-slot="side-dock-header"
            // `h-header`, never padding: a dock's header band sits beside the app
            // shell's top bar and MUST share its height in every theme (a theme
            // retunes `--header-size`). See the column branch.
            className="h-header flex-row items-center gap-2 space-y-0 border-b border-border px-4"
          >
            <div className="min-w-0 flex-1">
              <SheetTitle data-slot="side-dock-title" className="text-title">
                {title}
              </SheetTitle>
            </div>
            {headerActions}
          </SheetHeader>
          {description && <SheetDescription className="sr-only">{description}</SheetDescription>}
          <div
            data-slot="side-dock-body"
            // Focusable because it scrolls; `focus-ring-inset` because the Sheet
            // panel clips anything drawn outside this box, and both layers of
            // the plain rung are drawn outside it. A dock's children are
            // caller-supplied and routinely have no focusable descendant (a
            // change log, a read-only detail panel), so without a tab stop
            // there is no keyboard route into the region once it overflows
            // (WCAG 2.1.1, axe `scrollable-region-focusable`).
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto p-4 focus-ring-inset"
          >
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <div
      data-slot="side-dock"
      // `group`: the ancestor `group-data-[state=collapsed]:…` selectors in
      // `panel.spacerClassName`/`panel.containerClassName` resolve against
      // THIS element (Mechanism §1 — mirrors Sidebar's outer `group` div).
      // `ref={groupRef}` + `tabIndex={-1}`: the focus-restoration fallback
      // target (Finding 2) — this wrapper is never `inert`, unlike the
      // `<aside>` below, so it is always a safe place to land focus. -1
      // keeps it out of the normal tab order; it is only ever focused
      // programmatically.
      ref={groupRef}
      tabIndex={-1}
      // `relative`: only in "inset" mode, so the container's `absolute`
      // positioning below resolves against THIS wrapper (its own slot in
      // the layout) instead of the viewport (#432). No-op in "viewport"
      // mode — the container stays `fixed`.
      // The server cannot measure the viewport, so its HTML always holds this
      // column. The `max-*` class keeps it out of the layout where the overlay
      // takes over on hydration; otherwise the page paints squeezed beside it
      // and then jumps (#381). A class needs a literal width, so a custom
      // breakpoint only gets the `md` floor the container already has.
      className={cn(
        "group",
        overlayBreakpoint === DEFAULT_OVERLAY_BREAKPOINT ? "max-[1100px]:hidden" : "max-md:hidden",
        containerPosition === "inset" && "relative",
      )}
      {...panel.attrs}
      style={{ "--collapsible-panel-width": `${clampedWidth}px` } as CSSProperties}
    >
      <div data-slot="side-dock-spacer" className={panel.spacerClassName} />
      <aside
        ref={mergedContainerRef}
        data-slot="side-dock-container"
        aria-labelledby={titleId}
        // The collapsed container stays mounted (for the closing transition)
        // but stops being interactive/reachable (fixed contract decision).
        inert={!panel.open}
        className={cn(
          panel.containerClassName,
          "flex-col bg-card",
          side === "right" ? "border-l" : "border-r",
          className,
        )}
        style={style}
        {...props}
      >
        <div
          data-slot="side-dock-header"
          // ONE fixed band at `h-header` — the same height the app shell's top
          // bar takes, so the two rules under them sit on one line in every
          // theme. Never size it from padding: a padded header grows with its
          // content (a two-line description made it 73px beside a 56px bar).
          // The description therefore lives UNDER the band, not inside it.
          className="flex h-header shrink-0 items-center gap-2 border-b border-border px-4"
        >
          <div
            id={titleId}
            data-slot="side-dock-title"
            className="min-w-0 flex-1 truncate text-title"
          >
            {title}
          </div>
          {headerActions}
          <button
            type="button"
            data-slot="side-dock-close"
            aria-label={closeLabel}
            onClick={() => panel.setOpen(false)}
            className="shrink-0 rounded-sm p-1 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div
          data-slot="side-dock-body"
          // Focusable because it scrolls; `focus-ring-inset` because the dock's
          // own container clips anything drawn outside this box (the collapse
          // tween animates its width). Worse here than in the overlay branch:
          // the column is user-resizable, so narrowing it re-wraps every child
          // taller — overflow is one keyboard gesture on the resize handle
          // away, not a hypothetical viewport (WCAG 2.1.1, axe
          // `scrollable-region-focusable`).
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto p-4 focus-ring-inset"
        >
          {description && (
            <p data-slot="side-dock-description" className="mb-4 text-body text-muted-foreground">
              {description}
            </p>
          )}
          {children}
        </div>
        {resizeHandle}
      </aside>
    </div>
  );
});
