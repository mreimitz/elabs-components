// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  type CheckDrawnColorsOptions,
  checkDrawnColors,
  collectDrawnColors,
  type DrawnColor,
  type DrawnLayer,
  type DrawnPage,
  THEME_COLORS,
} from "./drawn-colors";
import { THEME_TOKEN_NAMES } from "./theme-token-names.generated";

/**
 * The judge of the drawn proof (#648), in plain Node. What a real browser reads is tested in
 * `packages/ai/src/a2ui/site-drawn-colors.stories.tsx`.
 */
const WHITE = "oklch(1 0 0)";
const INK = "oklch(0.25 0.014 257)";
const INFO = "oklch(0.52 0.13 240)";
const THEME = { "--background": WHITE, "--foreground": INK, "--info": INFO };
const canvas: DrawnLayer = { colors: ["rgb(255, 255, 255)"] };

const pageOf = (drawn: DrawnColor[], more: Partial<DrawnPage> = {}): DrawnPage => ({
  page: "https://example.com/plans",
  theme: "light",
  width: 1280,
  colors: THEME,
  drawn,
  notChecked: [],
  ...more,
});
const paint = (value: string): DrawnColor => ({ selector: "p", property: "color", value });
const text = (value: string, ...behind: DrawnLayer[]): DrawnColor => ({
  ...paint(value),
  kind: "text",
  behind: [[...behind, canvas]],
});
const isTheme = (value: string, colors: Record<string, string> = THEME) =>
  checkDrawnColors(pageOf([paint(value)], { colors })).offTheme.length === 0;
const judge = (...drawn: DrawnColor[]) => checkDrawnColors(pageOf(drawn));
const ratio = (...drawn: DrawnColor[]) => judge(...drawn).lowContrast[0]?.ratio;

describe("what counts as a theme colour", () => {
  it.each([
    ["a token as it is written", INFO],
    ["an opacity step, bg-info/10", "oklch(0.52 0.13 240 / 0.1)"],
    ["the same step as color-mix() computes it", "oklab(0.52 -0.065 -0.112583 / 0.1)"],
    ["with an exponent, as Chromium writes it", "oklab(1 -4.47035e-8 2.98023e-8 / 0.5)"],
    ["with the keyword none", "oklch(1 none none)"],
    ["as rgb()", "rgb(255, 255, 255)"],
    ["as rgba()", "rgba(255, 255, 255, 0.4)"],
    ["as color(srgb)", "color(srgb 1 1 1 / 0.5)"],
    ["as hex", "#ffffff"],
    ["as lab(), which a build step may write", "lab(100 0 0)"],
    ["as lch()", "lch(100% 0 0)"],
    ["nothing at all: transparent", "rgba(0, 0, 0, 0)"],
    ["nothing at all: a clear colour of its own", "oklch(0.7 0.2 20 / 0)"],
  ])("%s", (_name, value) => expect(isTheme(value)).toBe(true));

  it.each([
    ["another colour", "rgb(255, 0, 0)"],
    ["another colour, hardly visible", "rgba(255, 0, 0, 0.04)"],
    ["a token that is off by three steps of 8 bits", "rgb(252, 255, 255)"],
    ["a mix of two tokens that nobody listed", "oklab(0.76 -0.0325 -0.0563)"],
    ["a form this check cannot read", "color(rec2020 1 0 0)"],
  ])("not %s", (_name, value) => expect(isTheme(value)).toBe(false));

  it("a mix of two tokens, once it is listed", () => {
    const mix = "oklab(0.76 -0.0325 -0.0563)";
    expect(isTheme(mix, { ...THEME, tint: mix })).toBe(true);
  });

  it("the organization's value of a token, and no longer the library's", () => {
    const own = { ...THEME, "--info": "oklch(0.55 0.2 20)" };
    expect(isTheme("oklch(0.55 0.2 20 / 0.1)", own)).toBe(true);
    expect(isTheme(INFO, own)).toBe(false);
  });

  it("a transparent token only as strong as it is", () => {
    const veil = { "--overlay": "oklch(0.5 0.2 20 / 0.5)" };
    expect(isTheme("oklch(0.5 0.2 20 / 0.25)", veil)).toBe(true);
    expect(isTheme("oklch(0.5 0.2 20)", veil)).toBe(false);
  });

  it("the host's own list wins over what the page says", () => {
    const page = pageOf([paint("rgb(255, 0, 0)")], { colors: { "--info": "rgb(255, 0, 0)" } });
    expect(checkDrawnColors(page).ok).toBe(true);
    expect(checkDrawnColors(page, { colors: THEME }).offTheme).toEqual([
      { selector: "p", property: "color", value: "rgb(255, 0, 0)" },
    ]);
  });

  it("nothing, when the page has no theme", () => {
    expect(checkDrawnColors(pageOf([paint(INK)], { colors: {} })).ok).toBe(false);
  });
});

