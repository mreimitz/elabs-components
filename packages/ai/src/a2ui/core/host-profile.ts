/**
 * host-profile.ts — `defineSiteProfile`: a host application's own block types beside the
 * shipped ones (#657). The library reserves the syntax `<host>:<Type>`; the host names its
 * prefix. A host type obeys the rules of a shipped block (`profile-rules.ts`), and nothing a
 * host passes can change a shipped one.
 */
import type { A2uiBindingDeclaration } from "./binding";
import {
  checkConditions,
  checkDeclaration,
  closedBinding,
  closedHeadings,
  closedProp,
  closedSlots,
  composeTypes,
  copyGuidance,
  isRecord,
  type Refuse,
  TYPE_NAME,
} from "./profile-rules";
import {
  A2UI_TEXT_CHILD,
  type A2uiCatalogSchema,
  type A2uiGuidance,
  type A2uiHeadingRule,
  type A2uiProfile,
  type A2uiPropSchema,
  a2uiRootTypes,
  type A2uiSlotSchema,
} from "./spec";

/** A block type of the host, declared like a block of the profile. */
export interface A2uiHostType {
  /** One line for an author or an assistant. Default: `guidance.use`. */
  summary?: string;
  /**
   * Every prop, closed at every depth. Text a reader sees is `"text"` with a `maxLength`; any
   * other string is an `enum`, or a `"string"` with a `pattern`.
   */
  props?: Record<string, A2uiPropSchema>;
  /** Named places for text and for other host types. */
  slots?: Record<string, A2uiSlotSchema>;
  /** Takes a `binding` to a table in place of inline data. Names the props the data goes to. */
  binding?: A2uiBindingDeclaration;
  /** Takes the host types that name this one in `parents`. */
  children?: boolean;
  /** The types it may sit in: at least one that takes children, shipped or the host's own. */
  parents: string[];
  /**
   * The headings the component draws, in reading order: `[{ from: "title", level: 2 }]`. The
   * validator cannot see them, so without this it does not count them in the page's outline.
   */
  headings?: A2uiHeadingRule[];
  /** `"server"`: complete as static HTML. `"client"`: needs JavaScript to draw. */
  rendering: "server" | "client";
  guidance: A2uiGuidance;
}

export interface A2uiSiteProfileOptions {
  /** The host's prefix: lower-case letters, digits and hyphens, then a colon (`"atlas:"`). */
  hostNamespace?: string;
  /** The host's types by full name (`"atlas:AtlasChart"`). Needs `hostNamespace`. */
  hostTypes?: Record<string, A2uiHostType>;
  /**
   * The only types a page may use, shipped and host types alike. The root type always stays:
   * without it no page is valid.
   */
  allow?: string[];
}

const HOST_NAMESPACE = /^[a-z][a-z0-9-]{0,31}:$/;
const HOST_TYPE_KEYS = new Set(
  "summary props slots binding children parents headings rendering guidance".split(" "),
);

const fail: Refuse = (path, why) => {
  throw new Error(`defineSiteProfile: ${path ? `"${path}" ` : ""}${why}`);
};

/** `components` with only the types in `keep`, and no mention of the others as a child. */
function narrowed(components: A2uiCatalogSchema, keep: Set<string>): A2uiCatalogSchema {
  const kept = (types: string[]) => types.filter((t) => t === A2UI_TEXT_CHILD || keep.has(t));
  return Object.fromEntries(
    Object.entries(components)
      .filter(([type]) => keep.has(type))
      .map(([type, entry]) => [
        type,
        {
          ...entry,
          ...(entry.childTypes ? { childTypes: kept(entry.childTypes) } : {}),
          ...(entry.slots
            ? {
                slots: Object.fromEntries(
                  Object.entries(entry.slots).map(([name, slot]) => [
                    name,
                    { ...slot, accepts: kept(slot.accepts) },
                  ]),
                ),
              }
            : {}),
          // `parents` stays whole: emptied, it would turn the type into a root.
        },
      ]),
  );
}

