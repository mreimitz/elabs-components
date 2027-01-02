/**
 * `@elabs-ai/components-tokens/drawn-colors` — the drawn proof (#648): which colours a finished
 * page really shows, and whether each comes from the theme and can be read.
 *
 * Two halves. `collectDrawnColors` runs INSIDE a page, in a browser the host owns.
 * `checkDrawnColors` judges what came back and runs anywhere, without a browser. Nothing here
 * imports React, so a rendering worker can take this entry alone.
 *
 * ```ts
 * const page = await browser.newPage({ reducedMotion: "reduce" }); // Playwright, in YOUR code
 * await page.goto(url);
 * const drawn = await page.evaluate(collectDrawnColors, { colors: THEME_COLORS });
 * const { ok, offTheme, lowContrast, notChecked } = checkDrawnColors(drawn);
 * ```
 *
 * A colour belongs to the theme when it is
 *  - a token of the theme where it is drawn (a part with its own `data-theme` has its own), or of the
 *    page around that part; in whatever form the browser computes (`oklch()`, `oklab()`, `lab()`, `rgb()`, …),
 *    with the values of the organization, because the page itself resolves the tokens;
 *  - an opacity step of a token: `bg-info/10`, or `color-mix(in oklab, var(--info) 10%, transparent)`;
 *  - one of the mixes of two tokens listed in `colors`. Any OTHER mix fails: the lines between all
 *    pairs of tokens run through nearly every colour there is, so a general rule would prove nothing.
 * `currentColor` is judged as the colour it takes. In a gradient, a shadow or a filter every colour
 * is judged on its own. What is fully transparent draws nothing and is left out.
 */
import { contrastRatioSrgb, oklchToSrgb } from "./color-contrast";
import { labToHex } from "./resolve-token-color";
import { THEME_TOKEN_NAMES } from "./theme-token-names.generated";

/** One thing behind a text or an icon, as the browser computed it. */
export type DrawnLayer =
  /** A paint. More than one colour is a gradient. `optional`: a mask may hide it at this point. */
  | { colors: string[]; alpha?: number; optional?: boolean }
  /** Everything above this entry is drawn together, with this `opacity`. */
  | { opacity: number }
  /** Computed style does not say what is drawn here. */
  | { unreadable: string };

export interface DrawnColor {
  /** A CSS selector that finds the element, with `::before` and the like at its end. */
  selector: string;
  /** The CSS property, such as `color`, `background-color` or `fill`. */
  property: string;
  /** The computed colour. */
  value: string;
  /** What contrast it needs. Without it, only the colour itself is judged. */
  kind?: "text" | "large" | "mark";
  /** `fill-opacity` or `stroke-opacity`, which are not part of `value`. */
  alpha?: number;
  /** For a mark: the icon it belongs to. One of its paints has to stand out, not each one. */
  icon?: string;
  /** Inside an element with a `data-theme` of its own: which entry of `themes` holds there. */
  theme?: number;
  /** What is behind it at up to three points, from the top down. The last entry is the canvas. */
  behind?: DrawnLayer[][];
}

/** A place that was not judged, and why. */
export interface NotChecked {
  selector: string;
  reason: string;
}

/** What `collectDrawnColors` returns. Plain data, so it can cross a process. */
export interface DrawnPage {
  /** The address of the page, for the report. */
  page: string;
  /** `data-theme` of the page. */
  theme: string | null;
  /** The width of the window in px: a page may draw other elements at another width. */
  width: number;
  /** The theme as this page resolves it: a name, and the computed colour. */
  colors: Record<string, string>;
  /** The same for each part of the page with a `data-theme` of its own. */
  themes?: { name: string; colors: Record<string, string> }[];
  drawn: DrawnColor[];
  notChecked: NotChecked[];
}

export interface CollectDrawnColorsOptions {
  /** Names and CSS values of the theme's colours: `THEME_COLORS`, plus your own mixes of tokens. */
  colors: Record<string, string>;
  /** A selector, to look at one part of the page only. Its own `data-theme` counts then. */
  within?: string;
}

const SERIES = [
  ...Array.from({ length: 12 }, (_, i) => `--chart-${i + 1}`),
  ...Array.from({ length: 7 }, (_, i) => `--chart-mono-${i + 1}`),
  "--chart-accent",
  "--chart-line-primary",
  "--chart-line-secondary",
];

/**
 * The colours of a theme, as CSS values for the page to resolve: every token, and the one mix of
 * two tokens the library draws with (a chart label in the colour of its series). Spread it to add
 * a mix of your own: `{ ...THEME_COLORS, tint: "color-mix(in oklab, var(--info) 20%, var(--card))" }`.
 */
export const THEME_COLORS: Record<string, string> = Object.fromEntries([
  ...THEME_TOKEN_NAMES.map((name) => [name, `var(${name})`]),
  // `seriesLabelInk` of `…-charts`, whose test holds the two together.
  ...SERIES.map((name) => [
    `${name} as a label`,
    `color-mix(in oklab, var(${name}) 41%, var(--chart-label))`,
  ]),
]);

/**
 * Read every colour a page draws. Hand it to your own browser: `page.evaluate(collectDrawnColors,
 * { colors: THEME_COLORS })`. It uses nothing from outside its own body.
 *
 * Use a tab of its own, because it works on the page. It scrolls, opens closed `<details>`, adds and
 * removes a hidden element and a style sheet, and ends running transitions. All but the last it puts
 * back. It makes no request itself, but the page may: scrolling or opening can start lazy loading,
 * and scripts of the page may react.
 *
 * Let the page settle first: fonts and images loaded, and reduced motion, or a colour is read
 * halfway through an animation. Show what fades in on scroll first: with `opacity: 0` it is listed
 * as not checked. What is `display: none` or `visibility: hidden` is not drawn and not read, so run
 * it once for each theme and width you publish.
 *
 * In a script run by a tool that keeps function names (`tsx`, esbuild's `keepNames`), define its
 * helper in the page first: `page.addInitScript("globalThis.__name = (f) => f")`.
 */
