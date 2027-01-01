/**
 * `@elabs-ai/components-tokens/drawn-colors` — the drawn proof (#648): which colours a finished
 * page really shows, and whether each comes from the theme and can be read.
 *
 * Two halves. `collectDrawnColors` runs INSIDE a page, in a browser the host owns. It only reads.
 * `checkDrawnColors` judges what came back and runs anywhere, without a browser. Neither loads
 * anything, and nothing here imports React, so a rendering worker can take this entry alone.
 *
 * ```ts
 * const page = await browser.newPage({ reducedMotion: "reduce" }); // Playwright, in YOUR code
 * await page.goto(url);
 * const drawn = await page.evaluate(collectDrawnColors, { colors: THEME_COLORS });
 * const { ok, offTheme, lowContrast, notChecked } = checkDrawnColors(drawn);
 * ```
 *
 * A colour belongs to the theme when it is
 *  - a token, in whatever form the browser computes (`oklch()`, `oklab()`, `lab()`, `rgb()`, …),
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
 * { colors: THEME_COLORS })`. It uses nothing from outside its own body, asks the network for
 * nothing, and puts back what it changes (the scroll position, closed `<details>`).
 *
 * Let the page settle first: fonts and images loaded, and reduced motion, or a colour is read
 * halfway through an animation. What is `display: none` is not drawn and not read, so run it
 * once for each theme and width you publish.
 *
 * In a script run by a tool that keeps function names (`tsx`, esbuild's `keepNames`), define its
 * helper in the page first: `page.addInitScript("globalThis.__name = (f) => f")`.
 */