/**
 * `profile` with a host's own types, or narrowed to a list, or both: a new profile for the
 * validator, the schema builder and `stampProfileVersion`. The input is not changed, and the
 * stamp stays that of `profile`.
 *
 * ```ts
 * const profile = defineSiteProfile(SITE_SAFE_PROFILE, {
 *   hostNamespace: "atlas:",
 *   hostTypes: {
 *     "atlas:AtlasChart": {
 *       props: { alt: { type: "text", required: true, maxLength: 500 } },
 *       parents: ["Page", "AssetFrame"],
 *       rendering: "server",
 *       guidance: { use: "Show a chart the workspace owns.", avoid: ["A chart with inline data"] },
 *     },
 *   },
 * });
 * ```
 *
 * Throws, with the type and prop named, for anything that would widen the profile outside the
 * host's namespace or leave a host type open.
 */
export function defineSiteProfile(
  profile: A2uiProfile,
  { hostNamespace, hostTypes = {}, allow }: A2uiSiteProfileOptions = {},
): A2uiProfile {
  const [root] = a2uiRootTypes(profile.components) ?? [];
  if (root === undefined)
    return fail("", "needs a profile with a root type, such as SITE_SAFE_PROFILE");
  if (hostNamespace !== undefined && !HOST_NAMESPACE.test(hostNamespace))
    fail("", `"hostNamespace" must look like "atlas:"; got ${JSON.stringify(hostNamespace)}`);

  const components: A2uiCatalogSchema = Object.fromEntries(
    Object.entries(profile.components).map(([type, entry]) => [type, { ...entry }]),
  );
  const refuseFor =
    (type: string): Refuse =>
    (path, why) =>
      fail(path ? `${type}.${path}` : type, why);

  for (const [type, src] of Object.entries(hostTypes)) {
    const refuse: Refuse = refuseFor(type);
    if (Object.hasOwn(components, type))
      refuse("", "is already in the profile; a host cannot change it");
    if (hostNamespace === undefined) return refuse("", 'needs a "hostNamespace"');
    if (!type.startsWith(hostNamespace) || !TYPE_NAME.test(type.slice(hostNamespace.length)))
      refuse("", `must be named "${hostNamespace}<Type>", in PascalCase`);
    if (!isRecord(src)) refuse("", "needs a declaration");
    for (const key of Object.keys(src))
      if (!HOST_TYPE_KEYS.has(key)) refuse("", `has unknown key "${key}"`);
    checkDeclaration(src, refuse);
    if (!src.parents.length) refuse("", 'needs at least one of "parents"; a host adds no root');
    const { props = {}, slots = {}, children = false } = src;
    if (!isRecord(props) || !isRecord(slots)) refuse("", 'needs "props" and "slots" by name');
    if (typeof children !== "boolean")
      refuse("", '"children" must be true or false; text goes in a prop or a slot');
    const closed = Object.fromEntries(
      Object.entries(props).map(([name, prop]) => [name, closedProp(name, prop, refuse)]),
    );
    checkConditions(closed, refuse);
    components[type] = {
      status: "approved",
      source: hostNamespace.slice(0, -1),
      summary: src.summary ?? src.guidance.use,
      rendering: src.rendering,
      ...(src.binding !== undefined
        ? closedBinding(src.binding, closed, slots, refuse)
        : { props: closed }),
      commonProps: false,
      slots: closedSlots(slots, props, refuse),
      children,
      parents: [...src.parents],
      ...(src.headings !== undefined
        ? { headings: closedHeadings(src.headings, closed, refuse) }
        : {}),
      idMaxLength: components[root]!.idMaxLength,
      events: {},
      guidance: copyGuidance(src.guidance),
    };
  }
  composeTypes(components, Object.keys(hostTypes), refuseFor);

  if (allow === undefined) return { ...profile, components };
  if (!Array.isArray(allow)) fail("", '"allow" must be a list of types');
  for (const type of allow)
    if (!Object.hasOwn(components, type)) fail(type, 'is in "allow", but not in the profile');
  const keep = new Set([...(a2uiRootTypes(components) ?? []), ...allow]);
  return { ...profile, components: narrowed(components, keep) };
}
