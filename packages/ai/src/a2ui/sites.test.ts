import Ajv2020 from "ajv/dist/2020";
import { describe, expect, it } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import sitesJson from "../../schemas/sites.json";
import type { A2uiCatalogTypeSchema, A2uiElement, A2uiGuidance } from "./core";
import {
  diffA2uiProfiles,
  SITE_SAFE_PROFILE,
  stampProfileVersion,
  validateA2uiSurface,
} from "./core-entry";

/**
 * The manifest's `sites` section (#646), as `@elabs-ai/components-ai/a2ui/sites.json` ships it.
 * `packages/cli/test/a2ui-sites.test.mjs` holds the manifest to the same file.
 */
type Block = Pick<
  A2uiCatalogTypeSchema,
  | "status"
  | "replacedBy"
  | "phase"
  | "source"
  | "summary"
  | "rendering"
  | "slots"
  | "parents"
  | "headings"
> & { guidance: A2uiGuidance; schema: string };
const sites = sitesJson as unknown as {
  profile: string;
  profileVersion: string;
  schema: string;
  blocks: Record<string, Block>;
};
const { components } = SITE_SAFE_PROFILE;
const names = Object.keys(components);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);

/** `element` inside its parents, up to the root. A parent brings the props of its own example. */
function pageAround(element: A2uiElement): A2uiElement {
  const parents = components[element.type]!.parents!;
  if (!parents.length) return element;
  const parent = parents.find((type) => !components[type]!.parents!.length) ?? parents[0]!;
  const { slots = {}, guidance } = components[parent]!;
  const slot = Object.keys(slots).find((name) => slots[name]!.accepts.includes(element.type));
  const props = { ...guidance?.example?.props, ...(slot ? { [slot]: element } : {}) };
  return pageAround({ type: parent, props, ...(slot ? {} : { children: [element] }) });
}

const surface = (root: unknown) =>
  stampProfileVersion({ a2ui: "1", title: "Plans", root }, SITE_SAFE_PROFILE);

describe("the `sites` section", () => {
  it("lists the blocks of the validator and of the schema, no more and no fewer", () => {
    expect(Object.keys(sites.blocks).sort()).toEqual([...names].sort());
    const { action: _, node: __, element, ...defs } = siteSafeSchema.$defs;
    expect(Object.keys(sites.blocks).sort()).toEqual(Object.keys(defs).sort());
    expect(element.oneOf.map((one) => one.$ref).sort()).toEqual(
      Object.values(sites.blocks)
        .map((block) => block.schema)
        .sort(),
    );
    expect(sites).toMatchObject({
      profile: SITE_SAFE_PROFILE.profile,
      profileVersion: SITE_SAFE_PROFILE.profileVersion,
      schema: "@elabs-ai/components-ai/a2ui/site-safe.schema.json",
    });
  });

  it.each(names)("%s says what the profile says", (type) => {
    const entry = components[type]!;
    const { schema, ...block } = sites.blocks[type]!;
    expect(block).toEqual({
      status: entry.status,
      ...(entry.replacedBy ? { replacedBy: entry.replacedBy } : {}),
      phase: entry.phase,
      source: entry.source,
      summary: entry.summary,
      rendering: entry.rendering,
      slots: entry.slots,
      parents: entry.parents,
      ...(entry.headings ? { headings: entry.headings } : {}),
      guidance: entry.guidance,
    });
    expect(schema).toBe(`#/$defs/${type}`);
  });
});

describe("the guidance of every approved block", () => {
  const approved = names.filter((type) => components[type]!.status === "approved");

  it.each(approved)("%s: rules, and an example that is a valid page", (type) => {
    const { rules, example } = sites.blocks[type]!.guidance;
    expect(rules?.length).toBeGreaterThan(0);
    expect(example?.type).toBe(type);
    const tree = surface(pageAround(example!));
    expect(validateA2uiSurface(tree, components)).toMatchObject({ errors: [], warnings: [] });
    expect(accepts(tree), JSON.stringify(accepts.errors)).toBe(true);
    // Stored under the first release of the profile, before there was guidance to follow.
    const old = { ...tree, profileVersion: "1.0.0" };
    expect(validateA2uiSurface(old, components).ok).toBe(true);
    expect(accepts(old)).toBe(true);
  });

  it("changes no stored tree: new words are a patch of the profile", () => {
    const edited = structuredClone(SITE_SAFE_PROFILE);
    for (const entry of Object.values(edited.components))
      entry.guidance = { use: "Other words.", avoid: ["Nothing"] };
    const { breaking, requiredStep } = diffA2uiProfiles(edited, SITE_SAFE_PROFILE);
    expect({ breaking, requiredStep }).toEqual({ breaking: false, requiredStep: "patch" });
  });
});
