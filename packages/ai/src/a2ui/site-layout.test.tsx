import { MARKETING_A2UI_BINDINGS } from "@elabs-ai/components-marketing";
import { render, screen, within } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import siteSafeSchema from "../../schemas/a2ui-surface.site-safe.v1.schema.json";
import profile101 from "../../schemas/profiles/site-safe.1.0.1.json";
import { A2uiSurface } from "./a2ui-surface";
import {
  type A2uiProfile,
  type A2uiSurfaceSpec,
  diffA2uiProfiles,
  SITE_SAFE_PROFILE,
  validateA2uiSurface,
} from "./core-entry";
import { SITE_SAFE_UI_BINDINGS } from "./site-safe-bindings";
import { createA2uiCatalog } from "./ui-catalog";

/** Columns, stack, card, callout, heading and text of a stored page (#662). */
const { profile, profileVersion, components: SITE } = SITE_SAFE_PROFILE;
const NEW = ["Alert", "Card", "Grid", "Heading", "Stack", "Text"];
const catalog = createA2uiCatalog(
  { ...SITE_SAFE_UI_BINDINGS, ...MARKETING_A2UI_BINDINGS, AutoChart: () => null },
  SITE,
);
const accepts = new Ajv2020({ strict: false }).compile(siteSafeSchema);

type Node = { type: string; props?: object; children?: unknown[] };
const node = (type: string, props: object = {}, ...children: unknown[]): Node => ({
  type,
  props,
  ...(children.length ? { children } : {}),
});
const page = (...children: unknown[]) =>
  ({
    a2ui: "1",
    title: "Plans",
    profile,
    profileVersion,
    root: node("Page", { lang: "en" }, ...children),
  }) as unknown as A2uiSurfaceSpec;
const inSection = (...children: unknown[]) =>
  page(node("Section", { title: "Plans" }, ...children));
const text = (value: string) => node("RichText", { subset: "site-markdown-1", text: value });
const problems = (tree: unknown) => {
  const { errors } = validateA2uiSurface(tree, SITE);
  expect(accepts(tree), "the published schema agrees").toBe(errors.length === 0);
  return errors.map((e) => `${e.code}@${e.path.replace("root.children[0].", "")}`);
};
const findings = (tree: unknown) =>
  (validateA2uiSurface(tree, SITE).warnings ?? []).map((e) => `${e.code}@${e.path}`);
const draw = (tree: A2uiSurfaceSpec) => render(<A2uiSurface surface={tree} catalog={catalog} />);

const EVERYTHING = page(
  node("Heading", { text: "Arrivals", level: 1 }),
  node("Text", { text: "To the hour." }),
  node(
    "Section",
    { title: "Plans" },
    node(
      "Grid",
      { columns: 3, gap: "lg" },
      node("Card", { title: "Team", description: "For ten people." }, text("The **forecast**.")),
      node(
        "Stack",
        {},
        node("Heading", { text: "Or ask us", level: 3 }),
        node("Alert", { variant: "warning", title: "Prices change" }, text("On 1 March.")),
      ),
    ),
    node("Text", { text: "Without tax.", variant: "caption" }),
  ),
);

