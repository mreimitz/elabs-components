/**
 * link.ts — where a link of a stored page may go (#639). One closed schema, used by `SiteLink`
 * and by every prop that names a target (navigation, rich text, a host's own types), and one
 * function that turns a target into an `href`. No React: every renderer shares both.
 *
 * The library knows neither the routes nor the assets of the host, so the host resolves those
 * two. What it answers is checked like the tree, because it ends up in the same `href`.
 */
import type { A2uiPropSchema } from "./spec";

/** A page of the same site, optionally a place on it, or an asset. The host knows the address. */
export type A2uiSiteTarget = { page: string; anchor?: string } | { asset: string };

/** A link target as stored in a tree: exactly one of four shapes. Never a raw `href`. */
export type A2uiLinkTarget =
  | A2uiSiteTarget
  /** An `https://` address outside the site. */
  | { external: string }
  /** One plain address, without `mailto:` and without header fields. */
  | { mailto: string };

/** An image as stored in a tree: an asset, never an address. */
export interface A2uiImageSource {
  asset: string;
}

/** What the address is for: a link the reader follows, or an image the page draws. */
export type A2uiAddressUse = "link" | "image";

/**
 * Implemented by the host: the address of a page or an asset, or nothing when it does not know
 * the target. A path (`/pricing`), a relative address or an `https://` URL.
 *
 * `use` is `"image"` when the page draws the asset itself (#642): return the image file then,
 * also where a link to the same asset opens a page about it. A host that has one address per
 * asset ignores it.
 */
export type A2uiLinkResolver = (
  to: A2uiSiteTarget,
  use: A2uiAddressUse,
) => { href: string } | null | undefined;

// As in `binding.ts`: an id starts with a letter or digit and has no `#`, `(` or `:`, so it is
// never a colour value, a CSS function or a link with a scheme.
const ID = "[A-Za-z0-9][\\w.\\-]{0,63}";
const PATH = `^${ID}(?:/${ID}){0,3}$`;
const HOST = "(?:[A-Za-z0-9][A-Za-z0-9\\-]{0,62}\\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9\\-]{1,59})";

/**
 * A lower-case `https://`, a public host name and no more before the path. That leaves out
 * every other scheme, `//host`, credentials, a port, an IP address, and whitespace, control
 * characters and backslashes, which a browser drops or rewrites.
 */
const externalUrl = (not = "") =>
  `^https://${HOST}(?:[/?#][^\\s\\u0000-\\u001f\\u007f-\\u009f\\\\"<>${not}]*)?$`;
const EXTERNAL = externalUrl();
/** No `?`, `&`, `%`, `,` or line break: nothing that adds a recipient or a header. */
const MAILTO = `^[A-Za-z0-9_][\\w.+'\\-]{0,63}@${HOST}$`;
const ANCHOR = "^\\w[\\w.\\-]{0,127}$";

/**
 * At least one character a reader can see. Spaces, control and format characters do not count,
 * nor do letters that draw nothing (the Hangul fillers, the blank Braille cell) or the variation
 * selectors.
 */
export const A2UI_VISIBLE_TEXT_PATTERN =
  "[^\\s\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u034f\\u061c\\u115f\\u1160\\u180e\\u200b-\\u200f" +
  "\\u202a-\\u202e\\u2060-\\u206f\\u2800\\u3164\\ufe00-\\ufe0f\\uffa0]";

/**
 * The `id` in the document of the element that has `id` in a stored tree: `site-<id>`. Every
 * renderer writes this one and a link's anchor points at it, so use it wherever a host builds
 * such a link itself (a table of contents, a resolver that returns its own `#…`).
 *
 * The prefix keeps a stored id away from the ids of the page around it (`root`, the target of a
 * label), and from `window.<id>`, which a browser makes out of a plain one.
 */
export const a2uiElementId = (id: string): string => `site-${id}`;

