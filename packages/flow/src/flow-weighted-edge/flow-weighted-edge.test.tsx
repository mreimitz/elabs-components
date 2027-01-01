import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// @xyflow/react requires real layout/measurement — mock the engine and assert
// the brand component's own output. Real rendering + a11y are covered by
// Storybook interaction tests.
//
// `vi.mock`'s factory is hoisted above every import (and above ordinary
// top-level `const`s) — `vi.hoisted` is the escape hatch so the mock fns
// themselves survive the hoist without a TDZ ReferenceError.
const { getBezierPathMock, getSmoothStepPathMock, edgesBox, nodesBox } = vi.hoisted(() => {
  return {
    edgesBox: { current: [] as unknown[] },
    nodesBox: { current: [] as unknown[] },
    getBezierPathMock: vi.fn(
      ({
        sourceX,
        sourceY,
        targetX,
        targetY,
      }: {
        sourceX: number;
        sourceY: number;
        targetX: number;
        targetY: number;
      }) => [
        `M${sourceX},${sourceY} C${targetX},${targetY}`,
        (sourceX + targetX) / 2,
        (sourceY + targetY) / 2,
      ],
    ),
    getSmoothStepPathMock: vi.fn(
      ({
        sourceX,
        sourceY,
        targetX,
        targetY,
      }: {
        sourceX: number;
        sourceY: number;
        targetX: number;
        targetY: number;
      }) => [
        `M${sourceX},${sourceY} L${targetX},${targetY}`,
        (sourceX + targetX) / 2,
        (sourceY + targetY) / 2,
      ],
    ),
  };
});

vi.mock("@xyflow/react", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a vi.mock factory is hoisted above imports; a lazy require avoids the TDZ a top-level import would hit
  const React = require("react");
  return {
    BaseEdge: ({
      id,
      path,
      style,
      className,
      markerStart: _markerStart,
      interactionWidth: _interactionWidth,
      ...rest
    }: {
      id: string;
      path: string;
      style?: React.CSSProperties;
      className?: string;
      markerStart?: string;
      interactionWidth?: number;
      [key: string]: unknown;
    }) =>
      // `...rest` forwards data-* passthrough (e.g. `data-weight`/`data-value`,
      // #285) onto the mocked path, exactly as `FlowEdgePath`'s own `...props`
      // spread does onto the real `BaseEdge`.
      React.createElement("svg", { "data-testid": "base-edge" }, [
        React.createElement("path", { key: "p", d: path, id, style, className, ...rest }),
      ]),
    // Real EdgeLabelRenderer portals into a fixed container; a passthrough is
    // enough here since we only assert the brand component's own output.
    EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) => children,
    getBezierPath: getBezierPathMock,
    getSmoothStepPath: getSmoothStepPathMock,
    useEdges: () => edgesBox.current,
    // The component reads nodes through `useStore(selector)` rather than `useNodes()`, so
    // that a FORWARD edge subscribes to nothing that changes when a node moves. The mock
    // hands the selector the one slice it reads, which keeps the back-edge tests below
    // exercising the real selector rather than a stand-in for it.
    useStore: (selector: (state: { nodes: unknown[] }) => unknown) =>
      selector({ nodes: nodesBox.current }),
    Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
  };
});

import { oklchToHex } from "@elabs-ai/components-tokens";
import { LocaleProvider } from "@elabs-ai/components-ui";
import { FLOW_EDGE_DEFAULTS } from "../flow-edge-path";
import { FLOW_DEFAULT_MESSAGES } from "../lib/flow-messages";
import { FlowWeightedEdge, type BrandFlowWeightedEdge } from "./flow-weighted-edge";
import { DEFAULT_EDGE_WIDTH_RANGE } from "./weight-scale";
import type { EdgeProps } from "@xyflow/react";

afterEach(() => {
  cleanup();
  edgesBox.current = [];
  nodesBox.current = [];
  getBezierPathMock.mockClear();
  getSmoothStepPathMock.mockClear();
});

/** Minimal EdgeProps factory for FlowWeightedEdge. */
function makeEdgeProps(
  overrides: Partial<EdgeProps<BrandFlowWeightedEdge>> = {},
): EdgeProps<BrandFlowWeightedEdge> {
  return {
    id: "test-edge",
    type: "weighted",
    source: "node-a",
    target: "node-b",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 100,
    sourcePosition: "bottom" as EdgeProps["sourcePosition"],
    targetPosition: "top" as EdgeProps["targetPosition"],
    selected: false,
    animated: false,
    data: {},
    ...overrides,
  };
}

