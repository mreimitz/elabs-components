/**
 * AxisTitle placement (RM-127, a-13).
 *
 * A y tick label is centred ON its tick, so the TOP one reaches half a line
 * box above the plot's top edge. An outside vertical title that ends flush
 * with the plot edge therefore paints over it: measured on
 * `charts-autochart--dual-axis-spec` at 900 px, "Conversion rate, %" and its
 * own top tick "7.5" shared 82.3 px² of painted text, at every width and in
 * both themes.
 */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AxisTitle, outsideTitleRowEnd } from "./axis-title";

afterEach(cleanup);

/** One `text-meta` line box, the height a tick label paints. */
const TICK_LINE_PX = 15;

const MARGIN = { top: 40, right: 56, bottom: 40, left: 40 };

function renderOutsideTitle(side: "left" | "right") {
  const { container } = render(
    <AxisTitle
      height={280}
      innerHeight={200}
      innerWidth={784}
      margin={MARGIN}
      placement="outside"
      side={side}
      width={880}
    >
      Conversion rate, %
    </AxisTitle>,
  );
  return container.querySelector('[data-slot="axis-title"]') as HTMLElement;
}

describe("AxisTitle — type role (#519)", () => {
  it.each(["inside", "outside"] as const)(
    "sizes the %s title from the text-meta role",
    (placement) => {
      const { container } = render(
        <AxisTitle
          height={280}
          innerHeight={200}
          innerWidth={784}
          margin={MARGIN}
          placement={placement}
          side="left"
          width={880}
        >
          Repayment rate
        </AxisTitle>,
      );
      const title = container.querySelector('[data-slot="axis-title"]');
      const sized = placement === "inside" ? title?.querySelector("text") : title;
      expect(sized?.classList.contains("text-meta")).toBe(true);
      // A literal size would opt the title out of the density scale.
      expect(sized?.hasAttribute("font-size")).toBe(false);
    },
  );
});

describe("AxisTitle — outside vertical title (a-13)", () => {
  it.each(["left", "right"] as const)(
    "ends its row clear of the top tick label on the %s axis",
    (side) => {
      const title = renderOutsideTitle(side);
      const rowHeight = Number.parseFloat(title.style.height);
      expect(Number.isFinite(rowHeight)).toBe(true);

      // The top tick label spans [margin.top − half a line, margin.top + half].
      const topTickLabelTop = MARGIN.top - TICK_LINE_PX / 2;
      expect(rowHeight).toBeLessThanOrEqual(topTickLabelTop);
      // Still inside the margin band, not floated to the container's top edge.
      expect(rowHeight).toBeGreaterThanOrEqual(TICK_LINE_PX);
    },
  );

  it("keeps a one-line row when the top margin is thinner than the clearance", () => {
    const { container } = render(
      <AxisTitle
        height={180}
        innerHeight={140}
        innerWidth={300}
        margin={{ top: 8, right: 40, bottom: 32, left: 40 }}
        placement="outside"
        side="right"
        width={380}
      >
        %
      </AxisTitle>,
    );
    const title = container.querySelector('[data-slot="axis-title"]') as HTMLElement;
    expect(Number.parseFloat(title.style.height)).toBe(TICK_LINE_PX);
  });
});

describe("outsideTitleRowEnd — the title clears the top tick label (#515)", () => {
  /** Half a tick line box per density: compact 15px, comfortable 16px, spacious 17px. */
  it.each([
    ["compact", 7.5],
    ["comfortable", 8],
    ["spacious", 8.5],
  ])("clears an edge tick at %s density in the default margin", (_density, half) => {
    expect(outsideTitleRowEnd(40, { y: 40, labelPlacement: "outside" })).toBeLessThanOrEqual(
      40 - half - 1,
    );
  });

  it("never moves the title for a top tick below its row", () => {
    for (const top of [8, 24, 40, 64]) {
      const usual = outsideTitleRowEnd(top);
      expect(outsideTitleRowEnd(top, { y: top + 40, labelPlacement: "outside" })).toBe(usual);
      expect(outsideTitleRowEnd(top, { y: top + 40, labelPlacement: "inside" })).toBe(usual);
    }
  });

  it("lifts the title over an inside label, which sits wholly above its grid line", () => {
    // The label spans [40 − 17 − 2, 40] at the largest density.
    expect(outsideTitleRowEnd(40, { y: 40, labelPlacement: "inside" })).toBeLessThanOrEqual(21);
  });

  it("reports no room rather than a row the top margin cannot hold", () => {
    expect(outsideTitleRowEnd(23, { y: 23, labelPlacement: "outside" })).toBe(13);
    expect(outsideTitleRowEnd(22, { y: 22, labelPlacement: "outside" })).toBeNull();
    expect(outsideTitleRowEnd(8, { y: 8, labelPlacement: "outside" })).toBeNull();
  });
});

describe("AxisTitle — a top margin too thin for the title (#515)", () => {
  it.each(["left", "right"] as const)(
    "moves the %s title inside the plot, under the top grid line",
    (side) => {
      const { container } = render(
        <AxisTitle
          height={180}
          innerHeight={140}
          innerWidth={300}
          margin={{ top: 8, right: 44, bottom: 32, left: 40 }}
          placement="outside"
          side={side}
          topTick={{ y: 8, labelPlacement: "outside" }}
          width={384}
        >
          <strong>Orders</strong>
        </AxisTitle>,
      );
      const title = container.querySelector('[data-slot="axis-title"]') as HTMLElement;
      expect(title.dataset.placement).toBe("inside");
      expect(Number.parseFloat(title.style.top)).toBeGreaterThan(8);
      expect(title.style[side]).toBe(side === "left" ? "44px" : "48px");
      // A title wider than the 300px plot wraps inside it.
      expect(title.style.maxWidth).toBe("292px");
      expect(title.querySelector(".whitespace-nowrap")).toBeNull();
      // Any node an outside title may hold still renders, once.
      expect(title.querySelectorAll("strong")).toHaveLength(1);
      expect(container.textContent).toBe("Orders");
    },
  );
});