const closed = (
  description: string,
  properties: Record<string, A2uiPropSchema>,
  ...requiredProperties: string[]
): A2uiPropSchema => ({ type: "object", description, properties, requiredProperties });

const ASSET: A2uiPropSchema = { type: "string", pattern: PATH, refersTo: "asset" };

/**
 * The patterns of a target's parts, for the link syntax inside rich text (`rich-text.ts`). A
 * parenthesis ends the address there.
 */
export const TARGET_PATTERNS = {
  path: PATH,
  anchor: ANCHOR,
  external: externalUrl("()"),
  mailto: MAILTO,
};

/** The schema of a prop that takes an `A2uiImageSource`: an asset id, and no address. */
export const A2UI_IMAGE_SOURCE_SCHEMA: A2uiPropSchema = closed(
  "An image of the host application, by its asset id. Never an address.",
  { asset: ASSET },
  "asset",
);

/**
 * The schema of a prop that takes an `A2uiLinkTarget`, also for a host's own type. A page, an
 * anchor and an asset are marked `refersTo`, so the validator's `context` reports a missing one.
 */
export const A2UI_LINK_TARGET_SCHEMA: A2uiPropSchema = {
  type: "object",
  description:
    "Exactly one target: a page of this site, an asset, an https address outside the site, or an e-mail address.",
  anyOf: [
    closed(
      "A page of this site, optionally the element with this id on it.",
      {
        page: { type: "string", pattern: PATH, refersTo: "page" },
        anchor: { type: "string", pattern: ANCHOR, refersTo: "anchor" },
      },
      "page",
    ),
    closed("An asset of the host application.", { asset: ASSET }, "asset"),
    closed(
      "An address outside the site. It opens in a new tab.",
      {
        external: {
          type: "string",
          pattern: EXTERNAL,
          maxLength: 2048,
          format: "https-url",
          description: "A full https:// address.",
        },
      },
      "external",
    ),
    closed(
      "An e-mail address.",
      {
        mailto: {
          type: "string",
          pattern: MAILTO,
          maxLength: 254,
          description: "One address, without mailto:.",
        },
      },
      "mailto",
    ),
  ],
};

function parse(value: string, base?: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

const isPlainHttps = (url: URL): boolean =>
  url.protocol === "https:" && url.hostname !== "" && !url.username && !url.password;

/**
 * Does `value` parse as an `https` address without credentials (`format: "https-url"`)? The
 * pattern alone lets through a host name the URL parser refuses, such as a broken `xn--` label.
 */
export function isA2uiHttpsUrl(value: string): boolean {
  const url = parse(value);
  return url !== null && isPlainHttps(url);
}

const UNSAFE = /[\s\p{Cc}\\]/u;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const BASE = "https://site.invalid/";

/** Is this a path, a relative address or an `https://` URL, as the browser will read it? */
function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string" || href === "" || UNSAFE.test(href) || href.startsWith("//"))
    return false;
  const url = parse(href, BASE);
  if (!url || !isPlainHttps(url)) return false;
  return /^https:\/\//i.test(href) || (!SCHEME.test(href) && url.origin === new URL(BASE).origin);
}

/** There is no address. `reason` is for the host, not for the reader. */
interface Unresolved {
  ok: false;
  reason: string;
}

export type A2uiResolvedLink =
  | { ok: true; href: string; kind: "page" | "asset" | "external" | "mailto" }
  | Unresolved;

export type A2uiResolvedImage = { ok: true; src: string } | Unresolved;

/** The fields of `to` when they fit one of `shapes`, and only then. */
function readFields(to: unknown, shapes: A2uiPropSchema[]): Record<string, string> | null {
  if (typeof to !== "object" || to === null || Array.isArray(to)) return null;
  const fields = Object.entries(to).filter(([, value]) => value !== undefined);
  const fits = shapes.some(
    ({ properties, requiredProperties }) =>
      requiredProperties!.every((name) => fields.some(([key]) => key === name)) &&
      fields.every(([key, value]) => {
        if (!Object.hasOwn(properties!, key) || typeof value !== "string") return false;
        const { pattern, maxLength = Infinity } = properties![key]!;
        return value.length <= maxLength && new RegExp(pattern!, "u").test(value);
      }),
  );
  return fits ? (Object.fromEntries(fields) as Record<string, string>) : null;
}