describe("the rules", () => {
  it("accepts a page that uses them all, without a warning", () => {
    expect(problems(EVERYTHING)).toEqual([]);
    expect(findings(EVERYTHING)).toEqual([]);
  });

  it.each<[string, Node, string]>([
    ["a clickable card", node("Card", { interactive: true }), "unknown-prop"],
    ["a card with a role", node("Card", { role: "button" }), "unknown-prop"],
    ["a card with a detail panel", node("Card", { detail: "More" }), "unknown-prop"],
    ["a class on a card", node("Card", { className: "p-0" }), "unknown-prop"],
    ["a live region", node("Alert", { role: "alert" }), "unknown-prop"],
    ["a tone that is no tone", node("Alert", { variant: "#ff0000" }), "invalid-value"],
    ["a heading without a level", node("Heading", { text: "Plans" }), "missing-prop"],
    ["a blank heading", node("Heading", { text: " ", level: 3 }), "invalid-value"],
    [
      "a size on a heading",
      node("Heading", { text: "A", level: 3, size: "title" }),
      "unknown-prop",
    ],
    [
      "a role of text that is no text",
      node("Text", { text: "1", variant: "kpi" }),
      "invalid-value",
    ],
    ["a row that may not wrap", node("Stack", { direction: "row", wrap: false }), "unknown-prop"],
    ["five columns", node("Grid", { columns: 5 }), "invalid-value"],
    ["a card in a card", node("Card", {}, node("Card")), "parent-violation"],
    ["a stack in a card", node("Card", {}, node("Stack")), "parent-violation"],
    ["a grid in a stack", node("Stack", {}, node("Grid")), "parent-violation"],
    ["a grid in a grid", node("Grid", {}, node("Grid")), "parent-violation"],
    ["bare text in a card", node("Card", {}, "Text"), "parent-violation"],
    [
      "a heading in a callout",
      node("Alert", {}, node("Heading", { text: "A", level: 3 })),
      "parent-violation",
    ],
  ])("refuses %s", (_name, block, code) => {
    const found = problems(inSection(block));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(new RegExp(`^${code}@children\\[0\\]`));
  });

  it("is a minor step from the released profile", () => {
    const diff = diffA2uiProfiles(profile101 as unknown as A2uiProfile, SITE_SAFE_PROFILE);
    expect(diff).toMatchObject({ breaking: false, requiredStep: "minor" });
  });

  it("the outline counts a heading and a card title, and no callout", () => {
    const at = "root.children[0].children[0].props";
    expect(findings(inSection(node("Heading", { text: "A", level: 4 })))).toEqual([
      `skipped-heading@${at}.text`,
    ]);
    expect(findings(inSection(node("Card", { title: "A", level: 4 })))).toEqual([
      `skipped-heading@${at}.title`,
    ]);
    expect(findings(inSection(node("Card", { title: "A" })))).toEqual([]);
    expect(findings(inSection(node("Card", { level: 6 })))).toEqual([]);
    expect(findings(inSection(node("Alert", { title: "A" })))).toEqual([]);
  });
});

describe("what is drawn", () => {
  it("the headings the validator counted, and no others", () => {
    draw(EVERYTHING);
    expect(screen.getAllByRole("heading").map((h) => `${h.tagName} ${h.textContent}`)).toEqual([
      "H1 Arrivals",
      "H2 Plans",
      "H3 Team",
      "H3 Or ask us",
    ]);
  });

  it("a callout is a note, and its icon says the tone", () => {
    for (const [variant, name] of [
      [undefined, "Note"],
      ["info", "Note"],
      ["success", "Success"],
      ["warning", "Warning"],
      ["destructive", "Important"],
    ]) {
      const { unmount } = draw(
        inSection(node("Alert", variant ? { variant } : {}, text("It is."))),
      );
      expect(screen.queryByRole("alert")).toBeNull();
      const note = screen.getByRole("note");
      expect(within(note).getByRole("img")).toHaveAccessibleName(name);
      expect(note).toHaveTextContent("It is.");
      unmount();
    }
  });

  it("a card is a plain box, with the level it was given", () => {
    draw(inSection(node("Card", { title: "Team", level: 4 })));
    expect(screen.getByRole("heading", { name: "Team" }).tagName).toBe("H4");
    const card = screen.getByText("Team").closest("[data-slot=card]")!;
    expect(card).not.toHaveAttribute("tabindex");
    expect(card.className).not.toMatch(/cursor-pointer|hover:/);
    expect(card.querySelector("[data-slot=card-content]")).toBeNull();
  });

  it("columns start as one, and a row wraps; a row of the general catalog stays as it was", () => {
    draw(inSection(node("Grid", { columns: 4 }, text("A")), node("Stack", { direction: "row" })));
    const grid = document.querySelector("[data-a2ui-type=Grid]")!;
    expect(grid).toHaveClass("grid-cols-1", "@xl:grid-cols-2", "@4xl:grid-cols-4");
    expect(grid.className).not.toMatch(/(^| )(sm|lg):/);
    expect(document.querySelector("[data-a2ui-type=Stack]")).toHaveClass("flex-row", "flex-wrap");
    const { container } = render(
      <A2uiSurface surface={{ a2ui: "1", root: { type: "Stack", props: { direction: "row" } } }} />,
    );
    const row = container.querySelector("[data-a2ui-type=Stack]")!;
    expect(row).toHaveClass("items-stretch");
    expect(row).not.toHaveClass("flex-wrap");
  });

  it("static HTML is complete: the same as in the browser", () => {
    const html = renderToStaticMarkup(<A2uiSurface surface={EVERYTHING} catalog={catalog} />);
    const still = document.createElement("div");
    still.innerHTML = html;
    const { container } = draw(EVERYTHING);
    expect(still.innerHTML).toBe(container.innerHTML);
    for (const type of NEW)
      expect(still.querySelector(`[data-a2ui-type=${type}]`), type).not.toBeNull();
    for (const type of NEW) expect(SITE[type]!.rendering, type).toBe("server");
  });
});