export function collectDrawnColors(options: CollectDrawnColorsOptions): DrawnPage {
  const doc = document;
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
    for (let at: Element | null = el; at; at = at.parentElement) {
      const id = at.id && `#${CSS.escape(at.id)}`;
      if (id && doc.querySelectorAll(id).length === 1) {
        parts.unshift(id);
        break;
      }
      const tag = CSS.escape(at.localName);
      if (at === doc.documentElement || at === doc.body) {
        parts.unshift(tag);
        break;
      }
      const slot = at === el ? at.getAttribute("data-slot") : null;
      let nth = 1;
      for (let s = at.previousElementSibling; s; s = s.previousElementSibling)
        if (s.localName === at.localName) nth++;
      parts.unshift(`${tag}${slot ? `[data-slot="${CSS.escape(slot)}"]` : ""}:nth-of-type(${nth})`);
    }
    const name = parts.join(" > ");
    names.set(el, name);
    return name;
  };
  const ancestors = (el: Element) => {
    const list: Element[] = [];
    for (let at: Element | null = el; at; at = at.parentElement) list.push(at);
    return list;
  };

  // A colour that is on its way to another one is not the one the page shows.
  for (const animation of doc.getAnimations())
    if (typeof CSSTransition === "function" && animation instanceof CSSTransition)
      animation.finish();

  // --- The theme, resolved by the page itself ---------------------------------------------------
  const probeParent = doc.createElement("span");
  const probe = doc.createElement("span");
  probeParent.style.cssText = "position:absolute;width:0;height:0;color:rgb(1, 2, 3)";
  probe.style.cssText = "transition:none";
  probeParent.append(probe);
  root.append(probeParent);
  const resolve = (value: string) => {
    probe.style.color = "";
    probe.style.color = value;
    const color = getComputedStyle(probe).color;
    // Not a colour (a radius, a font): the property inherits.
    return color === "rgb(1, 2, 3)" ? null : color;
  };
  const colors: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.colors)) {
    const color = resolve(value);
    if (color) colors[name] = color;
  }
  const systemCanvas = resolve("Canvas") ?? "rgb(255, 255, 255)";
  probeParent.remove();

  /** Behind everything: the background of `<html>`, or else of `<body>`, or else the browser's. */
  const ground = [doc.documentElement, doc.body]
    .map((el) => el && getComputedStyle(el).backgroundColor)
    .find((value) => value && !isClear(value));
  const canvas = ground || systemCanvas;
  if (!ground && !options.within)
    drawn.push({ selector: "html", property: "background-color", value: systemCanvas });

  // --- What is behind a point -------------------------------------------------------------------
  const masked = (style: CSSStyleDeclaration) => !!style.maskImage && style.maskImage !== "none";
  /** What an element paints at a point, from the top down. */
  const paintsOf = (el: Element, x: number, y: number): DrawnLayer[] => {
    const style = getComputedStyle(el);
    const tag = el.localName;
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
    const add = (from: CSSStyleDeclaration, optional: boolean) => {
      const extra = optional ? { optional } : {};
      const image = from.backgroundClip.includes("text") ? "" : from.backgroundImage;
      for (const layer of layersIn(image)) {
        const found = colorsIn(layer, from.color);
        if (/^url\(|image-set\(|element\(/.test(layer))
          list.push({ unreadable: "the pixels of a background image" });
        else if (found.length) list.push({ colors: found, ...extra });
      }
      if (!isClear(from.backgroundColor)) list.push({ colors: [from.backgroundColor], ...extra });
    };
    for (const pseudo of PSEUDO) {
      const before = getComputedStyle(el, pseudo);
      // A layer laid over the whole element, as the library's textures are.
      if (before.content !== "none" && /absolute|fixed/.test(before.position))
        if (Number(before.opacity) > 0) add(before, true);
    }
    add(style, masked(style));
    return list;
  };

  const faded = (el: Element) => Number(getComputedStyle(el).opacity) < 1;
  /** Everything behind `el` at a point. `own`: with the paint of `el` itself, as for a text. */
  const layersBehind = (el: Element, x: number, y: number, own: boolean): DrawnLayer[] => {
    const layers: DrawnLayer[] = [];
    const chain = ancestors(el);
    for (const at of chain) {
      const style = getComputedStyle(at);
      if (style.mixBlendMode !== "normal") layers.push({ unreadable: "a blend mode" });
      if (masked(style)) layers.push({ unreadable: "a mask" });
      if (
        style.filter !== "none" &&
        !/^(?:drop-shadow\((?:[^()]|\([^()]*\))*\)\s*)+$/.test(style.filter)
      )
        layers.push({ unreadable: "a filter" });
    }
    const hit = doc.elementsFromPoint(x, y);
    const from = hit.findIndex((at) => (own ? at === el : at !== el && at.contains(el)));
    const first = from < 0 ? hit.findIndex((at) => at !== el && at.contains(el)) : from;
    let stack = own ? chain : chain.slice(1);
    if (first >= 0) {
      stack = hit.slice(first).filter((at) => own || !el.contains(at));
      if (own && from < 0) stack.unshift(el);
      for (const over of hit.slice(0, first)) {
        if (el.contains(over) || over.contains(el) || over instanceof SVGElement) continue;
        // A bar that stays on screen is over this text only while the page is scrolled here.
        if (ancestors(over).some((at) => /fixed|sticky/.test(getComputedStyle(at).position)))
          continue;
        if (paintsOf(over, x, y).length) layers.push({ unreadable: "something drawn over it" });
      }
    }
    let groups = chain.filter(faded);
    for (const at of stack) {
      for (const group of groups.filter((g) => !g.contains(at)))
        layers.push({ opacity: Number(getComputedStyle(group).opacity) });
      groups = groups.filter((g) => g.contains(at));
      // The opacity of what this layer alone is in.
      const alone = ancestors(at)
        .filter((g) => faded(g) && !groups.includes(g) && !g.contains(el))
        .reduce((alpha, g) => alpha * Number(getComputedStyle(g).opacity), 1);
      for (const layer of paintsOf(at, x, y))
        layers.push(
          "colors" in layer && alone < 1 ? { ...layer, alpha: (layer.alpha ?? 1) * alone } : layer,
        );
    }
    for (const group of groups) layers.push({ opacity: Number(getComputedStyle(group).opacity) });
    layers.push({ colors: [canvas] });
    return layers;
  };

  const scrolled = new Map<Element, [left: number, top: number]>();
  /** The layers at the middle of a box, which is scrolled into view when it has to be. */
  const behindBox = (el: Element, own: boolean, box: () => DOMRect | undefined) => {
    const middle = () => {
      const r = box();
      return r && ([r.left + r.width / 2, r.top + r.height / 2] as const);
    };
    const isOut = (at: readonly [number, number]) =>
      at[0] < 0 || at[1] < 0 || at[0] >= innerWidth || at[1] >= innerHeight;
    let at = middle();
    if (at && isOut(at)) {
      for (const parent of ancestors(el))
        if (!scrolled.has(parent)) scrolled.set(parent, [parent.scrollLeft, parent.scrollTop]);
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      at = middle();
      if (at && isOut(at)) {
        scrollBy({ top: at[1] - innerHeight / 2, behavior: "instant" });
        at = middle();
      }
    }
    return at && layersBehind(el, at[0], at[1], own);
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
      const box = at.getBoundingClientRect();
      return box.width <= 1 || box.height <= 1;
    });
  /** Whether a control has words on the screen. Words for a screen reader only do not count. */
  const showsText = (control: Element) => {
    const walker = doc.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement!;
      if (!walker.currentNode.textContent?.trim() || parent.closest("title, desc")) continue;
      if (parent.getClientRects().length && !isHiddenText(parent)) return true;
    }
    return false;
  };
  /** Text in this colour: how large it is, unless its control is off (WCAG exempts that). */
  const kindOf = (el: Element, style: CSSStyleDeclaration): DrawnColor["kind"] => {
    if (el.closest(":disabled, [aria-disabled=true]")) return undefined;
    const size = parseFloat(style.fontSize);
    return size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? "large" : "text";
  };

  const addBox = (selector: string, style: CSSStyleDeclaration) => {
    const add = (property: string, value: string) => {
      if (value && !isClear(value)) drawn.push({ selector, property, value });
    };
    const addAll = (property: string, value: string) => {
      if (!value || value === "none") return;
      if (value.includes("color-mix("))
        notChecked.push({
          selector,
          reason: `a colour in ${property} the browser left unresolved`,
        });
      for (const color of colorsIn(value, style.color)) add(property, color);
    };
    add("background-color", style.backgroundColor);
    if (/(?:^|,\s*)(?:url|image-set)\(/.test(style.backgroundImage))
      notChecked.push({ selector, reason: "the pixels of a background image" });
    addAll("background-image", style.backgroundImage);
    for (const side of ["top", "right", "bottom", "left"]) {
      const at = (part: string) => style.getPropertyValue(`border-${side}-${part}`);
      if (at("style") !== "none" && parseFloat(at("width")) > 0)
        add(`border-${side}-color`, at("color"));
    }
    if (!/none|auto/.test(style.outlineStyle) && parseFloat(style.outlineWidth) > 0)
      add("outline-color", style.outlineColor);
    if (style.columnRuleStyle !== "none" && style.columnCount !== "auto")
      add("column-rule-color", style.columnRuleColor);
    addAll("box-shadow", style.boxShadow);
    addAll("filter", style.filter);
  };
  const addText = (
    el: Element,
    selector: string,
    style: CSSStyleDeclaration,
    boxes: (() => DOMRect | undefined)[],
  ) => {
    const isSvg = el instanceof SVGElement;
    const property = isSvg ? "fill" : "color";
    const value = isSvg ? style.fill : style.webkitTextFillColor || style.color;
    const add = (name: string, color: string) => {
      if (color !== "none" && !isClear(color) && !color.startsWith("url("))
        drawn.push({ selector, property: name, value: color });
    };
    if (style.textDecorationLine !== "none")
      add("text-decoration-color", style.textDecorationColor);
    if (style.textShadow !== "none")
      for (const color of colorsIn(style.textShadow, style.color)) add("text-shadow", color);
    const strokeWidth = parseFloat(isSvg ? style.strokeWidth : style.webkitTextStrokeWidth);
    const stroke = isSvg ? style.stroke : style.webkitTextStrokeColor;
    const hasStroke = strokeWidth > 0 && stroke !== "none";
    if (hasStroke) add(isSvg ? "stroke" : "-webkit-text-stroke-color", stroke);
    if (style.backgroundClip.includes("text") || value.startsWith("url(")) {
      notChecked.push({ selector, reason: "text filled with a gradient or a picture" });
      return;
    }
    if (value === "none" || isClear(value)) return;
    const record: DrawnColor = { selector, property, value };
    if (isSvg && Number(style.fillOpacity) < 1) record.alpha = Number(style.fillOpacity);
    const kind = kindOf(el, style);
    if (kind) {
      const behind = unique(boxes.map((box) => behindBox(el, true, box)));
      if (behind.length) {
        // A halo is right behind the letters.
        if (isSvg && hasStroke && strokeWidth >= 2 && style.paintOrder.startsWith("stroke"))
          for (const layers of behind)
            layers.unshift({ colors: [stroke], alpha: Number(style.strokeOpacity) });
        record.kind = kind;
        record.behind = behind;
      }
    }
    drawn.push(record);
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

  const visit = (el: Element) => {
    const style = getComputedStyle(el);
    const tag = el.localName;
    if (style.display === "none" || Number(style.opacity) === 0) return;
    if (/^(?:script|style|noscript|template|head|title|desc|metadata|clippath|mask)$/i.test(tag))
      return;
    const selector = nameOf(el);
    const isVisible = style.visibility === "visible";
    if (isVisible && el.shadowRoot) notChecked.push({ selector, reason: "a shadow root" });
    const box = el.getBoundingClientRect();

    if (isVisible && UNREADABLE[tag] && box.width > 1 && box.height > 1)
      notChecked.push({ selector, reason: UNREADABLE[tag] });
    if (isVisible && el instanceof SVGElement && tag !== "svg") {
      if (tag === "stop") {
        if (Number(style.stopOpacity) > 0 && !isClear(style.stopColor))
          drawn.push({ selector, property: "stop-color", value: style.stopColor });
      } else if (el.matches(SHAPE)) {
        const svg = el.ownerSVGElement;
        const isDrawn = !el.closest("defs, symbol, pattern, marker");
        const mark = svg && isDrawn && isMark(svg) ? svg : null;
        for (const paint of ["fill", "stroke"] as const) {
          const value = style[paint];
          const alpha = Number(paint === "fill" ? style.fillOpacity : style.strokeOpacity);
          if (value === "none" || isClear(value) || alpha === 0 || value.startsWith("url("))
            continue;
          if (paint === "stroke" && parseFloat(style.strokeWidth) === 0) continue;
          if (isDrawn && box.width === 0 && box.height === 0) continue;
          const record: DrawnColor = { selector, property: paint, value };
          if (alpha < 1) record.alpha = alpha;
          const layers = mark && behindBox(mark, false, () => mark.getBoundingClientRect());
          if (mark && layers) {
            record.kind = "mark";
            record.icon = nameOf(mark);
            record.behind = [layers];
          }
          drawn.push(record);
        }
      }
    } else if (isVisible && box.width > 0 && box.height > 0) {
      addBox(selector, style);
    }

    if (isVisible && !isHiddenText(el)) {
      const boxes: (() => DOMRect | undefined)[] = [];
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
        const range = doc.createRange();
        range.selectNodeContents(node);
        const rects = () =>
          [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        const count = rects().length;
        for (const i of new Set([0, count >> 1, count - 1]))
          if (count) boxes.push(() => rects()[i]);
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const showsHint = !el.value && el.placeholder;
        if (el.value || showsHint)
          addText(
            el,
            showsHint ? `${selector}::placeholder` : selector,
            showsHint ? getComputedStyle(el, "::placeholder") : style,
            [() => el.getBoundingClientRect()],
          );
      } else if (boxes.length) addText(el, selector, style, boxes);
      if (style.display === "list-item" && style.listStyleType !== "none")
        drawn.push({
          selector: `${selector}::marker`,
          property: "color",
          value: getComputedStyle(el, "::marker").color,
        });
      if (!(el instanceof SVGElement))
        for (const pseudo of PSEUDO) {
          const part = getComputedStyle(el, pseudo);
          if (/^(?:none|normal)$/.test(part.content) || part.display === "none") continue;
          if (Number(part.opacity) === 0 || part.visibility !== "visible") continue;
          addBox(`${selector}${pseudo}`, part);
          if (/"[^"]*[^\s"][^"]*"|counter/.test(noUrls(part.content)))
            addText(el, `${selector}${pseudo}`, part, [() => el.getBoundingClientRect()]);
        }
    }

    // What a reader opens is part of the page: look inside, then close it again.
    const details = el instanceof HTMLDetailsElement && !el.open ? el : null;
    const group = details?.getAttribute("name");
    if (details) {
      details.removeAttribute("name"); // or the browser closes the open one of the group
      details.open = true;
    }
    for (const child of el.children) visit(child);
    if (details) {
      details.open = false;
      if (group != null) details.setAttribute("name", group);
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
    for (const [el, [left, top]] of scrolled) el.scrollTo({ left, top, behavior: "instant" });
  }
  return {
    page: location.href,
    theme: root.closest("[data-theme]")?.getAttribute("data-theme") ?? null,
    width: innerWidth,
    colors,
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
  const values = Object.values(options.colors ?? page.colors);
  const theme = values.flatMap((value) => parsePaint(value) ?? []);
  const known = new Map<string, boolean>();
  const isTheme = (value: string) => {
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

  const offTheme: DrawnColorReport["offTheme"] = [];
  const lowContrast: DrawnColorReport["lowContrast"] = [];
  const notChecked = [...page.notChecked];
  const icons = new Map<string, DrawnColorReport["lowContrast"][number]>();
  for (const { selector, property, value, kind, behind, icon, alpha = 1 } of page.drawn) {
    if (!isTheme(value)) offTheme.push({ selector, property, value });
    if (!kind || !behind) continue;
    const paint = parsePaint(value);
    const pairs = paint
      ? behind.map((layers) => worstPair({ ...paint, alpha: paint.alpha * alpha }, layers))
      : ["a colour in a form that cannot be measured"];
    const unknown = pairs.find((pair) => typeof pair === "string");
    if (unknown)
      notChecked.push({ selector: icon ?? selector, reason: `contrast with ${unknown}` });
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
  for (const finding of icons.values())
    if (finding.ratio < finding.required) lowContrast.push(finding);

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
