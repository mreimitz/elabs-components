"use client";

/**
 * A2uiSurface — render an agent-DESIGNED screen from data (D2's safe generative
 * path). The agent emits an `A2uiSurfaceSpec` (JSON: a tree of catalog nodes);
 * this component validates it against the catalog and draws it with the real
 * components — never `eval`, never arbitrary tags, never agent styling.
 *
 * Readiness follows the house model (loading-states): `loading` → skeleton;
 * `isStreaming` (or a string surface that is still incomplete JSON) → build up,
 * pruning only the nodes that do not validate YET and suppressing errors; a
 * settled surface that fails validation → `role="alert"` with every problem and
 * `onError`. Interaction is data too: a node's `on.<event>` names a host action
 * that arrives at `onAction` — the app decides what "approve" means (D5).
 */
import { SiteShell, SiteShellMain, Skeleton, StatePanel, useLocale } from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { AlertCircle } from "lucide-react";
import type { ComponentProps, ReactNode, SyntheticEvent } from "react";
import {
  createElement,
  forwardRef,
  memo,
  useContext,
  useEffect,
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { completeJson, parseSurfaceJson } from "./core/complete-json";
import { a2uiElementId, type A2uiLinkResolver } from "./core/link";
import { A2UI_RICH_TEXT_SUBSET } from "./core/rich-text";
import type {
  A2uiAction,
  A2uiElement,
  A2uiError,
  A2uiNode,
  A2uiPropSchema,
  A2uiPropValue,
  A2uiSurfaceSpec,
} from "./core/spec";
import {
  type A2uiValidation,
  invalidNodePaths,
  isA2uiElement,
  validateA2uiSurface,
} from "./core/validate";
import { RichText } from "./rich-text";
import { SiteFrame, SitePageContext } from "./site-frame";
import { SiteLinkContext, type SiteLinkContextValue } from "./site-link";
import { catalogSchema, uiCatalog, type A2uiCatalog } from "./ui-catalog";

export type A2uiSurfaceStatus = "idle" | "pending" | "ready" | "error";

/** What `onAction` receives besides the action the agent named. */
export interface A2uiActionContext {
  /** The catalog event that fired (`click`, `change`, …). */
  event: string;
  /** The control's value for `change` events (text, checked, selected value…). */
  value?: unknown;
  /** The node that carried the binding, and its path in the spec. */
  node: A2uiElement;
  path: string;
}

export type A2uiActionHandler = (action: A2uiAction, context: A2uiActionContext) => void;

export type A2uiSurfaceProps = Omit<ComponentProps<"div">, "children" | "onError"> & {
  /** The agent's surface: a parsed spec, or its JSON text (may be a streaming prefix). */
  surface: A2uiSurfaceSpec | string | null | undefined;
  /** Which types render, and how. Defaults to the shipped `uiCatalog`. */
  catalog?: A2uiCatalog;
  /** Receives every `on.<event>` binding the user triggers. */
  onAction?: A2uiActionHandler;
  /** Content is arriving incrementally — build up, suppress transient errors. */
  isStreaming?: boolean;
  /** No surface yet (fetch-then-show) — forces the skeleton. */
  loading?: boolean;
  /**
   * Where the pages and assets of a stored page are: a link asks for the address of a `page` or
   * an `asset`, and an image for that of its file (second argument `"image"`). Keep the function
   * stable between renders (`useCallback`).
   */
  resolveLink?: A2uiLinkResolver;
  /**
   * For a surface whose root is a `SiteFrame`: the page to draw in its `<main>`, usually an
   * `A2uiSurface` of its own. It shows also when the frame itself cannot be drawn.
   */
  page?: ReactNode;
  /**
   * For a surface whose root is a `SiteFrame`: the `id` of the page the reader is on. Its link in
   * the navigation gets `aria-current="page"`.
   */
  currentPage?: string;
  /**
   * Fires once per settled, invalid surface with the validation errors. A valid one reports each
   * link it had to draw as plain text, as one `unresolved-link` with the path of its target, and
   * each image without an address as one `unresolved-image`.
   */
  onError?: (errors: A2uiError[]) => void;
  /** Replace the default skeleton (shown before the first paint while pending). */
  skeleton?: ReactNode;
};

// ---------------------------------------------------------------------------
// Builtins — the two layout nodes the surface draws itself, on tokens only.
// ---------------------------------------------------------------------------
const GAP: Record<string, string> = {
  none: "gap-0",
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-4",
  lg: "gap-6",
};
const ALIGN: Record<string, string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
};
const JUSTIFY: Record<string, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};
const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};
/**
 * On a stored page, from the width of the `Page` or `Section` around the grid (#661): a phone
 * preview in an editor then shows what a phone does. An agent's surface keeps the window, as it
 * may sit in a box that takes its width from the content, which a container would make 0.
 */