export function collectDrawnColors(options: CollectDrawnColorsOptions): DrawnPage {
  /**
   * `<input name="children">` hides `form.children`, and `<img name="body">` hides `document.body`.
   * So read both by way of their prototype, where the real properties are.
   */
  const plain = <T extends object>(thing: T): T =>
    thing instanceof HTMLFormElement || thing === (document as object)
      ? new Proxy(thing, {
          get(of, key) {
            const value: unknown = Reflect.get(Object.getPrototypeOf(of) as object, key, of);
            return typeof value === "function" ? (value.bind(of) as unknown) : value;
          },
          set: (of, key, value) => Reflect.set(Object.getPrototypeOf(of) as object, key, value, of),
        })
      : thing;
  const doc = plain(document);
  const root = options.within ? doc.querySelector(options.within) : doc.documentElement;
  if (!root) throw new Error(`collectDrawnColors: nothing matches "${options.within}"`);

  const drawn: DrawnColor[] = [];
  const notChecked: NotChecked[] = [];
  const COLOR =
    /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[\da-f]{3,8}\b|\b(?:currentcolor|transparent)\b/gi;
  const PSEUDO = ["::before", "::after"];
  const CONTROL =
    "a[href], button, summary, [role=button], [role=link], [role=menuitem], [role=tab]";
  const SHAPE = "path, rect, circle, ellipse, line, polyline, polygon";
  const UNREADABLE: Record<string, string> = {
    img: "the pixels of an image",
    image: "the pixels of an image",
    video: "the pixels of a video",
    canvas: "the pixels of a canvas",
    iframe: "another document",
    object: "another document",
    embed: "another document",
    use: "a copy of a shape from elsewhere",
  };

  const isClear = (value: string) =>
    value === "transparent" || /(?:,\s*|\/\s*)0(?:\.0+)?%?\)$/.test(value.replace(/^rgb\(.*$/, ""));
  const noUrls = (value: string) => value.replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, "");
  /** The colours in a gradient, a shadow or a filter. */
  const colorsIn = (value: string, current: string) =>
    (noUrls(value).match(COLOR) ?? []).map((c) => (/^currentcolor$/i.test(c) ? current : c));
  /** The layers of `background-image`, split at the commas between them. */
  const layersIn = (value: string) => {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i <= value.length; i++) {
      if (value[i] === "(") depth++;
      if (value[i] === ")") depth--;
      if (i === value.length || (value[i] === "," && depth === 0)) {
        parts.push(value.slice(start, i).trim());
        start = i + 1;
      }
    }
    return parts.filter((part) => part && part !== "none");
  };

  const names = new Map<Element, string>();
  const nameOf = (el: Element): string => {
    const known = names.get(el);
    if (known) return known;
    const parts: string[] = [];
    for (let real: Element | null = el; real; real = plain(real).parentElement) {
      const at = plain(real);
      const id = at.id && `#${CSS.escape(at.id)}`;
      if (id && doc.querySelectorAll(id).length === 1) {
        parts.unshift(id);
        break;
      }
      const tag = CSS.escape(at.localName);
      if (real === doc.documentElement || real === doc.body) {
        parts.unshift(tag);
        break;
      }
      const slot = real === el ? at.getAttribute("data-slot") : null;
      let nth = 1;
      for (let s = at.previousElementSibling; s; s = plain(s).previousElementSibling)
        if (plain(s).localName === at.localName) nth++;
      parts.unshift(`${tag}${slot ? `[data-slot="${CSS.escape(slot)}"]` : ""}:nth-of-type(${nth})`);
    }
    const name = parts.join(" > ");
    names.set(el, name);
    return name;
  };
  const ancestors = (el: Element) => {
    const list: Element[] = [];
    for (let at: Element | null = el; at; at = plain(at).parentElement) list.push(at);
    return list;
  };

  // A colour that is on its way to another one is not the one the page shows.
  for (const animation of doc.getAnimations())
    if (typeof CSSTransition === "function" && animation instanceof CSSTransition)
      animation.finish();

  // --- The theme, resolved by the page itself ---------------------------------------------------
  /** CSS values as the colours they have inside `host`. What is not a colour is left out. */
  const resolveIn = (host: Element, values: Record<string, string>) => {
    const parent = doc.createElement("span");
    const probe = doc.createElement("span");
    parent.style.cssText = "position:absolute;width:0;height:0;color:rgb(1, 2, 3)";
    probe.style.cssText = "transition:none";
    parent.append(probe);
    plain(host).append(parent);
    const found: Record<string, string> = {};
    try {
      for (const [name, value] of Object.entries(values)) {
        probe.style.color = "";
        probe.style.color = value;
        const color = getComputedStyle(probe).color;
        // Not a colour (a radius, a font): the property inherits.
        if (color && color !== "rgb(1, 2, 3)") found[name] = color;
      }
    } finally {
      parent.remove();
    }
    return found;
  };
  const colors = resolveIn(root, options.colors);
  const systemCanvas = resolveIn(root, { canvas: "Canvas" }).canvas ?? "rgb(255, 255, 255)";

  const THEMED = "[data-theme]";
  const pageScope = plain(root).closest(THEMED);
  const themes: NonNullable<DrawnPage["themes"]> = [];
  const scopes = new Map<Element, number | undefined>();
  /** The entry of `themes` that holds for an element, or `undefined` for the theme of the page. */
  const themeOf = (el: Element) => {
    const scope = plain(el).closest(THEMED);
    if (!scope || scope === pageScope) return undefined;
    if (!scopes.has(scope)) {
      const own = resolveIn(scope, options.colors);
      const isSame = (at: Record<string, string>) => JSON.stringify(at) === JSON.stringify(own);
      const name = plain(scope).getAttribute("data-theme") ?? "";
      let index: number | undefined;
      if (!isSame(colors)) {
        index = themes.findIndex((t) => t.name === name && isSame(t.colors));
        if (index < 0) index = themes.push({ name, colors: own }) - 1;
      }
      scopes.set(scope, index);
    }
    return scopes.get(scope);
  };
  let theme: number | undefined;
  const draw = (record: DrawnColor) =>
    drawn.push(theme === undefined ? record : { ...record, theme });
  const skip = (selector: string, reason: string) => notChecked.push({ selector, reason });

  /** Behind everything: the background of `<html>`, or else of `<body>`, or else the browser's. */
  const ground = [doc.documentElement, doc.body]
    .map((el) => el && getComputedStyle(el).backgroundColor)
    .find((value) => value && !isClear(value));
  const canvas = ground || systemCanvas;
  if (!ground && !options.within)
    draw({ selector: "html", property: "background-color", value: systemCanvas });

  // --- What is behind a point -------------------------------------------------------------------
  const masked = (style: CSSStyleDeclaration) => !!style.maskImage && style.maskImage !== "none";
  /** What changes everything in an element in a way this check does not work out. */
  const veilsOf = (style: CSSStyleDeclaration): DrawnLayer[] => {
    const veils: DrawnLayer[] = [];
    if (style.mixBlendMode !== "normal") veils.push({ unreadable: "a blend mode" });
    if (masked(style)) veils.push({ unreadable: "a mask" });
    const isShadow = /^(?:drop-shadow\((?:[^()]|\([^()]*\))*\)\s*)+$/.test(style.filter);
    const isBlur = /^(?:none|blur\([^()]*\))?$/.test(style.backdropFilter || "");
    if ((style.filter !== "none" && !isShadow) || !isBlur) veils.push({ unreadable: "a filter" });
    return veils;
  };
  /** The ground a style paints: inner shadows, images, the colour. */
  const groundOf = (style: CSSStyleDeclaration, alpha = 1): DrawnLayer[] => {
    const list: DrawnLayer[] = [];
    const extra = { ...(masked(style) && { optional: true }), ...(alpha < 1 && { alpha }) };
    for (const shadow of layersIn(style.boxShadow)) {
      if (!shadow.includes("inset") || colorsIn(shadow, style.color).every(isClear)) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = (shadow.match(/-?[\d.]+px/g) ?? []).map(
        parseFloat,
      );
      if (Math.max(Math.abs(x), Math.abs(y)) + blur + spread > 8)
        list.push({ unreadable: "an inner shadow" });
    }
    for (const layer of layersIn(
      style.backgroundClip.includes("text") ? "" : style.backgroundImage,
    )) {
      const found = colorsIn(layer, style.color);
      if (/^url\(|image-set\(|element\(/.test(layer))
        list.push({ unreadable: "the pixels of a background image" });
      else if (found.length) list.push({ colors: found, ...extra });
    }
    if (!isClear(style.backgroundColor)) list.push({ colors: [style.backgroundColor], ...extra });
    return list;
  };

  const isMoved = (style: CSSStyleDeclaration) =>
    [style.transform, style.translate, style.rotate, style.scale].some((v) => v && v !== "none");
  const isPlaced = (style: CSSStyleDeclaration) => /absolute|fixed/.test(style.position);
  /** Where an absolute `::before` or `::after` is, or `undefined` when that is hard to say. */
  const boxOfPseudo = (el: Element, style: CSSStyleDeclaration): DOMRect | undefined => {
    const px = (name: string) => parseFloat(style.getPropertyValue(name));
    const chain = ancestors(el);
    let [left, top] = [px("left") + px("margin-left"), px("top") + px("margin-top")];
    if (isMoved(style)) return undefined;
    if (style.position === "fixed") {
      if (chain.some((at) => isMoved(getComputedStyle(at)))) return undefined;
    } else {
      const holder = chain.find((at) => {
        const own = getComputedStyle(at);
        return own.position !== "static" || isMoved(own);
      });
      if (!(holder instanceof HTMLElement)) return undefined;
      const at = plain(holder);
      const rect = at.getBoundingClientRect();
      // Scaled, turned, or broken over lines: the numbers of the style do not fit the screen.
      if (Math.abs(rect.width - at.offsetWidth) > 1 || Math.abs(rect.height - at.offsetHeight) > 1)
        return undefined;
      if (at.getClientRects().length > 1) return undefined;
      const isPage = holder === doc.documentElement;
      left += rect.left + at.clientLeft - (isPage ? 0 : at.scrollLeft);
      top += rect.top + at.clientTop - (isPage ? 0 : at.scrollTop);
    }
    const sum = (sides: string[]) =>
      style.boxSizing === "border-box"
        ? 0
        : sides.reduce((all, at) => all + px(`padding-${at}`) + px(`border-${at}-width`), 0);
    const width = px("width") + sum(["left", "right"]);
    const height = px("height") + sum(["top", "bottom"]);
    if (![left, top, width, height].every(Number.isFinite)) return undefined;
    return new DOMRect(left, top, width, height);
  };
  const isIn = (box: DOMRect, x: number, y: number) =>
    x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

  /**
   * What an element paints at a point, from the top down. `text`: for the text of this element
   * itself, or of its `::before` or `::after` when it says which.
   */
  const paintsOf = (el: Element, x: number, y: number, text?: string): DrawnLayer[] => {
    const style = getComputedStyle(el);
    const tag = plain(el).localName;
    if (UNREADABLE[tag]) return [{ unreadable: UNREADABLE[tag] }];
    if (el instanceof SVGGeometryElement) {
      const matrix = el.getScreenCTM();
      const inside =
        !matrix || el.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix.inverse()));
      const paint = inside && style.fill !== "none" ? "fill" : "stroke";
      const value = style[paint];
      const alpha = Number(paint === "fill" ? style.fillOpacity : style.strokeOpacity);
      if (value === "none" || isClear(value)) return [];
      if (!value.startsWith("url(")) return [{ colors: [value], alpha }];
      const id = /#([^"')]+)/.exec(value)?.[1];
      const stops = id ? [...(doc.getElementById(id)?.querySelectorAll("stop") ?? [])] : [];
      if (!stops.length) return [{ unreadable: "a pattern" }];
      return [{ colors: stops.map((stop) => getComputedStyle(stop).stopColor), alpha }];
    }
    if (el instanceof SVGElement && tag !== "svg") return [];
    const list: DrawnLayer[] = [];
    for (const pseudo of PSEUDO) {
      const part = getComputedStyle(el, pseudo);
      if (part.content === "none" || !isPlaced(part) || part.visibility !== "visible") continue;
      const paints = Number(part.opacity) > 0 ? groundOf(part, Number(part.opacity)) : [];
      if (!paints.length || text === pseudo) continue;
      const box = boxOfPseudo(el, part);
      if (!box) list.push({ unreadable: `a ${pseudo} whose place is not known` });
      else if (isIn(box, x, y)) {
        // Without a `z-index` below 0 it lies over the words of its element, not behind them.
        if (text === "" && !masked(part) && !(Number(part.zIndex) < 0))
          list.push({ unreadable: "something drawn over it" });
        list.push(...paints);
      }
    }
    list.push(...groundOf(style));
    return list;
  };

  const faded = (el: Element) => Number(getComputedStyle(el).opacity) < 1;
  /** Everything behind `el` at a point. `own`: with the paint of `el` itself, as for a text. */
  const layersBehind = (
    el: Element,
    x: number,
    y: number,
    own: boolean,
    pseudo = "",
  ): DrawnLayer[] => {
    const chain = ancestors(el);
    const layers = chain.flatMap((at) => veilsOf(getComputedStyle(at)));
    const holds = (at: Element, inner: Element) => plain(at).contains(inner);
    const hit = doc.elementsFromPoint(x, y);
    const from = hit.findIndex((at) => (own ? at === el : at !== el && holds(at, el)));
    const first = from < 0 ? hit.findIndex((at) => at !== el && holds(at, el)) : from;
    let stack = own ? chain : chain.slice(1);
    if (first >= 0) {
      stack = hit.slice(first).filter((at) => own || !holds(el, at));
      if (own && from < 0) stack.unshift(el);
      for (const over of hit.slice(0, first)) {
        if (holds(el, over) || holds(over, el)) continue;
        // A bar that stays on screen is over this text only while the page is scrolled here.
        const isAside = (style: CSSStyleDeclaration) =>
          /fixed|sticky/.test(style.position) || Number(style.opacity) === 0;
        if (ancestors(over).some((at) => isAside(getComputedStyle(at)))) continue;
        if (paintsOf(over, x, y).length) layers.push({ unreadable: "something drawn over it" });
      }
    }
    let groups = chain.filter(faded);
    for (const at of stack) {
      for (const group of groups.filter((g) => !holds(g, at)))
        layers.push({ opacity: Number(getComputedStyle(group).opacity) });
      groups = groups.filter((g) => holds(g, at));
      // The opacity of what this layer alone is in.
      const alone = ancestors(at)
        .filter((g) => faded(g) && !groups.includes(g) && !holds(g, el))
        .reduce((alpha, g) => alpha * Number(getComputedStyle(g).opacity), 1);
      for (const layer of paintsOf(at, x, y, own && at === el ? pseudo : undefined))
        layers.push(
          "colors" in layer && alone < 1 ? { ...layer, alpha: (layer.alpha ?? 1) * alone } : layer,
        );
    }
    for (const group of groups) layers.push({ opacity: Number(getComputedStyle(group).opacity) });
    layers.push({ colors: [canvas] });
    return layers;
  };

  const scrolled = new Map<Element, [left: number, top: number]>();
  /** The part of the window that the ancestors of `el` leave open. */
  const openPart = (el: Element) => {
    let [left, top, right, bottom] = [0, 0, innerWidth, innerHeight];
    for (const at of ancestors(el)) {
      if (at === doc.documentElement || at === doc.body) break;
      const style = getComputedStyle(at);
      if (at instanceof SVGElement || /^(?:inline|contents)$/.test(style.display)) continue;
      const box = plain(at).getBoundingClientRect();
      if (style.overflowX !== "visible")
        [left, right] = [Math.max(left, box.left), Math.min(right, box.right)];
      if (style.overflowY !== "visible")
        [top, bottom] = [Math.max(top, box.top), Math.min(bottom, box.bottom)];
    }
    return { left, top, right, bottom };
  };
  /**
   * The layers in a box, scrolled into view when it has to be: at its middle, or for `part` 0 and 1
   * just inside its left and right end. `undefined` when it is cut off or stays off the screen.
   */
  const behindBox = (
    el: Element,
    own: boolean,
    box: () => DOMRect | undefined,
    { part = 0.5, pseudo = "" } = {},
  ) => {
    const find = (): [number, number] | undefined => {
      const r = box();
      if (!r) return undefined;
      const open = openPart(el);
      const [left, right] = [Math.max(r.left, open.left), Math.min(r.right, open.right)];
      const [top, bottom] = [Math.max(r.top, open.top), Math.min(r.bottom, open.bottom)];
      if (right - left < 0.5 || bottom - top < 0.5) return undefined;
      const edge = Math.min(2, (right - left) / 2);
      return [left + edge + (right - left - 2 * edge) * part, (top + bottom) / 2];
    };
    const isInside = () => {
      const r = box();
      const y = r ? r.top + r.height / 2 : 0;
      const x = r ? r.left + r.width / 2 : 0;
      return !r || (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && !!find());
    };
    if (!isInside()) {
      for (const parent of ancestors(el))
        if (!scrolled.has(parent))
          scrolled.set(parent, [plain(parent).scrollLeft, plain(parent).scrollTop]);
      plain(el).scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const r = box();
      if (r && !isInside())
        scrollBy({ top: r.top + r.height / 2 - innerHeight / 2, behavior: "instant" });
    }
    const at = find();
    return at && layersBehind(el, at[0], at[1], own, pseudo);
  };
  const unique = (points: (DrawnLayer[] | undefined)[]) => {
    const seen = new Map<string, DrawnLayer[]>();
    for (const point of points) if (point) seen.set(JSON.stringify(point), point);
    return [...seen.values()];
  };

  // --- The walk ---------------------------------------------------------------------------------
  const isHiddenText = (el: Element) =>
    ancestors(el).some((at) => {
      const style = getComputedStyle(at);
      if (style.position !== "absolute" || style.overflowX === "visible") return false;
      const box = plain(at).getBoundingClientRect();
      return box.width <= 1 || box.height <= 1;
    });
  /** Whether a control has words on the screen. Words for a screen reader only do not count. */
  const showsText = (control: Element) => {
    const walker = doc.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement!;
      if (!walker.currentNode.textContent?.trim() || plain(parent).closest("title, desc")) continue;
      if (plain(parent).getClientRects().length && !isHiddenText(parent)) return true;
    }
    return false;
  };
  /** Text in this colour: how large it is, unless its control is off (WCAG exempts that). */
  const kindOf = (el: Element, style: CSSStyleDeclaration): DrawnColor["kind"] => {
    if (plain(el).closest(":disabled, [aria-disabled=true]")) return undefined;
    const size = parseFloat(style.fontSize);
    return size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? "large" : "text";
  };

  /** Gradients, patterns, filters and shapes that are used from elsewhere in the page. */
  const visitUsed = (selector: string, value: string) => {
    for (const [, file, id] of value.matchAll(/url\(["']?([^"'#)]*)#([^"')]+)/g)) {
      const target = file ? null : doc.getElementById(id!);
      if (target) visit(target, true);
      else skip(selector, "a paint or a filter from elsewhere");
    }
  };
  const addColor = (selector: string, property: string, value: string) => {
    if (value && value !== "none" && !isClear(value) && !value.startsWith("url("))
      draw({ selector, property, value });
  };
  /** Each colour of a gradient, a shadow or a filter. */
  const addColors = (
    selector: string,
    property: string,
    value: string,
    style: CSSStyleDeclaration,
  ) => {
    if (!value || /^(?:none|auto|normal)$/.test(value)) return;
    if (value.includes("color-mix("))
      skip(selector, `a colour in ${property} the browser left unresolved`);
    if (/image/.test(property) && /(?:^|,\s*)(?:url|image-set)\(/.test(value))
      skip(selector, "the pixels of a background image");
    for (const color of colorsIn(value, style.color)) addColor(selector, property, color);
  };
  const addFilter = (selector: string, style: CSSStyleDeclaration) => {
    addColors(selector, "filter", style.filter, style);
    if (!style.filter.includes("url(")) return;
    visitUsed(selector, style.filter);
    skip(selector, "an SVG filter");
  };
  const addBox = (selector: string, style: CSSStyleDeclaration) => {
    addColor(selector, "background-color", style.backgroundColor);
    addColors(selector, "background-image", style.backgroundImage, style);
    for (const side of ["top", "right", "bottom", "left"]) {
      const at = (part: string) => style.getPropertyValue(`border-${side}-${part}`);
      if (at("style") !== "none" && parseFloat(at("width")) > 0)
        addColor(selector, `border-${side}-color`, at("color"));
    }
    addColors(selector, "border-image", style.borderImageSource, style);
    if (!/none|auto/.test(style.outlineStyle) && parseFloat(style.outlineWidth) > 0)
      addColor(selector, "outline-color", style.outlineColor);
    if (style.columnRuleStyle !== "none" && style.columnCount !== "auto")
      addColor(selector, "column-rule-color", style.columnRuleColor);
    addColors(selector, "box-shadow", style.boxShadow, style);
    addFilter(selector, style);
  };
  /** `behind`: what is under the text, at each point that is looked at. */
  const addText = (
    el: Element,
    selector: string,
    style: CSSStyleDeclaration,
    behind: () => (DrawnLayer[] | undefined)[],
    opacity = 1,
  ) => {
    const isSvg = el instanceof SVGElement;
    const fill = isSvg ? style.fill : style.webkitTextFillColor || style.color;
    if (style.textDecorationLine !== "none")
      addColor(selector, "text-decoration-color", style.textDecorationColor);
    addColors(selector, "text-shadow", style.textShadow, style);
    const strokeWidth = parseFloat(isSvg ? style.strokeWidth : style.webkitTextStrokeWidth);
    const stroke = isSvg ? style.stroke : style.webkitTextStrokeColor;
    const hasStroke = strokeWidth > 0 && stroke !== "none" && !isClear(stroke);
    // Letters that are an outline only are read by it.
    const isOutline = hasStroke && (fill === "none" || isClear(fill));
    const strokeName = isSvg ? "stroke" : "-webkit-text-stroke-color";
    if (hasStroke && !isOutline) addColor(selector, strokeName, stroke);
    const value = isOutline ? stroke : fill;
    if (isSvg) visitUsed(selector, `${fill} ${stroke}`);
    if (style.backgroundClip.includes("text") || value.startsWith("url(")) {
      skip(selector, "text filled with a gradient or a picture");
      return;
    }
    if (value === "none" || isClear(value)) return;
    const property = isOutline ? strokeName : isSvg ? "fill" : "color";
    const record: DrawnColor = { selector, property, value };
    const alpha = isSvg ? Number(isOutline ? style.strokeOpacity : style.fillOpacity) : 1;
    if (alpha * opacity < 1) record.alpha = alpha * opacity;
    const kind = kindOf(el, style);
    if (kind) {
      const points = unique(behind());
      if (!points.length) skip(selector, "text that is cut off, or off the screen");
      else {
        // A halo is right behind the letters.
        if (isSvg && hasStroke && strokeWidth >= 2 && style.paintOrder.startsWith("stroke"))
          for (const layers of points)
            layers.unshift({ colors: [stroke], alpha: Number(style.strokeOpacity) });
        record.kind = kind;
        record.behind = points;
      }
    }
    draw(record);
  };
  /** Text in a `::before`, a `::first-letter` and the like, with the ground and opacity of its own. */
  const addPart = (
    el: Element,
    pseudo: string,
    style: CSSStyleDeclaration,
    box: () => DOMRect | undefined,
  ) => {
    const opacity = Number(style.opacity);
    addText(el, `${nameOf(el)}${pseudo}`, style, () => {
      let under: DrawnLayer[] | undefined;
      if (!isPlaced(style)) under = behindBox(el, true, box, { pseudo });
      else {
        const isOver = () => {
          const at = boxOfPseudo(el, style);
          const host = plain(el).getBoundingClientRect();
          return !!at && isIn(host, at.left + at.width / 2, at.top + at.height / 2);
        };
        under = isOver()
          ? behindBox(el, true, () => boxOfPseudo(el, style), { pseudo })
          : [{ unreadable: `a ${pseudo} whose place is not known` }];
      }
      return [
        under && [
          ...veilsOf(style),
          ...groundOf(style),
          ...(opacity < 1 ? [{ opacity }] : []),
          ...under,
        ],
      ];
    });
  };
  /** An icon that says something on its own: the whole content of a control, or a named one. */
  const isMark = (svg: Element) => {
    const control = svg.closest(CONTROL);
    if (control?.closest(":disabled, [aria-disabled=true]")) return false;
    const box = svg.getBoundingClientRect();
    if (box.width > 64 || box.height > 64) return false; // a drawing or a chart
    if (control && !showsText(control)) return true;
    const isNamed =
      svg.hasAttribute("aria-label") ||
      svg.hasAttribute("aria-labelledby") ||
      svg.querySelector("title");
    return svg.getAttribute("role") === "img" && !!isNamed && !svg.closest("[aria-hidden=true]");
  };

  /** What the browser draws itself: a check mark, a slider. Only `accent-color` is known. */
  const addNative = (selector: string, style: CSSStyleDeclaration) => {
    addColors(selector, "accent-color", style.accentColor, style);
    if (style.appearance !== "none") skip(selector, "a control the browser draws");
  };
  const addField = (
    el: HTMLInputElement | HTMLTextAreaElement,
    selector: string,
    style: CSSStyleDeclaration,
    behind: () => (DrawnLayer[] | undefined)[],
  ) => {
    if (/^(?:checkbox|radio|range|color)$/.test(el.type)) addNative(selector, style);
    else if (el.type === "image") skip(selector, "the pixels of an image");
    else if (el.type === "file") {
      skip(selector, "the button of a file input");
      addText(el, selector, style, behind);
    } else if (el.value || /^(?:submit|reset|date|month|week|time|datetime-local)$/.test(el.type))
      addText(el, selector, style, behind);
    else if (el.placeholder) {
      const hint = getComputedStyle(el, "::placeholder");
      addText(el, `${selector}::placeholder`, hint, behind, Number(hint.opacity));
    }
  };

  const walked = new Set<Element>();
  /** `isUsed`: a paint or a shape another element uses, drawn there even if it is hidden here. */
  const visit = (real: Element, isUsed = false) => {
    if (walked.has(real)) return;
    const outer = theme;
    theme = themeOf(real);
    look(real, isUsed);
    theme = outer;
  };
  const look = (el: Element, isUsed: boolean) => {
    const style = getComputedStyle(el);
    const at = plain(el);
    const tag = at.localName;
    if (style.display === "none" && !isUsed) return;
    walked.add(el);
    if (/^(?:script|style|noscript|template|head|title|desc|metadata|clippath|mask)$/i.test(tag))
      return;
    const selector = nameOf(el);
    const isVisible = style.visibility === "visible";
    const box = at.getBoundingClientRect();
    if (Number(style.opacity) === 0) {
      // A hidden native input under a drawn one is never seen. Anything else may fade in.
      if (isVisible && !(el instanceof HTMLInputElement) && box.width > 1 && box.height > 1)
        skip(selector, "hidden with opacity 0");
      return;
    }
    if (isVisible && at.shadowRoot) skip(selector, "a shadow root");

    if (isVisible && UNREADABLE[tag] && box.width > 1 && box.height > 1)
      skip(selector, UNREADABLE[tag]);
    if (isVisible && el instanceof SVGElement && tag !== "svg") {
      addFilter(selector, style);
      const used = el.getAttribute("href") ?? el.getAttribute("xlink:href");
      if (used?.startsWith("#") && tag !== "a") visitUsed(selector, `url(${used})`);
      if (tag === "stop" && Number(style.stopOpacity) > 0)
        addColor(selector, "stop-color", style.stopColor);
      if (/^fe(?:Flood|DropShadow)$/.test(tag)) addColor(selector, "flood-color", style.floodColor);
      if (/Lighting$/.test(tag)) addColor(selector, "lighting-color", style.lightingColor);
      if (el.matches(SHAPE)) {
        visitUsed(selector, `${style.markerStart} ${style.markerMid} ${style.markerEnd}`);
        const svg = el.ownerSVGElement;
        const isDrawn = !el.closest("defs, symbol, pattern, marker");
        const mark = svg && isDrawn && isMark(svg) ? svg : null;
        for (const paint of ["fill", "stroke"] as const) {
          const value = style[paint];
          let alpha = Number(paint === "fill" ? style.fillOpacity : style.strokeOpacity);
          if (value === "none" || isClear(value) || alpha === 0) continue;
          if (paint === "stroke" && parseFloat(style.strokeWidth) === 0) continue;
          if (isDrawn && box.width === 0 && box.height === 0) continue;
          visitUsed(selector, value);
          const isPicture = value.startsWith("url(");
          if (isPicture && !mark) continue;
          // A gradient has no one colour to judge; its stops are judged as colours of the theme.
          const record: DrawnColor = { selector, property: paint, value };
          if (isPicture) record.value = "transparent";
          if (mark) {
            const inner = ancestors(el).filter((g) => g !== mark && mark.contains(g));
            for (const g of inner) alpha *= Number(getComputedStyle(g).opacity);
            const layers = behindBox(mark, false, () => mark.getBoundingClientRect());
            record.kind = "mark";
            record.icon = nameOf(mark);
            record.behind = [
              [
                ...(isPicture ? [{ unreadable: "an icon with a gradient or a pattern" }] : []),
                ...inner.flatMap((g) => veilsOf(getComputedStyle(g))),
                ...(layers ?? [{ unreadable: "a place that is cut off, or off the screen" }]),
              ],
            ];
          }
          if (alpha < 1) record.alpha = alpha;
          draw(record);
        }
      }
    } else if (isVisible && box.width > 0 && box.height > 0) {
      addBox(selector, style);
      if (/auto|scroll/.test(`${style.overflowX} ${style.overflowY}`) || el === doc.documentElement)
        addColors(selector, "scrollbar-color", style.getPropertyValue("scrollbar-color"), style);
      if (at.matches(":modal, :popover-open"))
        addBox(`${selector}::backdrop`, getComputedStyle(el, "::backdrop"));
      if (
        at.matches(CONTROL) &&
        !isHiddenText(el) &&
        !showsText(el) &&
        !at.querySelector("svg, img, video, canvas, object, iframe")
      )
        skip(selector, "a control that shows no words and no picture");
    }

    if (isVisible && !isHiddenText(el)) {
      const boxes: (() => DOMRect | undefined)[] = [];
      for (const node of at.childNodes) {
        if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
        const range = doc.createRange();
        range.selectNodeContents(node);
        const rects = () =>
          [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        const count = rects().length;
        for (const i of new Set([0, count >> 1, count - 1]))
          if (count) boxes.push(() => rects()[i]);
      }
      const whole = () => at.getBoundingClientRect();
      const inMiddle = () => [behindBox(el, true, whole)];
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
        addField(el, selector, style, inMiddle);
      else if (el instanceof HTMLSelectElement && !el.multiple && el.size < 2) {
        if (el.selectedOptions[0]?.text.trim()) addText(el, selector, style, inMiddle);
        const isOwn = (o: CSSStyleDeclaration) =>
          o.color !== style.color || !isClear(o.backgroundColor);
        if ([...el.options].some((option) => isOwn(getComputedStyle(option))))
          skip(selector, "the open list of a select");
      } else if (boxes.length) {
        // Both ends of a line as well. Text in an SVG may be turned, so there only its middle.
        const parts = el instanceof SVGElement ? [0.5] : [0, 0.5, 1];
        addText(el, selector, style, () =>
          boxes.flatMap((b) => parts.map((part) => behindBox(el, true, b, { part }))),
        );
      }
      if (/^(?:progress|meter)$/.test(tag)) addNative(selector, style);
      if (style.display === "list-item") {
        const marker = getComputedStyle(el, "::marker");
        if (style.listStyleImage !== "none")
          addColors(selector, "list-style-image", style.listStyleImage, style);
        else if (/^(?:disc|circle|square|disclosure-.*)$/.test(style.listStyleType))
          addColor(`${selector}::marker`, "color", marker.color);
        else if (style.listStyleType !== "none") addPart(el, "::marker", marker, boxes[0] ?? whole);
      }
      if (!(el instanceof SVGElement)) {
        for (const pseudo of PSEUDO) {
          const part = getComputedStyle(el, pseudo);
          if (/^(?:none|normal)$/.test(part.content) || part.display === "none") continue;
          if (part.visibility !== "visible") continue;
          const hasText = /"[^"]*[^\s"][^"]*"|counter/.test(noUrls(part.content));
          if (Number(part.opacity) === 0) {
            if (hasText) skip(`${selector}${pseudo}`, "hidden with opacity 0");
            continue;
          }
          addBox(`${selector}${pseudo}`, part);
          if (/url\(|image-set\(/.test(part.content))
            skip(`${selector}${pseudo}`, "the pixels of an image");
          if (hasText) addPart(el, pseudo, part, whole);
        }
        if (boxes.length && /block|list-item|table-c|flow-root/.test(style.display))
          for (const pseudo of ["::first-line", "::first-letter"]) {
            const part = getComputedStyle(el, pseudo);
            const isOwnGround =
              !isClear(part.backgroundColor) && part.backgroundColor !== style.backgroundColor;
            if (!part.color || (part.color === style.color && !isOwnGround)) continue;
            if (isOwnGround)
              addColor(`${selector}${pseudo}`, "background-color", part.backgroundColor);
            addPart(el, pseudo, part, boxes[0]!);
          }
      }
    }

    // What a reader opens is part of the page: look inside, then close it again.
    const details = el instanceof HTMLDetailsElement && !el.open ? el : null;
    const group = details?.getAttribute("name");
    if (details) {
      details.removeAttribute("name"); // or the browser closes the open one of the group
      details.open = true;
    }
    try {
      for (const child of at.children) visit(child);
    } finally {
      if (details) {
        details.open = false;
        if (group != null) details.setAttribute("name", group);
      }
    }
  };

  // `elementsFromPoint` must see every element, and no `::before` in place of its owner.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*{pointer-events:auto!important}*::before,*::after{pointer-events:none!important}",
  );
  const sheets = [...doc.adoptedStyleSheets];
  doc.adoptedStyleSheets = [...sheets, sheet];
  try {
    visit(root);
  } finally {
    doc.adoptedStyleSheets = sheets;
    for (const [el, [left, top]] of scrolled)
      plain(el).scrollTo({ left, top, behavior: "instant" });
  }
  return {
    page: location.href,
    theme: pageScope && plain(pageScope).getAttribute("data-theme"),
    width: innerWidth,
    colors,
    themes,
    drawn,
    notChecked,
  };
}

// ---------------------------------------------------------------------------
// The judge
// ---------------------------------------------------------------------------
type Rgb = [number, number, number];
interface Paint {
  rgb: Rgb;
  alpha: number;
}

/** A computed colour as sRGB in 0..1, or `null` for a form no theme of this library computes to. */
function parsePaint(value: string): Paint | null {
  const text = value.trim().toLowerCase();
  if (text === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  const hex = /^#([\da-f]{3,8})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    if (full.length !== 6 && full.length !== 8) return null;
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
    return { rgb: [at(0), at(2), at(4)], alpha: full.length === 8 ? at(6) : 1 };
  }
  const call = /^(rgba?|oklch|oklab|lab|lch|color)\((.*)\)$/.exec(text);
  if (!call) return null;
  const parts = call[2]!.split(/[\s,/]+/).filter(Boolean);
  const isSrgb = call[1] !== "color" || parts.shift() === "srgb";
  if (!isSrgb || (parts.length !== 3 && parts.length !== 4)) return null;
  /** A number, `none` or a percentage of `full`. */
  const num = (i: number, full: number) => {
    const raw = parts[i]!;
    if (raw === "none") return 0;
    return raw.endsWith("%")
      ? (Number(raw.slice(0, -1)) / 100) * full
      : Number(raw.replace("deg", ""));
  };
  const alpha = parts.length === 4 ? Math.min(1, Math.max(0, num(3, 1))) : 1;
  const polar = (a: number, b: number) => [Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
  let rgb: Rgb;
  if (call[1]!.startsWith("rgb")) rgb = [num(0, 255) / 255, num(1, 255) / 255, num(2, 255) / 255];
  else if (call[1] === "color") rgb = [num(0, 1), num(1, 1), num(2, 1)];
  else if (call[1]!.startsWith("ok")) {
    const [c, h] =
      call[1] === "oklch" ? [num(1, 0.4), num(2, 360)] : polar(num(1, 0.4), num(2, 0.4));
    rgb = oklchToSrgb({ l: num(0, 1), c: c!, h: h!, alpha: 1 });
  } else {
    const isLab = call[1] === "lab";
    const turn = (num(2, 360) * Math.PI) / 180;
    const a = isLab ? num(1, 125) : num(1, 150) * Math.cos(turn);
    const b = isLab ? num(2, 125) : num(1, 150) * Math.sin(turn);
    const asHex = labToHex(`lab(${num(0, 100).toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`);
    if (!asHex) return null;
    rgb = parsePaint(asHex)!.rgb;
  }
  if (![...rgb, alpha].every(Number.isFinite)) return null;
  return { rgb: rgb.map((v) => Math.min(1, Math.max(0, v))) as Rgb, alpha };
}

export interface CheckDrawnColorsOptions {
  /**
   * The theme to hold the page against, as computed colours. Default: what the page resolved
   * itself. Pass the `colors` of a page you trust when the page under test brings a stylesheet
   * you did not write, since that could redefine a token.
   */
  colors?: Record<string, string>;
  /**
   * The same for parts with a `data-theme` of their own, by its name. With `colors` and without an
   * entry here, such a part is held against `colors`.
   */
  themes?: Record<string, Record<string, string>>;
  /** The lowest contrast. Default: WCAG 2.2, 4.5 for text and 3 for large text and icons. */
  contrast?: Partial<Record<NonNullable<DrawnColor["kind"]>, number>>;
}

export interface DrawnColorReport {
  /** Something was drawn, all of it in theme colours, and each pair that was judged is readable. */
  ok: boolean;
  /** The page, its theme and the width of the window, as collected. */
  page: string;
  theme: string | null;
  width: number;
  offTheme: { selector: string; property: string; value: string }[];
  lowContrast: {
    selector: string;
    kind: NonNullable<DrawnColor["kind"]>;
    /** Both as drawn: every transparent layer is blended in. */
    foreground: string;
    background: string;
    ratio: number;
    required: number;
  }[];
  /** Nobody looked at these. They do not fail the page; show them to a person. */
  notChecked: NotChecked[];
}

/** One step of 8 bits, which is what the browser may round a channel to. */
const STEP = 1.01 / 255;
const toHex = (rgb: Rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** Colour and coverage of what is drawn so far, seen from above, with the colour premultiplied. */
type Seen = [r: number, g: number, b: number, alpha: number];
const under = (seen: Seen, { rgb, alpha }: Paint): Seen => {
  const rest = (1 - seen[3]) * alpha;
  return [
    seen[0] + rest * rgb[0],
    seen[1] + rest * rgb[1],
    seen[2] + rest * rgb[2],
    seen[3] + rest,
  ];
};
const MAX_CASES = 1024;

/** The stops of a gradient and the middle between each two, where a text may lie as well. */
function gradientPaints(paints: Paint[]): Paint[] {
  const all = paints.flatMap((paint, i) => {
    const next = paints[i + 1];
    if (!next) return [paint];
    const alpha = (paint.alpha + next.alpha) / 2;
    const rgb = paint.rgb.map((v, c) =>
      alpha ? (v * paint.alpha + next.rgb[c]! * next.alpha) / (2 * alpha) : 0,
    ) as Rgb;
    return [paint, { rgb, alpha }];
  });
  return [...new Map(all.map((p) => [`${toHex(p.rgb)} ${p.alpha.toFixed(3)}`, p])).values()];
}

/** The least readable pair a foreground can form with what is behind it, or why it is unknown. */
function worstPair(
  foreground: Paint,
  layers: DrawnLayer[],
): { ratio: number; foreground: Rgb; background: Rgb } | string {
  const start: Seen = [0, 0, 0, 0];
  let cases = [{ front: under(start, foreground), back: start }];
  for (const layer of layers) {
    const isCovered = cases.every(({ back }) => back[3] > 0.999);
    if ("unreadable" in layer) {
      if (isCovered) continue;
      return layer.unreadable;
    }
    if ("opacity" in layer) {
      const fade = (seen: Seen) => seen.map((v) => v * layer.opacity) as Seen;
      cases = cases.map(({ front, back }) => ({ front: fade(front), back: fade(back) }));
      continue;
    }
    if (isCovered) continue;
    const parsed = layer.colors.map(parsePaint);
    if (parsed.includes(null)) return "a colour in a form that cannot be measured";
    const paints = gradientPaints(
      (parsed as Paint[]).map(({ rgb, alpha }) => ({ rgb, alpha: alpha * (layer.alpha ?? 1) })),
    );
    if (layer.optional) paints.push({ rgb: [0, 0, 0], alpha: 0 });
    cases = cases.flatMap(({ front, back }) =>
      paints.map((paint) => ({ front: under(front, paint), back: under(back, paint) })),
    );
    if (cases.length > MAX_CASES) return "more layers of gradients than can be measured";
  }
  const pairs = cases.map(({ front, back }) => {
    const f = front.slice(0, 3) as Rgb;
    const b = back.slice(0, 3) as Rgb;
    return { ratio: contrastRatioSrgb(f, b), foreground: f, background: b };
  });
  return pairs.reduce((worst, pair) => (pair.ratio < worst.ratio ? pair : worst));
}

/**
 * Judge what `collectDrawnColors` read: fail on a colour that is not from the theme, and on text
 * or an icon that is too faint for what is behind it. Pure, no browser needed.
 *
 * Contrast is judged for text, and for icons that carry meaning on their own (3:1): one that is
 * all a link or a button shows, or one with a name. Not judged: borders, which only separate;
 * an icon beside its own text; the shapes of a chart, whose palette is accepted as it is, with the
 * labels as the readable part; and a control that is switched off.
 */
export function checkDrawnColors(
  page: DrawnPage,
  options: CheckDrawnColorsOptions = {},
): DrawnColorReport {
  const limits = { text: 4.5, large: 3, mark: 3, ...options.contrast };
  const judgeOf = (colors: Record<string, string>) => {
    const values = Object.values(colors);
    const theme = values.flatMap((value) => parsePaint(value) ?? []);
    const known = new Map<string, boolean>();
    return (value: string) => {
      const before = known.get(value);
      if (before !== undefined) return before;
      const paint = parsePaint(value);
      const result = paint
        ? paint.alpha === 0 ||
          theme.some(
            (token) =>
              paint.alpha <= token.alpha + STEP &&
              paint.rgb.every((v, i) => Math.abs(v - token.rgb[i]!) <= STEP),
          )
        : values.includes(value);
      known.set(value, result);
      return result;
    };
  };
  const isPageTheme = judgeOf(options.colors ?? page.colors);
  const isPartTheme = (page.themes ?? []).map(({ name, colors }) =>
    judgeOf(options.themes?.[name] ?? (options.colors ? {} : colors)),
  );
  // A part with a theme of its own may still show what it takes over from the page around it.
  const isTheme = (value: string, part?: number) =>
    isPageTheme(value) || (part !== undefined && !!isPartTheme[part]?.(value));

  const offTheme: DrawnColorReport["offTheme"] = [];
  const lowContrast: DrawnColorReport["lowContrast"] = [];
  const notChecked = [...page.notChecked];
  const icons = new Map<string, DrawnColorReport["lowContrast"][number]>();
  const unclear = new Set<string>();
  for (const { selector, property, value, kind, behind, icon, theme, alpha = 1 } of page.drawn) {
    if (!isTheme(value, theme)) offTheme.push({ selector, property, value });
    if (!kind || !behind) continue;
    const paint = parsePaint(value);
    const pairs = paint
      ? behind.map((layers) => worstPair({ ...paint, alpha: paint.alpha * alpha }, layers))
      : ["a colour in a form that cannot be measured"];
    const unknown = pairs.find((pair) => typeof pair === "string");
    if (unknown) {
      notChecked.push({ selector: icon ?? selector, reason: `contrast with ${unknown}` });
      if (icon) unclear.add(icon);
    }
    const measured = pairs.filter((pair) => typeof pair !== "string");
    if (!measured.length) continue;
    const worst = measured.reduce((a, b) => (b.ratio < a.ratio ? b : a));
    const finding = {
      selector: icon ?? selector,
      kind,
      foreground: toHex(worst.foreground),
      background: toHex(worst.background),
      ratio: Math.floor(worst.ratio * 100) / 100,
      required: limits[kind],
    };
    if (icon) {
      const best = icons.get(icon);
      if (!best || best.ratio < finding.ratio) icons.set(icon, finding);
    } else if (worst.ratio < limits[kind]) lowContrast.push(finding);
  }
  // One clear paint is enough for an icon, so it is not too faint while one of them is unknown.
  for (const [icon, finding] of icons)
    if (finding.ratio < finding.required && !unclear.has(icon)) lowContrast.push(finding);

  if (!page.drawn.length)
    notChecked.push({ selector: "html", reason: "nothing is drawn on this page" });
  return {
    ok: page.drawn.length > 0 && !offTheme.length && !lowContrast.length,
    page: page.page,
    theme: page.theme,
    width: page.width,
    offTheme,
    lowContrast,
    notChecked: [...new Map(notChecked.map((n) => [`${n.selector} ${n.reason}`, n])).values()],
  };
}
