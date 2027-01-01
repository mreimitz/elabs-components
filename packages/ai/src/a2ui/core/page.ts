/**
 * page.ts — what a stored page is beyond its blocks (#645): the values of the document's head,
 * and an outline of headings a reader can follow. No React, and no markup: a renderer writes
 * the tags.
 */
import { type A2uiImageSource, A2UI_VISIBLE_TEXT_PATTERN } from "./link";
import type {
  A2uiCatalogSchema,
  A2uiElement,
  A2uiError,
  A2uiPropSchema,
  A2uiSurfaceSpec,
} from "./spec";

const PART = "[A-Za-z0-9]";
/**
 * The shape of a BCP 47 language tag: language, script, region, variants, extensions, private
 * use. Whether such a language exists is not checked.
 */
export const A2UI_LANGUAGE_TAG_PATTERN =
  "^[A-Za-z]{2,3}(?:-[A-Za-z]{3}){0,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|[0-9]{3}))?" +
  `(?:-(?:${PART}{5,8}|[0-9]${PART}{3}))*(?:-[0-9A-WY-Za-wy-z](?:-${PART}{2,8})+)*` +
  `(?:-[xX](?:-${PART}{1,8})+)?$`;

/** The schema of a prop that takes a language. */
export const A2UI_LANGUAGE_TAG_SCHEMA: A2uiPropSchema = {
  type: "string",
  pattern: A2UI_LANGUAGE_TAG_PATTERN,
  maxLength: 35,
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

const VISIBLE = new RegExp(A2UI_VISIBLE_TEXT_PATTERN, "u");
const isVisible = (v: unknown): v is string => typeof v === "string" && VISIBLE.test(v);

// ---------------------------------------------------------------------------
// The head
// ---------------------------------------------------------------------------

/** What the host knows about the site, for what a page does not say itself. */
export interface A2uiSiteHead {
  /** The title of a page without one, such as the name of the site. */
  title: string;
  /** The language of a page that does not say its own: a BCP 47 tag. */
  lang: string;
  /**
   * Keep search engines away from every page. Only the host knows who can open a release: pass
   * `true` for one that is not public.
   */
  noindex: boolean;
}

/** The values of a document's head. Plain text: whoever writes the tags escapes it. */
export interface A2uiPageHead {
  title: string;
  /** For `<html lang>`. */
  lang: string;
  description?: string;
  /** The preview image. `resolveA2uiImage` turns it into an address. */
  image?: A2uiImageSource;
  /** `true` when the host or the page says so: a page cannot open what the host closed. */
  noindex: boolean;
}

/**
 * The head of the document around a stored page. It always has a title and a language, from the
 * page or else from `site`. Pass a tree that `validateA2uiSurface` accepted.
 */
export function a2uiPageHead(page: A2uiSurfaceSpec, site: A2uiSiteHead): A2uiPageHead {
  const root = isRecord(page.root) ? (page.root as unknown as A2uiElement) : undefined;
  const { lang, description, image, noindex } = root?.props ?? {};
  return {
    title: isVisible(page.title) ? page.title.trim() : site.title,
    lang: typeof lang === "string" ? lang : site.lang,
    ...(isVisible(description) ? { description: description.trim() } : {}),
    ...(isRecord(image) ? { image: image as unknown as A2uiImageSource } : {}),
    noindex: site.noindex || noindex === true,
  };
}

// ---------------------------------------------------------------------------
// The outline
// ---------------------------------------------------------------------------

interface Heading {
  level: number;
  text: string;
  path: string;
  /** The path of the block that draws it. */
  node: string;
}

/** The texts at `from` (`"title"`, `"features[].title"`) in `value`, each with its path. */
function textsAt(value: unknown, from: string, path: string): { text: string; path: string }[] {
  let found = [{ value, path }];
  for (const step of from.split(".")) {
    const name = step.replace(/\[\]$/, "");
    found = found.flatMap((at) => {
      const next = isRecord(at.value) ? own(at.value, name) : undefined;
      const here = `${at.path}.${name}`;
      if (name === step) return [{ value: next, path: here }];
      return Array.isArray(next)
        ? next.map((item: unknown, i) => ({ value: item, path: `${here}[${i}]` }))
        : [];
    });
  }
  return found.flatMap((at) => (isVisible(at.value) ? [{ text: at.value, path: at.path }] : []));
}

/**
 * The headings under `node` in reading order, as the types of `catalog` say (`headings`). The
 * tree may be invalid, but it may not be deeper than `A2UI_MAX_DEPTH`.
 */
export function a2uiHeadings(node: unknown, catalog: A2uiCatalogSchema, path = "root"): Heading[] {
  const entry = isRecord(node) && typeof node.type === "string" && own(catalog, node.type);
  if (!entry) return [];
  const { props, children } = node as Record<string, unknown>;
  const values = isRecord(props) ? props : {};
  const out: Heading[] = [];
  for (const { from, level } of entry.headings ?? []) {
    const wanted =
      typeof level === "number"
        ? level
        : (own(values, level) ?? own(entry.props, level)?.default ?? undefined);
    if (typeof wanted !== "number") continue;
    for (const at of textsAt(values, from, `${path}.props`))
      out.push({ level: wanted, ...at, node: path });
  }
  const inside = (value: unknown, at: string) => {
    if (Array.isArray(value))
      value.forEach((item, i) => out.push(...a2uiHeadings(item, catalog, `${at}[${i}]`)));
    else out.push(...a2uiHeadings(value, catalog, at));
  };
  for (const name of Object.keys(entry.slots ?? {}))
    inside(own(values, name), `${path}.props.${name}`);
  if (entry.children) inside(children, `${path}.children`);
  return out;
}

/** What a page lacks for its readers. Every finding is a warning: the page is valid without. */
export function pageFindings(
  { title, root }: Record<string, unknown>,
  catalog: A2uiCatalogSchema,
): A2uiError[] {
  const type = isRecord(root) && typeof root.type === "string" ? root.type : undefined;
  if (type === undefined || !own(catalog, type)?.page) return [];
  const { props } = root as Record<string, unknown>;
  const out: A2uiError[] = [];
  const add = (code: A2uiError["code"], path: string, message: string, node = "root") =>
    out.push({ path, node, code, message });

  // A value of another type is an error already.
  if (title === undefined || (typeof title === "string" && !isVisible(title)))
    add("missing-title", "title", 'the page needs a "title" beside "root": the name of its tab');
  if (!isRecord(props) || props.lang === undefined)
    add("missing-lang", "root.props.lang", `"${type}" should say its language, such as "en"`);

  const headings = a2uiHeadings(root, catalog);
  const first = headings.find(({ level }) => level === 1);
  let before: Heading | undefined;
  for (const heading of headings) {
    const { level, path, node } = heading;
    if (level === 1 && heading !== first)
      add("second-h1", path, `a page has one level-1 heading, and ${first!.path} is it`, node);
    // A page may start at level 2: an app may draw the level-1 heading around it.
    const most = (before?.level ?? 1) + 1;
    if (level > most)
      add(
        "skipped-heading",
        path,
        before
          ? `a level-${level} heading after one of level ${before.level} (${before.path}); at most ${most} can follow`
          : `the first heading of the page has level ${level}; start with 1 or 2`,
        node,
      );
    before = heading;
  }
  return out;
}