const STORED_COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 @xl:grid-cols-2",
  3: "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3",
  4: "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4",
};

function builtinClass(type: string, props: Record<string, unknown>, stored: boolean): string {
  const gap = GAP[String(props.gap ?? "md")] ?? GAP.md;
  if (type === "Grid") {
    const columns = stored ? STORED_COLUMNS : COLUMNS;
    return cn("grid", columns[Number(props.columns ?? 2)] ?? columns[2], gap);
  }
  return cn(
    "flex min-w-0",
    // Sections are bands with a space of their own; a gap would show the ground between two.
    type === "Page" && "has-[>[data-slot=section]]:gap-0",
    // The blocks of a stored page collapse from this width, not from that of the window.
    type === "Page" && stored && "@container",
    props.direction === "row" ? "flex-row" : "flex-col",
    props.wrap ? "flex-wrap" : "",
    ALIGN[String(props.align ?? "stretch")],
    JUSTIFY[String(props.justify ?? "start")],
    // A row of a stored page has no say in this: it must fit every width.
    stored && props.direction === "row" && "flex-wrap items-center *:min-w-0",
    gap,
  );
}

// ---------------------------------------------------------------------------
// Tree rendering
// ---------------------------------------------------------------------------
interface RenderCtx {
  catalog: A2uiCatalog;
  invalid: Set<string>;
  onAction?: A2uiActionHandler;
  /** Content is still arriving: a block without its data is loading, not unavailable. */
  pending: boolean;
}

/** A block whose `binding` has no rows (`resolveBindings`): still loading, or not to be had. */
function UnresolvedBlock({ pending, binding }: { pending: boolean; binding: unknown }) {
  const { t } = useLocale();
  const { isStatic, onUnresolved } = useContext(SiteLinkContext);
  // In the app `resolveBindings` has reported it. Written HTML would keep the gap for good.
  if (isStatic) onUnresolved?.(binding, "the block still has its binding", "unresolved-binding");
  return pending ? (
    <StatePanel kind="loading" />
  ) : (
    <StatePanel kind="error" title={t("ai.a2ui.dataUnavailable")} description="" />
  );
}

const isEvent = (v: unknown): v is SyntheticEvent =>
  typeof v === "object" && v !== null && "nativeEvent" in v && "target" in v;

/** The value a `change`-style handler carries: the control's value, or the handler's first arg. */
function eventValue(args: unknown[]): unknown {
  const first = args[0];
  if (isEvent(first)) {
    const target = first.target as HTMLInputElement | null;
    if (target && typeof target.type === "string" && target.type === "checkbox")
      return target.checked;
    return target && "value" in target ? target.value : undefined;
  }
  return first;
}

function renderPropValue(value: A2uiPropValue, path: string, ctx: RenderCtx): unknown {
  if (ctx.invalid.has(path)) return undefined;
  if (
    Array.isArray(value) &&
    value.some((item, i) => isA2uiElement(item) || ctx.invalid.has(`${path}[${i}]`))
  ) {
    return value.map((item, i) => renderNode(item as A2uiNode, `${path}[${i}]`, ctx));
  }
  if (isA2uiElement(value)) return renderNode(value, path, ctx);
  return value;
}

const withRichText = new WeakMap<A2uiPropSchema, boolean>();