describe("FlowWeightedEdge", () => {
  it("renders a BaseEdge element", () => {
    render(<FlowWeightedEdge {...makeEdgeProps()} />);
    expect(screen.getByTestId("base-edge")).toBeInTheDocument();
  });

  it("renders at the fixed 1.5px floor when data.weight is absent (unchanged from FlowEdge)", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps()} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.style.strokeWidth).toBe("1.5");
    expect(path.style.stroke).toBe("var(--flow-edge)");
  });

  it("scales strokeWidth into [1.5, 8] against sibling edges from the same scaleGroup", () => {
    edgesBox.current = [
      { id: "test-edge", data: { weight: 1 } },
      { id: "sibling", data: { weight: 10 } },
    ];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { weight: 1 } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.style.strokeWidth).toBe("1.5");
  });

  it("renders an EdgeLabelPill when data.label is set", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { label: "128×" } })} />);
    expect(screen.getByRole("button", { name: "128×" })).toBeInTheDocument();
  });

  it("renders no EdgeLabelPill when neither label is set", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps()} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  // #285 — the raw data.weight/data.value (not the scaled stroke width/colour)
  // land on the path as data attributes: a stable selector for tests/consumers,
  // independent of the accessible-name seam in `edge-aria.ts`.
  it("stamps data-weight on the path from data.weight", () => {
    edgesBox.current = [{ id: "test-edge", data: { weight: 7 } }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { weight: 7 } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.getAttribute("data-weight")).toBe("7");
  });

  it("stamps data-value on the path from data.value", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { value: 5, valueDomain: [0, 10] } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.getAttribute("data-value")).toBe("5");
  });

  it("omits data-weight/data-value entirely when neither is set", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps()} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.hasAttribute("data-weight")).toBe(false);
    expect(path.hasAttribute("data-value")).toBe(false);
  });

  // #286 — an edge is a real tab stop, so it must show a focus indicator with
  // NO `selected` state and no consumer-supplied `onEdgesChange`. These lock
  // the structure; `KeyboardFocus` in the stories locks the rendered result
  // (resolved computed values in a real browser, both themes).
  it("draws the compound focus indicator with no `selected` state (#286)", () => {
    edgesBox.current = [{ id: "test-edge", data: { weight: 5 } }];
    const { container } = render(
      <FlowWeightedEdge {...makeEdgeProps({ selected: false, data: { weight: 5 } })} />,
    );
    const contour = container.querySelector<SVGPathElement>(
      '[data-slot="flow-edge-focus-contour"]',
    );
    const ring = container.querySelector<SVGPathElement>('[data-slot="flow-edge-focus-ring"]');
    expect(contour).not.toBeNull();
    expect(ring).not.toBeNull();

    const edgeWidth = parseFloat(
      screen.getByTestId("base-edge").querySelector("path")!.style.strokeWidth,
    );
    const contourWidth = parseFloat(contour!.getAttribute("stroke-width")!);
    const ringWidth = parseFloat(ring!.getAttribute("stroke-width")!);
    // Neutral contour outside the --ring band, both outside the edge itself.
    expect(contourWidth).toBeGreaterThan(ringWidth);
    expect(ringWidth).toBeGreaterThan(edgeWidth);

    // Same geometry as the edge — a halo, not a second shape.
    expect(contour!.getAttribute("d")).toBe(ring!.getAttribute("d"));

    // Hidden until the ancestor g.react-flow__edge matches :focus-visible. The
    // pattern is asserted rather than the literal class string so this file does
    // not itself become a Tailwind candidate.
    for (const layer of [contour!, ring!]) {
      const cls = layer.getAttribute("class") ?? "";
      expect(cls).toContain("opacity-0");
      expect(cls).toMatch(/react-flow.+edge:focus-visible.+opacity-100/);
      expect(cls).toContain("pointer-events-none");
    }
  });

  it("uses --ring and a wider stroke when selected", () => {
    edgesBox.current = [{ id: "test-edge", data: { weight: 5 } }];
    render(<FlowWeightedEdge {...makeEdgeProps({ selected: true, data: { weight: 5 } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.style.stroke).toBe(FLOW_EDGE_DEFAULTS.selectedStroke);
    // The only edge in its group sits at the range midpoint; selection adds the shared
    // increase on top of the SCALED width, so a heavy edge stays heavy when selected.
    const [min, max] = DEFAULT_EDGE_WIDTH_RANGE;
    expect(parseFloat(path.style.strokeWidth)).toBe(
      (min + max) / 2 + FLOW_EDGE_DEFAULTS.selectedWidthIncrease,
    );
  });

  it("lets selection win over a value-derived colour", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(
      <FlowWeightedEdge
        {...makeEdgeProps({ selected: true, data: { value: 5, valueDomain: [0, 10] } })}
      />,
    );
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.style.stroke).toBe(FLOW_EDGE_DEFAULTS.selectedStroke);
  });

  it("names a back edge from the flow.weightedEdge.backName message by default", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { variant: "back" } })} />);
    expect(
      screen.getByRole("img", { name: FLOW_DEFAULT_MESSAGES["flow.weightedEdge.backName"] }),
    ).toBeInTheDocument();
  });

  it("lets a LocaleProvider translate the back-edge name, and data.variantLabel override it", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    const { unmount } = render(
      <LocaleProvider messages={{ "flow.weightedEdge.backName": "Rückkante" }}>
        <FlowWeightedEdge {...makeEdgeProps({ data: { variant: "back" } })} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("img", { name: "Rückkante" })).toBeInTheDocument();
    unmount();

    render(
      <FlowWeightedEdge
        {...makeEdgeProps({ data: { variant: "back", variantLabel: "Rework loop" } })}
      />,
    );
    expect(screen.getByRole("img", { name: "Rework loop" })).toBeInTheDocument();
  });

  it("colours the stroke when value + valueDomain are set (not the plain --flow-edge token)", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { value: 5, valueDomain: [0, 10] } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    expect(path.style.stroke).not.toBe("var(--flow-edge)");
    expect(path.style.stroke).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("uses getSmoothStepPath when data.path is 'smoothstep'", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { path: "smoothstep" } })} />);
    expect(getSmoothStepPathMock).toHaveBeenCalled();
    expect(getBezierPathMock).not.toHaveBeenCalled();
  });

  it("uses getBezierPath by default", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps()} />);
    expect(getBezierPathMock).toHaveBeenCalled();
    expect(getSmoothStepPathMock).not.toHaveBeenCalled();
  });

  // The return leg of a back edge is placed past the cards it crosses, NOT at the
  // handles' midpoint: at the midpoint it runs behind the very nodes it connects, and
  // since edges paint under nodes the reader sees two dashed stubs and no loop.
  it("routes a back edge's return leg clear of every card in the band", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    nodesBox.current = [
      { id: "node-a", position: { x: 0, y: 0 }, measured: { width: 176, height: 83 } },
      { id: "node-b", position: { x: 220, y: 200 }, measured: { width: 176, height: 83 } },
      // A third card on the same rank, connected to neither end of this edge.
      { id: "node-c", position: { x: 440, y: 200 }, measured: { width: 176, height: 83 } },
    ];
    render(
      <FlowWeightedEdge
        {...makeEdgeProps({ sourceY: 283, targetY: 200, data: { variant: "back" } })}
      />,
    );
    // 440 + 176 (the far side of the outermost card) + 40 (clearance).
    expect(getSmoothStepPathMock).toHaveBeenCalledWith(expect.objectContaining({ centerX: 656 }));
  });

  it("leaves a back edge on React Flow's own midpoint while nothing is measured", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    nodesBox.current = [];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { variant: "back" } })} />);
    const args = getSmoothStepPathMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(args).not.toHaveProperty("centerX");
    expect(args).not.toHaveProperty("centerY");
  });
});