describe("contrast", () => {
  const GREY = "rgb(148, 148, 148)"; // 3.03:1 on white

  it("names the pair, the element and the page", () => {
    expect(judge(text(GREY))).toMatchObject({
      ok: false,
      page: "https://example.com/plans",
      theme: "light",
      width: 1280,
      lowContrast: [
        {
          selector: "p",
          kind: "text",
          foreground: "#949494",
          background: "#ffffff",
          ratio: 3.03,
          required: 4.5,
        },
      ],
    });
  });

  it("large text and icons need 3:1, and a host may ask for more", () => {
    const large: DrawnColor = { ...text(GREY), kind: "large" };
    expect(ratio(large)).toBeUndefined();
    const strict = checkDrawnColors(pageOf([large]), { contrast: { large: 4.5 } });
    expect(strict.lowContrast).toHaveLength(1);
  });

  it("blends half-clear layers before it judges", () => {
    // Black at 50 % on white is #808080: 5.3:1 for black text, and under 4:1 for white.
    const half: DrawnLayer = { colors: ["rgba(0, 0, 0, 0.5)"] };
    expect(ratio(text("rgb(0, 0, 0)", half))).toBeUndefined();
    expect(judge(text("rgb(255, 255, 255)", half)).lowContrast[0]).toMatchObject({
      background: "#808080",
      ratio: 3.97,
    });
    // Two of them are darker than one.
    expect(ratio(text("rgb(0, 0, 0)", half, half))).toBe(2.01);
  });

  it("blends half-clear text", () => {
    expect(judge(text("rgba(0, 0, 0, 0.3)")).lowContrast[0]!.foreground).toBe("#b3b3b3");
    expect(ratio({ ...text("rgb(0, 0, 0)"), alpha: 0.3 })).toBe(2.1);
  });

  it("`opacity` fades a text together with its own ground", () => {
    const black: DrawnLayer = { colors: ["rgb(0, 0, 0)"] };
    expect(ratio(text("rgb(255, 255, 255)", black))).toBeUndefined();
    expect(judge(text("rgb(255, 255, 255)", black, { opacity: 0.2 })).lowContrast[0]).toMatchObject(
      { foreground: "#ffffff", background: "#cccccc", ratio: 1.6 },
    );
  });

  it("takes the worst place of a gradient, between its stops too", () => {
    const gradient: DrawnLayer = { colors: ["rgb(0, 0, 0)", "rgb(255, 255, 255)"] };
    const found = judge(text("rgb(128, 128, 128)", gradient)).lowContrast[0]!;
    expect(found).toMatchObject({ background: "#808080", ratio: 1 });
  });

  it("takes the worst of several points and of a layer that may be masked away", () => {
    const dark: DrawnLayer = { colors: ["rgb(0, 0, 0)"] };
    const points: DrawnColor = { ...text("rgb(0, 0, 0)"), behind: [[canvas], [dark, canvas]] };
    expect(ratio(points)).toBe(1);
    expect(ratio(text("rgb(255, 255, 255)", { ...dark, optional: true }))).toBe(1);
  });

  it("one clear paint is enough for an icon", () => {
    const part = (value: string): DrawnColor => ({
      ...text(value),
      selector: "path",
      kind: "mark",
      icon: "svg",
    });
    expect(ratio(part("rgb(240, 240, 240)"), part("rgb(0, 0, 0)"))).toBeUndefined();
    expect(judge(part("rgb(240, 240, 240)")).lowContrast[0]).toMatchObject({
      selector: "svg",
      kind: "mark",
      required: 3,
    });
  });
});