/** Whether a list or an object of this schema has rich text in it, at any depth. */
function holdsRichText(schema: A2uiPropSchema): boolean {
  let holds = withRichText.get(schema);
  if (holds === undefined) {
    holds = [schema.items, ...Object.values(schema.properties ?? {})].some(
      (inner) => inner && (inner.format === A2UI_RICH_TEXT_SUBSET || holdsRichText(inner)),
    );
    withRichText.set(schema, holds);
  }
  return holds;
}

/**
 * `value` with the rich text inside its lists and objects drawn, such as the answers of a `Faq`:
 * the components of other packages have no parser for it. A prop that is rich text itself stays a
 * string. What holds none is handed on as it is, so that `pathOf` finds its objects.
 */
function drawRichText(value: unknown, schema: A2uiPropSchema | undefined, nested = false): unknown {
  if (!schema) return value;
  if (nested && schema.format === A2UI_RICH_TEXT_SUBSET)
    return typeof value === "string" ? (
      <RichText subset={A2UI_RICH_TEXT_SUBSET} text={value} />
    ) : (
      value
    );
  if (typeof value !== "object" || value === null || !holdsRichText(schema)) return value;
  if (Array.isArray(value)) return value.map((item) => drawRichText(item, schema.items, true));
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      name,
      drawRichText(item, schema.properties?.[name], true),
    ]),
  );
}

function renderNode(node: A2uiNode, path: string, ctx: RenderCtx): ReactNode {
  if (ctx.invalid.has(path)) return null;
  if (typeof node === "string" || typeof node === "number") return node;
  const entry = ctx.catalog[node.type];
  if (!entry) return null;
  const key = path;
  const dataAttrs = {
    // On a stored page an `id` is what an anchor of a link points at, and it is unique there.
    ...(node.id && entry.schema.parents ? { id: a2uiElementId(node.id) } : {}),
    "data-a2ui-type": node.type,
    ...(node.id ? { "data-a2ui-id": node.id } : {}),
  };
  if (entry.schema.binding && node.props?.binding !== undefined) {
    return (
      <div key={key} {...dataAttrs}>
        <UnresolvedBlock pending={ctx.pending} binding={node.props.binding} />
      </div>
    );
  }
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(node.props ?? {})) {
    const schema = entry.schema.props[name];
    props[name] =
      schema?.type === "node" || entry.schema.slots?.[name]
        ? renderPropValue(value, `${path}.props.${name}`, ctx)
        : drawRichText(value, schema);
  }
  for (const [event, action] of Object.entries(node.on ?? {})) {
    const handlerName = entry.schema.events[event];
    if (!handlerName) continue;
    props[handlerName] = (...args: unknown[]) => {
      // A control's value travels only with `change`-style events; a click
      // carries no value (a button's `target.value` is an empty string).
      const value = event === "click" ? undefined : eventValue(args);
      ctx.onAction?.(action, { event, value, node, path });
    };
  }
  const children = entry.schema.children
    ? (node.children ?? []).map((child, i) => renderNode(child, `${path}.children[${i}]`, ctx))
    : undefined;
  if (entry.schema.builtin && node.type === "SiteFrame") {
    return <SiteFrame key={key} {...props} {...dataAttrs} />;
  }
  if (entry.schema.builtin) {
    return createElement(
      "div",
      {
        key,
        className: builtinClass(node.type, props, entry.schema.parents !== undefined),
        // The language of the page, which may differ from that of the app around it.
        ...(node.type === "Page" ? { lang: props.lang } : {}),
        ...dataAttrs,
      },
      ...(children ?? []),
    );
  }
  return createElement(
    entry.component as never,
    { key, ...props, ...dataAttrs },
    ...(children ?? []),
  );
}

/** A memoised subtree so a streaming parent re-render does not redraw settled siblings. */
const SurfaceTree = memo(function SurfaceTree({
  spec,
  catalog,
  invalid,
  onAction,
  pending,
}: {
  spec: A2uiSurfaceSpec;
  catalog: A2uiCatalog;
  invalid: Set<string>;
  onAction?: A2uiActionHandler;
  pending: boolean;
}) {
  return <>{renderNode(spec.root, "root", { catalog, invalid, onAction, pending })}</>;
});

