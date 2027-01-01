/**
 * `@elabs-ai/components-ai/a2ui/static` — a stored page as HTML (#644), for a build script, a
 * worker or a server without a browser. It draws the page with the same `A2uiSurface` the editor
 * shows, so the two cannot drift apart.
 *
 * It reads and fetches nothing (D5). The host compiles the stylesheet, says where pages and
 * assets are, resolves the bindings first (`resolveBindings`) and stores what comes back.
 */
import { THEME_TOKEN_NAMES, type ThemeTokenName } from "@elabs-ai/components-tokens";
import { type ComponentType, Fragment, type ReactNode } from "react";
import { renderToString } from "react-dom/server";

import { A2uiSurface } from "./a2ui-surface";
import { type A2uiLinkResolver, resolveA2uiImage } from "./core/link";
import { type A2uiPageHead, a2uiPageHead, type A2uiSiteHead } from "./core/page";
import { walkElements } from "./core/resolve-bindings";
import type { A2uiError, A2uiSurfaceSpec } from "./core/spec";
import { type A2uiSiteContext, isA2uiElement, validateA2uiSurface } from "./core/validate";
import { SiteLinkContext } from "./site-link";
import { type A2uiCatalog, catalogSchema } from "./ui-catalog";

export interface RenderSurfaceOptions {
  /**
   * What the page and the frame are checked against and drawn with. For charts take the bindings
   * made for static HTML (`CHARTS_A2UI_STATIC_BINDINGS`): the others draw only in a browser.
   */
  catalog: A2uiCatalog;
  /** What the host knows about the site: the title, language and `noindex` a page falls back to. */
  site: A2uiSiteHead;
  /** The site's frame, a tree with a `SiteFrame` root. The page goes into its `<main>`. */
  frame?: unknown;
  /** The `id` of this page: its link in the frame gets `aria-current="page"`. */
  currentPage?: string;
  /** Where pages and assets are, as on `A2uiSurface`. */
  resolveLink?: A2uiLinkResolver;
  /** What exists on the site, as for `validateA2uiSurface`. What a tree names beside it is an error. */
  context?: A2uiSiteContext;
  /** The name of the theme, for `<html data-theme>`. */
  theme?: string;
  /** Values of the organization that replace those of the theme. They end up in `css`. */
  tokens?: Partial<Record<ThemeTokenName, string>>;
  /** Addresses of stylesheets for the document's head. */
  stylesheets?: string[];
  /** Goes around the whole tree, such as a `LocaleProvider` for the library's own words. */
  wrapper?: ComponentType<{ children: ReactNode }>;
}

export interface A2uiStaticFinding extends A2uiError {
  /** What `path` is in: the page, its frame, or the options of the call. */
  source: "page" | "frame" | "options";
}

export interface A2uiStaticPage {
  /** There are no `errors`. Publish the page only then. */
  ok: boolean;
  /**
   * The content of `<body>`. `null` when the page or the frame is invalid or cannot be drawn.
   * After any other error it is there, with a dead link as plain text or a chart missing.
   */
  html: string | null;
  /** The whole document around `html`, with its head and `css`. */
  document: string | null;
  /** `tokens` as a stylesheet. It is in `document` already. */
  css: string;
  /** The values in the document's head, for a host that writes its own. Not escaped. */
  head: A2uiPageHead | null;
  errors: A2uiStaticFinding[];
  /** As from `validateA2uiSurface`: the page is fine without, but would be better with. */
  warnings: A2uiStaticFinding[];
}

/** References a page can be drawn without, as in `resolveBindings`. */
const REFERENCES = new Set([
  "unknown-page",
  "unknown-anchor",
  "unknown-asset",
  "unknown-table",
  "unknown-view",
]);

const TOKEN_NAMES = new Set<string>(THEME_TOKEN_NAMES);
/** No quote, semicolon, brace, angle bracket, colon or backslash: a value cannot leave its rule. */
const TOKEN_VALUE = /^[\w#%.,+\-*/ ()]{1,256}$/;
/** What may stand before a parenthesis. Not `url`, `image-set` or `attr`: a token loads nothing. */
const TOKEN_FUNCTIONS =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|var|calc|min|max|clamp)?$/i;