// #282 — the SSR fallback hexes (used whenever `--flow-edge-weak`/
// `--flow-edge-strong` can't be resolved from a live stylesheet — true SSR,
// or, as here, jsdom with no themes.css custom properties set, which
// `resolveTokenColor` treats identically via its `if (!raw) return fallback`
// branch) must clear WCAG 1.4.11's 3:1 non-text bar against BOTH reference
// themes' `--canvas` — not just the theme they happen to approximate. A pure
// SSR render can't know which theme will apply, so a single hex pair has to
// be safe under either one.
//
// The oklch→sRGB→luminance math below is a MINIMAL, self-contained
// reimplementation of `packages/tokens/src/color-contrast.ts` — that module
// isn't part of `@elabs-ai/components-tokens`'s public barrel (only
// `oklchToHex`/`resolveTokenColor` are), so this package can't reach it
// without a relative cross-package import. Keep this in sync with
// `color-contrast.ts` if that math ever changes; `themes-contrast.test.ts`
// is the source of truth for the underlying token values.
describe("FlowWeightedEdge SSR fallback contrast (#282)", () => {
  function hexToSrgb01(hex: string): [number, number, number] {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)!;
    return [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255];
  }

  function relativeLuminance([r, g, b]: [number, number, number]): number {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function contrastHexVsHex(a: string, b: string): number {
    const la = relativeLuminance(hexToSrgb01(a));
    const lb = relativeLuminance(hexToSrgb01(b));
    const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
    return (hi + 0.05) / (lo + 0.05);
  }

  // `--canvas` in each reference theme (packages/tokens/src/themes/light.css,
  // themes/dark.css), pre-converted to hex via the same oklch math — kept as
  // hex here rather than re-deriving oklch→sRGB locally a second time.
  const LIGHT_CANVAS_HEX = "#f4f5f6"; // oklch(0.97 0.002 257)
  const DARK_CANVAS_HEX = "#0e1217"; // oklch(0.18 0.012 257)
  const AA_NONTEXT = 3;

  function strokeAt(value: number, valueDomain: [number, number]): string {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { value, valueDomain } })} />);
    const path = screen.getByTestId("base-edge").querySelector("path")!;
    const stroke = path.style.stroke;
    cleanup();
    return stroke;
  }

  it("FALLBACK_WEAK (t=0) clears 3:1 on light's and dark's --canvas", () => {
    const stroke = strokeAt(0, [0, 10]);
    expect(stroke).toMatch(/^#[0-9a-f]{6}$/i);
    const vsLight = contrastHexVsHex(stroke, LIGHT_CANVAS_HEX);
    const vsDark = contrastHexVsHex(stroke, DARK_CANVAS_HEX);
    expect(
      vsLight,
      `FALLBACK_WEAK ${stroke} vs light --canvas = ${vsLight.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(AA_NONTEXT);
    expect(
      vsDark,
      `FALLBACK_WEAK ${stroke} vs dark --canvas = ${vsDark.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(AA_NONTEXT);
  });

  it("FALLBACK_STRONG (t=1) clears 3:1 on light's and dark's --canvas", () => {
    const stroke = strokeAt(10, [0, 10]);
    expect(stroke).toMatch(/^#[0-9a-f]{6}$/i);
    const vsLight = contrastHexVsHex(stroke, LIGHT_CANVAS_HEX);
    const vsDark = contrastHexVsHex(stroke, DARK_CANVAS_HEX);
    expect(
      vsLight,
      `FALLBACK_STRONG ${stroke} vs light --canvas = ${vsLight.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(AA_NONTEXT);
    expect(
      vsDark,
      `FALLBACK_STRONG ${stroke} vs dark --canvas = ${vsDark.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(AA_NONTEXT);
  });
});

// #286 — the focus indicator's neutral contour is what carries WCAG 1.4.11's
// 3:1 non-text bar, because `--ring` alone measures 1.30:1 against `--canvas`
// in the `light` reference theme. That makes `--foreground` vs `--canvas` a
// load-bearing token pairing for the flow package, and nothing else gates it:
// `--canvas` is not one of the five MARK_SURFACES in
// packages/tokens/src/themes-contrast.test.ts. Values are the literals in
// packages/tokens/src/themes/{light,dark}.css.
describe("edge focus contour contrast (#286)", () => {
  const THEMES = [
    { name: "light", foreground: "oklch(0.3 0.021 257)", canvas: "oklch(0.97 0.002 257)" },
    { name: "dark", foreground: "oklch(0.95 0.004 257)", canvas: "oklch(0.18 0.012 257)" },
  ] as const;

  function srgb01(hex: string): [number, number, number] {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)!;
    return [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255];
  }
  function luminance([r, g, b]: [number, number, number]): number {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  it.each(THEMES)(
    "--foreground clears 3:1 against --canvas in $name",
    ({ name, foreground, canvas }) => {
      const [la, lb] = [
        luminance(srgb01(oklchToHex(foreground)!)),
        luminance(srgb01(oklchToHex(canvas)!)),
      ].sort((x, y) => y - x);
      const ratio = (la! + 0.05) / (lb! + 0.05);
      expect(
        ratio,
        `--foreground vs --canvas in ${name} = ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(3);
    },
  );
});

// RM-065 prerequisite — `data.tokens` draws `FlowEdgeTokens` on the edge's own path.
describe("FlowWeightedEdge data.tokens", () => {
  it("renders exactly the same markup with an empty list as with the field absent", () => {
    edgesBox.current = [{ id: "test-edge", data: { weight: 4, label: "4×" } }];
    const absent = render(
      <FlowWeightedEdge {...makeEdgeProps({ data: { weight: 4, label: "4×" } })} />,
    );
    const absentHtml = absent.container.innerHTML;
    expect(absent.container.querySelector('[data-slot="flow-edge-tokens"]')).toBeNull();
    absent.unmount();
    const empty = render(
      <FlowWeightedEdge {...makeEdgeProps({ data: { weight: 4, label: "4×", tokens: [] } })} />,
    );
    expect(empty.container.innerHTML).toBe(absentHtml);
  });

  it("draws one token per entry along the SAME path the edge draws", () => {
    edgesBox.current = [{ id: "test-edge", data: {} }];
    // The mocked getSmoothStepPath returns a straight `M0,0 L100,100`.
    const { container } = render(
      <FlowWeightedEdge
        {...makeEdgeProps({
          data: {
            path: "smoothstep",
            tokens: [
              { id: "c1", progress: 0 },
              { id: "c2", progress: 0.5 },
            ],
          },
        })}
      />,
    );
    const tokens = container.querySelectorAll<SVGCircleElement>(
      '[data-slot="flow-edge-tokens-token"]',
    );
    expect(tokens).toHaveLength(2);
    expect(tokens[1]!.style.transform).toBe("translate(50px, 50px)");
  });
});

describe("FlowWeightedEdge — data.route", () => {
  const route = {
    points: [
      { x: 0, y: 0 },
      { x: 0, y: 40 },
      { x: 100, y: 40 },
      { x: 100, y: 100 },
    ],
    label: { x: 60, y: 40 },
  };
  const drawn = () => screen.getByTestId("base-edge").querySelector("path")!;

  it("draws the line, the focus layers, the pill and the tokens along the route", () => {
    const { container } = render(
      <FlowWeightedEdge
        {...makeEdgeProps({
          data: { route, label: "42", tokens: [{ id: "t", progress: 0.5 }] },
        })}
      />,
    );
    const d = "M0,0 L0,35 Q0,40 5,40 L95,40 Q100,40 100,45 L100,100";
    expect(drawn().getAttribute("d")).toBe(d);
    for (const layer of ["flow-edge-focus-contour", "flow-edge-focus-ring"]) {
      expect(container.querySelector(`[data-slot="${layer}"]`)).toHaveAttribute("d", d);
    }
    expect(
      container.querySelector<HTMLElement>('[data-slot="edge-label-pill-anchor"]')!.style.transform,
    ).toMatch(/translate\(60(\.0+\d)?px, 40px\)$/);
    expect(
      container.querySelector<HTMLElement>('[data-slot="flow-edge-tokens-token"]')!.style.transform,
    ).toMatch(/, 40px\)$/);
    expect(getBezierPathMock).not.toHaveBeenCalled();
  });

  it("keeps a back edge dashed and named", () => {
    render(<FlowWeightedEdge {...makeEdgeProps({ data: { route, variant: "back" } })} />);
    expect(drawn().getAttribute("d")).toContain("L95,40");
    expect(drawn().style.strokeDasharray).toBe("6 4");
    expect(
      screen.getByRole("img", { name: FLOW_DEFAULT_MESSAGES["flow.weightedEdge.backName"] }),
    ).toBeInTheDocument();
  });

  it("draws the usual path once either node has moved, and the route again when it returns", () => {
    const props = makeEdgeProps({ data: { route } });
    const { rerender } = render(<FlowWeightedEdge {...props} targetX={180} />);
    expect(drawn().getAttribute("d")).toBe("M0,0 C180,100");
    rerender(<FlowWeightedEdge {...props} sourceY={-60} />);
    expect(drawn().getAttribute("d")).toBe("M0,-60 C100,100");
    rerender(<FlowWeightedEdge {...props} />);
    expect(drawn().getAttribute("d")).toContain("L95,40");
  });
});