/**
 * A tree that may be drawn: the spec together with what was refused in it and the
 * catalog that refused it. The three never travel apart — a spec drawn without its
 * own `invalid` set would show the nodes validation turned away.
 */
interface Frame {
  spec: A2uiSurfaceSpec;
  invalid: Set<string>;
  catalog: A2uiCatalog;
}

const NONE_INVALID = new Set<string>();

/** The drawable part of a checked surface; `null` when none of it may be drawn. */
function toFrame(validation: A2uiValidation, catalog: A2uiCatalog, pending: boolean): Frame | null {
  if (validation.ok) return { spec: validation.spec, invalid: NONE_INVALID, catalog };
  if (!pending || !validation.spec) return null;
  const invalid = invalidNodePaths(validation.errors);
  return invalid.has("root") ? null : { spec: validation.spec, invalid, catalog };
}

/**
 * The path of `target` in `value`: a link hands back the very `to` object of the tree, whatever
 * list or prop it sits in, and rich text its string. `node` is the element around it.
 */
function pathOf(
  value: unknown,
  target: unknown,
  path: string,
  node = path,
): { path: string; node: string } | null {
  if (value === target) return { path, node };
  if (typeof value !== "object" || value === null) return null;
  const inside = isA2uiElement(value) ? path : node;
  for (const [key, item] of Object.entries(value)) {
    const at = Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`;
    const found = pathOf(item, target, at, inside);
    if (found) return found;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The surface
// ---------------------------------------------------------------------------
export const A2uiSurface = forwardRef<HTMLDivElement, A2uiSurfaceProps>(function A2uiSurface(
  {
    surface,
    catalog = uiCatalog,
    onAction,
    resolveLink,
    page,
    currentPage,
    isStreaming = false,
    loading = false,
    onError,
    skeleton,
    className,
    ...props
  },
  ref,
) {
  const { t } = useLocale();
  const schema = useMemo(() => catalogSchema(catalog), [catalog]);

  // Parse (completing a streaming prefix), then validate. A string that is not
  // yet valid JSON even after completion is "incomplete", not invalid.
  const parsed = useMemo(() => {
    if (loading || surface == null) return { value: null, incomplete: false };
    if (typeof surface !== "string") return { value: surface, incomplete: false };
    const complete = parseSurfaceJson(surface, false);
    if (complete !== null) return { value: complete, incomplete: false };
    const partial = parseSurfaceJson(surface, true);
    return { value: partial, incomplete: surface.trim() !== "" };
  }, [surface, loading]);

  const validation = useMemo(
    () => (parsed.value === null ? null : validateA2uiSurface(parsed.value, schema)),
    [parsed.value, schema],
  );

  const pending = loading || isStreaming || parsed.incomplete;
  const empty = surface == null || (typeof surface === "string" && surface.trim() === "");

  // While pending, prune the failing subtrees and draw the rest; a settled
  // surface is all-or-nothing.
  const frame = useMemo(
    () => (validation ? toFrame(validation, catalog, pending) : null),
    [validation, catalog, pending],
  );

  // The last frame that painted, so an unparsable streaming chunk (mid-token) or
  // a momentarily root-invalid prefix keeps the previous frame on screen — pruned
  // exactly as it was. A frame says nothing about another catalog, so a changed
  // one checks the kept spec again before anything of it is drawn.
  const keptRef = useRef<Frame | null>(null);
  if (frame) {
    keptRef.current = frame;
  } else if (pending && keptRef.current && keptRef.current.catalog !== catalog) {
    keptRef.current = toFrame(validateA2uiSurface(keptRef.current.spec, schema), catalog, true);
  }
  const shown = frame ?? (pending ? keptRef.current : null);
  const [hasRendered, setHasRendered] = useState(false);
  useEffect(() => {
    if (shown && !hasRendered) setHasRendered(true);
  }, [shown, hasRendered]);

  const status: A2uiSurfaceStatus = loading
    ? "pending"
    : empty
      ? hasRendered
        ? "ready"
        : "idle"
      : pending
        ? "pending"
        : validation && !validation.ok
          ? "error"
          : "ready";

  // Terminal errors only — once per settled, invalid surface.
  // Keyed by the error LIST, not the input's identity, so a parent re-render
  // that passes an equal object literal does not report the same failure twice.
  const reportedRef = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "error" || !validation || validation.ok) return;
    const key = JSON.stringify(validation.errors);
    if (reportedRef.current === key) return;
    reportedRef.current = key;
    onError?.(validation.errors);
  }, [status, validation, onError]);

  const shownRoot = shown?.spec.root;
  const onErrorRef = useRef(onError);
  const reportedLinksRef = useRef(new Set<string>());
  // Before the links' own effects, which report through it.
  useInsertionEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  const { isStatic } = useContext(SiteLinkContext);
  const links = useMemo<SiteLinkContextValue>(
    () => ({
      resolveLink,
      currentPage,
      isStatic,
      ...(pending
        ? {}
        : {
            onUnresolved: (value, reason, code = "unresolved-link") => {
              const { path, node } = pathOf(shownRoot, value, "root") ?? {
                path: "root",
                node: "root",
              };
              const key = JSON.stringify([path, reason]);
              if (reportedLinksRef.current.has(key)) return;
              reportedLinksRef.current.add(key);
              onErrorRef.current?.([{ path, node, code, message: reason }]);
            },
          }),
    }),
    [resolveLink, currentPage, isStatic, pending, shownRoot],
  );

  const showSkeleton = status === "pending" && !shown;
  const title = shown?.spec.title;

  return (
    <div
      ref={ref}
      data-slot="a2ui-surface"
      data-status={status}
      className={cn("relative min-w-0", className)}
      {...(title ? { role: "group", "aria-label": title } : {})}
      {...props}
    >
      {showSkeleton ? (
        <div
          data-slot="a2ui-surface-skeleton"
          role="status"
          aria-live="polite"
          className="space-y-2"
        >
          <span className="sr-only">{t("ai.a2ui.loading")}</span>
          {skeleton ?? (
            <>
              <Skeleton className="h-6 w-1/3" />
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
              <Skeleton className="h-24 w-full" />
            </>
          )}
        </div>
      ) : null}
      {shown ? (
        <SiteLinkContext.Provider value={links}>
          <SitePageContext.Provider value={page}>
            <SurfaceTree
              spec={shown.spec}
              catalog={shown.catalog}
              invalid={shown.invalid}
              onAction={onAction}
              pending={pending}
            />
          </SitePageContext.Provider>
        </SiteLinkContext.Provider>
      ) : null}
      {status === "error" && validation && !validation.ok ? (
        <div
          data-slot="a2ui-surface-error"
          role="alert"
          // The status wash is the one separation gesture (surface-separation);
          // `-text` is the AA ink rung on a wash (status-rung).
          className="flex gap-2 rounded-md bg-destructive/10 p-3 text-body text-destructive-text"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{t("ai.a2ui.invalid")}</p>
            <ul className="space-y-0.5 text-caption">
              {validation.errors.slice(0, 8).map((e) => (
                <li key={`${e.path}:${e.code}`} className="break-words">
                  <code className="text-code">{e.path || "root"}</code> — {e.message}
                </li>
              ))}
              {validation.errors.length > 8 ? (
                <li>{t("ai.a2ui.moreErrors", { count: validation.errors.length - 8 })}</li>
              ) : null}
            </ul>
          </div>
        </div>
      ) : null}
      {page !== undefined && !shown ? (
        // Without its frame, the page still has its landmark and its skip link.
        <SiteShell>
          <SiteShellMain>{page}</SiteShellMain>
        </SiteShell>
      ) : null}
    </div>
  );
});

A2uiSurface.displayName = "A2uiSurface";

/** Re-exported so a host can pre-complete a streaming prefix itself (e.g. for a raw-JSON view). */
export { completeJson };