function isTokenValue(value: unknown): value is string {
  if (typeof value !== "string" || !TOKEN_VALUE.test(value) || value.includes("/*")) return false;
  if (value.trim() === "") return false;
  let depth = 0;
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (depth < 0) return false;
  }
  const calls = [...value.matchAll(/([\w-]*)\(/g)];
  return depth === 0 && calls.every(([, name]) => TOKEN_FUNCTIONS.test(name!));
}

/** `html:root` wins over `[data-theme]` in the library's stylesheet, whichever loads first. */
function tokenCss(
  tokens: RenderSurfaceOptions["tokens"],
  refuse: (name: string, why: string) => void,
) {
  const lines = Object.entries(tokens ?? {}).flatMap(([name, value]) => {
    if (value === undefined) return [];
    if (!TOKEN_NAMES.has(name)) return refuse(name, "is no token of a theme") ?? [];
    if (!isTokenValue(value)) return refuse(name, "has no plain CSS value") ?? [];
    return `${name}:${value.trim()};`;
  });
  return lines.length ? `html:root{${lines.join("")}}` : "";
}

/** Nothing of it stays in the HTML: a canvas, or a part React left to the browser. */
const LEFT_TO_BROWSER = /<canvas[\s>]|<!--\$[!?]-->/;
const GRAPHIC = /<(?:svg|img|picture|table|video|audio|iframe)[\s>]/;
const isText = (html: string) => html.replace(/<[^>]*>/g, "").trim() !== "";

/**
 * The blocks of `spec` that are not complete as HTML. Each one that its catalog does not call
 * `"server"` is drawn once more on its own, which is the only way to know for a host's type.
 */