/** Is `to` a target the schema accepts, its address parsed as well? */
export function isA2uiLinkTarget(to: unknown): to is A2uiLinkTarget {
  const target = readFields(to, A2UI_LINK_TARGET_SCHEMA.anyOf!);
  return target !== null && (target.external === undefined || isA2uiHttpsUrl(target.external));
}

/** Asks the host for the address of `target`, and checks the answer. Never throws. */
function askHost(
  target: Record<string, string>,
  use: A2uiAddressUse,
  resolveLink: A2uiLinkResolver | undefined,
): { ok: true; href: string } | Unresolved {
  const { page, asset } = target;
  const name = `the ${page !== undefined ? "page" : use === "image" ? "image" : "asset"} ${JSON.stringify(page ?? asset)}`;
  if (!resolveLink) return { ok: false, reason: `no "resolveLink" was given to look up ${name}` };
  let href: unknown;
  try {
    // A copy: what the resolver does to it must not change the tree.
    href = resolveLink({ ...target } as unknown as A2uiSiteTarget, use)?.href;
  } catch (error) {
    const why = error instanceof Error ? `: ${error.message}` : "";
    return { ok: false, reason: `"resolveLink" threw for ${name}${why}` };
  }
  if (href === undefined || href === null)
    return { ok: false, reason: `"resolveLink" does not know ${name}` };
  if (!isSafeHref(href))
    return {
      ok: false,
      reason: `"resolveLink" gave no path or https address for ${name}; got ${typeof href === "string" ? JSON.stringify(href) : typeof href}`,
    };
  return { ok: true, href };
}

/**
 * The address of a stored image, for any renderer: give it to an `<img>`, which runs no script
 * of an SVG, and never fetch it to write it into the page. Checked like a link, both ways:
 * `src` names an asset and nothing else, and the host answers with a path or an `https://`
 * address, so neither `data:` nor `javascript:` gets through. Never throws.
 */
export function resolveA2uiImage(src: unknown, resolveLink?: A2uiLinkResolver): A2uiResolvedImage {
  const source = readFields(src, [A2UI_IMAGE_SOURCE_SCHEMA]);
  if (!source) return { ok: false, reason: "the image source is not valid" };
  const answer = askHost(source, "image", resolveLink);
  return answer.ok ? { ok: true, src: answer.href } : answer;
}

/**
 * The `href` of a link target, for any renderer. It checks `to` again, since a stored tree may
 * arrive here without validation, and it checks what `resolveLink` answers. Never throws.
 *
 * A page whose address comes back without a `#` gets the target's anchor (`a2uiElementId`).
 */
export function resolveA2uiLink(to: unknown, resolveLink?: A2uiLinkResolver): A2uiResolvedLink {
  const target = readFields(to, A2UI_LINK_TARGET_SCHEMA.anyOf!);
  if (!target) return { ok: false, reason: "the link target is not valid" };
  const { page, anchor, external, mailto } = target;
  if (external !== undefined)
    return isA2uiHttpsUrl(external)
      ? { ok: true, href: new URL(external).href, kind: "external" }
      : { ok: false, reason: "the address is no valid https address" };
  if (mailto !== undefined) return { ok: true, href: `mailto:${mailto}`, kind: "mailto" };

  const answer = askHost(target, "link", resolveLink);
  if (!answer.ok) return answer;
  const { href } = answer;
  return {
    ok: true,
    href: anchor !== undefined && !href.includes("#") ? `${href}#${a2uiElementId(anchor)}` : href,
    kind: page !== undefined ? "page" : "asset",
  };
}