describe("a part with a data-theme of its own", () => {
  const night = { name: "dark", colors: { "--card": "rgb(1, 2, 3)" } };
  const inPart = (value: string, theme?: number): DrawnColor => ({
    selector: "p",
    property: "background-color",
    value,
    ...(theme !== undefined && { theme }),
  });
  const off = (record: DrawnColor, options?: CheckDrawnColorsOptions) =>
    checkDrawnColors(pageOf([record], { themes: [night] }), options).offTheme.length;

  it("is held against its own theme, and nothing else is", () => {
    expect(off(inPart("rgb(1, 2, 3)", 0))).toBe(0);
    expect(off(inPart("rgb(1, 2, 3)"))).toBe(1);
    expect(off(inPart("rgb(255, 0, 0)", 0))).toBe(1);
    expect(off(inPart(INK, 0))).toBe(0); // taken over from the page around it
  });

  it("is held against trusted colours when they are given", () => {
    const colors = THEME;
    expect(off(inPart("rgb(1, 2, 3)", 0), { colors })).toBe(1);
    expect(off(inPart("rgb(1, 2, 3)", 0), { colors, themes: { dark: night.colors } })).toBe(0);
    expect(off(inPart("rgb(1, 2, 3)", 0), { themes: { dark: {} } })).toBe(1);
  });
});

describe("what cannot be judged is said, not passed", () => {
  const photo: DrawnLayer = { unreadable: "the pixels of an image" };

  it("text over a picture", () => {
    const report = judge(text(INK, photo));
    expect(report.ok).toBe(true);
    expect(report.notChecked).toEqual([
      { selector: "p", reason: "contrast with the pixels of an image" },
    ]);
  });

  it("but text on its own ground over a picture is judged", () => {
    const report = judge(text("rgb(200, 200, 200)", { colors: [WHITE] }, photo));
    expect(report.notChecked).toEqual([]);
    expect(report.lowContrast).toHaveLength(1);
  });

  it("the point over a picture does not hide the faint one beside it", () => {
    const drawn: DrawnColor = {
      ...text("rgb(200, 200, 200)"),
      behind: [[photo, canvas], [canvas]],
    };
    const report = judge(drawn);
    expect(report.notChecked).toHaveLength(1);
    expect(report.lowContrast).toHaveLength(1);
  });

  it("an icon with one faint paint and one unknown paint", () => {
    const part = (value: string, ...layers: DrawnLayer[]): DrawnColor => ({
      ...text(value, ...layers),
      kind: "mark",
      icon: "svg",
    });
    const report = judge(part("rgb(240, 240, 240)"), part("transparent", photo));
    expect(report.lowContrast).toEqual([]);
    expect(report.notChecked).toHaveLength(1);
  });

  it("an empty page fails", () => {
    expect(judge()).toMatchObject({ ok: false, notChecked: [{ selector: "html" }] });
  });
});

it("lists every token, and the collector names nothing outside itself", () => {
  for (const name of THEME_TOKEN_NAMES) expect(THEME_COLORS[name]).toBe(`var(${name})`);
  const source = collectDrawnColors.toString();
  expect(source).not.toMatch(/THEME_COLORS|THEME_TOKEN_NAMES|parsePaint|__vi_|import\(|fetch\(/);
});