function notStatic(
  spec: A2uiSurfaceSpec,
  catalog: A2uiCatalog,
  draw: (element: ReactNode) => string,
  resolveLink: A2uiLinkResolver | undefined,
): A2uiError[] {
  // Without the rules on where a block may sit, any one can be the root.
  const alone: A2uiCatalog = Object.fromEntries(
    Object.entries(catalog).map(([type, entry]) => [
      type,
      { ...entry, schema: { ...entry.schema, parents: undefined } },
    ]),
  );
  const found: A2uiError[] = [];
  const blocks: [element: Parameters<Parameters<typeof walkElements>[3]>[0], path: string][] = [];
  walkElements(spec.root, "root", catalogSchema(catalog), (...block) => void blocks.push(block));
  // From the inside out: a block is not blamed for what is in it.
  for (const [element, path] of blocks.reverse()) {
    const schema = catalog[element.type]?.schema;
    if (!schema || schema.builtin || schema.rendering === "server") continue;
    if (schema.binding && element.props?.binding !== undefined) continue;
    if (found.some((inner) => inner.path.startsWith(`${path}.`))) continue;
    let why: string | undefined;
    try {
      const html = draw(
        <A2uiSurface
          surface={{ a2ui: spec.a2ui, root: element }}
          catalog={alone}
          resolveLink={resolveLink}
        />,
      );
      const isChart = schema.source === "@elabs-ai/components-charts";
      if (LEFT_TO_BROWSER.test(html)) why = "draws in a browser only";
      else if (!GRAPHIC.test(html) && (isChart || !isText(html))) why = "has nothing to show";
    } catch (error) {
      why = `threw: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (why)
      found.push({ path, node: path, code: "not-static", message: `"${element.type}" ${why}` });
  }
  return found.reverse();
}

/**
 * A stored page as HTML that is complete without JavaScript: text, images, links, menu, charts.
 *
 * ```ts
 * const { ok, document, errors } = renderSurfaceToHtml(tree, {
 *   catalog,
 *   frame,
 *   currentPage: "pricing",
 *   site: { title: "Harbourline", lang: "en", noindex: false },
 *   resolveLink: (to) => ({ href: "page" in to ? `/${to.page}` : `/files/${to.asset}` }),
 *   theme: "light",
 *   stylesheets: ["/site.css"],
 * });
 * ```
 *
 * The same input gives the same bytes. Every value of a tree is escaped, and none can become
 * markup, a script or an address with another scheme. It does not throw for stored data.
 *
 * Call it in plain Node, not in a React Server Components graph, where a host renders
 * `<A2uiSurface>` itself.
 */
export function renderSurfaceToHtml(page: unknown, options: RenderSurfaceOptions): A2uiStaticPage {
  const { catalog, site, frame, currentPage, resolveLink, context, theme, tokens } = options;
  const { stylesheets = [], wrapper: Wrapper = Fragment } = options;
  const errors: A2uiStaticFinding[] = [];
  const warnings: A2uiStaticFinding[] = [];
  type Source = A2uiStaticFinding["source"];
  const add = (source: Source, findings: A2uiError[], to = errors) =>
    to.push(...findings.map((finding) => ({ ...finding, source })));

  const css = tokenCss(tokens, (name, why) => {
    add("options", [
      { path: `tokens.${name}`, node: "", code: "invalid-value", message: `"${name}" ${why}` },
    ]);
  });

  const schema = catalogSchema(catalog);
  /** The tree when it may be drawn. */
  const check = (source: "page" | "frame", tree: unknown): A2uiSurfaceSpec | null => {
    // An anchor without a page is on the page drawn. The frame is on every page.
    const own = source === "page" ? { context, currentPage } : { context };
    const result = validateA2uiSurface(tree, schema, own);
    add(source, result.errors);
    add(source, result.warnings ?? [], warnings);
    const spec = result.spec;
    if (!spec || result.errors.some(({ code }) => !REFERENCES.has(code))) return null;
    const isFrame = isA2uiElement(spec.root) && spec.root.type === "SiteFrame";
    if (isFrame === (source === "frame")) return spec;
    const message = isFrame
      ? 'a "SiteFrame" is no page; pass it as "frame"'
      : 'the root of a frame must be a "SiteFrame"';
    add(source, [{ path: "root", node: "root", code: "invalid-root", message }]);
    return null;
  };
  const pageSpec = check("page", page);
  const frameSpec = frame === undefined ? undefined : check("frame", frame);
  const nothing = { ok: false, html: null, document: null, css, head: null, errors, warnings };
  if (!pageSpec || frameSpec === null) return nothing;

  const draw = (element: ReactNode) =>
    renderToString(
      <SiteLinkContext.Provider value={{ isStatic: true }}>
        <Wrapper>{element}</Wrapper>
      </SiteLinkContext.Provider>,
    );
  /** What the validator has said about the target already is not said twice. */
  const addMissing = (source: Source) => (missing: A2uiError[]) =>
    add(
      source,
      missing.filter(
        ({ path }) =>
          !errors.some(
            (e) => e.source === source && (e.path === path || e.path.startsWith(`${path}.`)),
          ),
      ),
    );
  const common = { catalog, resolveLink };
  const content = <A2uiSurface {...common} surface={pageSpec} onError={addMissing("page")} />;

  let html: string;
  let failure: unknown;
  try {
    html = draw(
      frameSpec ? (
        <A2uiSurface
          {...common}
          surface={frameSpec}
          currentPage={currentPage}
          page={content}
          onError={addMissing("frame")}
        />
      ) : (
        content
      ),
    );
  } catch (error) {
    draw(null); // Throws when it is the host's `wrapper` that fails.
    failure = error ?? new Error("unknown error");
    html = "";
  }
  const incomplete = [["page", pageSpec] as const, ["frame", frameSpec] as const].flatMap(
    ([source, spec]) => {
      const found = spec ? notStatic(spec, catalog, draw, resolveLink) : [];
      add(source, found);
      return found;
    },
  );
  if (failure !== undefined) {
    if (!incomplete.length) throw failure;
    return nothing;
  }

  const head = a2uiPageHead(pageSpec, site);
  const image = head.image && resolveA2uiImage(head.image, resolveLink);
  if (image && !image.ok)
    addMissing("page")([
      {
        path: "root.props.image",
        node: "root",
        code: "unresolved-image",
        message: image.reason,
      },
    ]);
  // React writes the tags, so it escapes every value.
  const shell = renderToString(
    <html lang={head.lang} data-theme={theme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{head.title}</title>
        {head.description ? <meta name="description" content={head.description} /> : null}
        {head.noindex ? <meta name="robots" content="noindex" /> : null}
        <meta property="og:title" content={head.title} />
        {head.description ? <meta property="og:description" content={head.description} /> : null}
        {image?.ok ? <meta property="og:image" content={image.src} /> : null}
        {stylesheets.map((href) => (
          <link key={href} rel="stylesheet" href={href} />
        ))}
        {/* Checked above: nothing in it can end the element. */}
        {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      </head>
      <body dangerouslySetInnerHTML={{ __html: html }} />
    </html>,
  );
  return {
    ok: errors.length === 0,
    html,
    document: `<!DOCTYPE html>${shell}`,
    css,
    head,
    errors,
    warnings,
  };
}
