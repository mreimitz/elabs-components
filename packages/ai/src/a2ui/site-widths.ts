import type { A2uiCatalogSchema, A2uiElement, A2uiPropSchema, A2uiSurfaceSpec } from "./core/spec";
import { isA2uiElement } from "./core/validate";

/** What every check of a stored page at different widths shares (#661). Not exported. */

/** The widths a site block is checked at, in px. */
export const SITE_WIDTHS = {
  /** The width of WCAG 1.4.10 (Reflow), and of the smallest viewport of Storybook. */
  reflow: 320,
  /** What this library means by "phone width"; the browser tests of the website use it too. */
  phone: 390,
  tablet: 768,
  desktop: 1280,
} as const;

/** One word that is wider than a phone at every text size. */
export const LONG_WORD = "Donaudampfschifffahrtsgesellschaftskapitänsmütze";
const LONG_RICH_TEXT = `${LONG_WORD} **${LONG_WORD}** [${LONG_WORD}](page:word)\n\n- ${LONG_WORD}`;

/** The names of every field in `value`: a text that is one of them points at a column of data. */
function fieldNames(value: unknown, names = new Set<string>()): Set<string> {
  if (typeof value !== "object" || value === null) return names;
  for (const [name, field] of Object.entries(value)) {
    if (!Array.isArray(value)) names.add(name);
    fieldNames(field, names);
  }
  return names;
}

function fill(value: unknown, schemas: A2uiPropSchema[], columns: Set<string>): unknown {
  const all = schemas.flatMap((schema) => [schema, ...(schema.anyOf ?? [])]);
  if (typeof value === "string") {
    const text = all.find(({ type, enum: closed }) => type === "text" && !closed);
    if (!text || columns.has(value)) return value;
    return text.format === "site-markdown-1" ? LONG_RICH_TEXT : LONG_WORD.slice(0, text.maxLength);
  }
  if (Array.isArray(value)) {
    const items = all.flatMap((schema) => schema.items ?? []);
    return value.map((item) => fill(item, items, columns));
  }
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, field]) => [
      name,
      fill(
        field,
        all.flatMap((schema) => schema.properties?.[name] ?? []),
        columns,
      ),
    ]),
  );
}

/** The same tree, with every visible text one long word. New blocks need nothing for it. */
export function withLongWords(spec: A2uiSurfaceSpec, catalog: A2uiCatalogSchema): A2uiSurfaceSpec {
  const columns = fieldNames(spec.root);
  const inNode = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(inNode);
    if (!isA2uiElement(node)) return typeof node === "string" ? LONG_WORD : node;
    const entry = catalog[node.type];
    const props = Object.entries(node.props ?? {}).map(([name, value]) => {
      const schema = entry?.props[name];
      const isNode = schema?.type === "node" || entry?.slots?.[name];
      return [name, isNode ? inNode(value) : fill(value, schema ? [schema] : [], columns)];
    });
    return {
      ...node,
      props: Object.fromEntries(props),
      ...(node.children ? { children: node.children.map(inNode) } : {}),
    };
  };
  return { ...spec, root: inNode(spec.root) as A2uiElement };
}

/**
 * The boxes `case` marks in `root` that scroll sideways, with the first element in each that
 * sticks out. What an `AssetFrame` cuts off counts as well: it would hide the same mistake.
 */
export function sidewaysScroll(root: ParentNode): string[] {
  const tooWide = (el: Element) => el.scrollWidth > el.clientWidth;
  return [...root.querySelectorAll<HTMLElement>("[data-case]")].flatMap((box) => {
    const name = box.dataset.case!;
    const cut = [...box.querySelectorAll("[data-slot=asset-frame], [data-slot=asset-frame-media]")];
    if (!tooWide(box) && !cut.some(tooWide)) return [];
    const end = box.getBoundingClientRect().right + 1;
    const first = [...box.querySelectorAll("*")].find(
      (el) => el.getBoundingClientRect().right > end,
    );
    const what = first?.closest("[data-a2ui-type]")?.getAttribute("data-a2ui-type");
    return [
      `${name}: ${box.scrollWidth} > ${box.clientWidth} px${what ? `, from ${what} <${first!.tagName.toLowerCase()}>` : ""}`,
    ];
  });
}
