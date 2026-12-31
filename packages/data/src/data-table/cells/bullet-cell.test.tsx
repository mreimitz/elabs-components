import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { bulletBandOf, bulletDomain, positionOn } from "../cell-scales";
import { BulletCell } from "./bullet-cell";

const BANDS = [
  { to: 40, label: "Poor" },
  { to: 80, label: "Fair" },
  { to: 100, label: "Good" },
];

function parts(container: HTMLElement, name: string) {
  return [...container.querySelectorAll<HTMLElement>(`[data-slot="bullet-cell-${name}"]`)];
}

describe("BulletCell", () => {
  it("states value, target and band in text, and hides the drawing", () => {
    const { container } = render(
      <BulletCell
        bands={BANDS}
        domain={[0, 100]}
        label="62"
        target={75}
        targetLabel="target 75"
        value={62}
      />,
    );
    expect(container).toHaveTextContent("62, target 75, Fair");
    expect(parts(container, "track")[0]).toHaveAttribute("aria-hidden", "true");
  });

  it("tells value from target by shape, not colour: a bar, and a thin tick taller than it", () => {
    const { container } = render(
      <BulletCell domain={[0, 100]} label="62" target={75} targetLabel="target 75" value={62} />,
    );
    const [bar] = parts(container, "bar");
    const [tick] = parts(container, "target");
    expect(bar).toHaveClass("inset-y-1");
    expect(bar?.style.width).toBe("62%");
    expect(tick).toHaveClass("-inset-y-0.5", "w-0.5", "bg-foreground");
    expect(tick?.style.insetInlineStart).toBe("75%");
  });

  it("lays the bands end to end with a gap, the last one to the end of the scale", () => {
    const { container } = render(
      <BulletCell
        bands={BANDS}
        domain={[0, 200]}
        label="62"
        target={null}
        targetLabel="no target"
        value={62}
      />,
    );
    const bands = parts(container, "band");
    expect(bands.map((b) => [b.style.insetInlineStart, b.style.width])).toEqual([
      ["0%", "20%"],
      ["20%", "20%"],
      ["40%", "60%"],
    ]);
    expect(bands.map((b) => b.classList.contains("border-s"))).toEqual([false, true, true]);
    expect(parts(container, "target")).toHaveLength(0);
  });

  it("draws a negative value left of a zero rule", () => {
    const { container } = render(
      <BulletCell
        domain={[-50, 50]}
        label="-25"
        target={-40}
        targetLabel="target -40"
        value={-25}
      />,
    );
    const [bar] = parts(container, "bar");
    expect([bar?.style.insetInlineStart, bar?.style.width]).toEqual(["25%", "25%"]);
    expect(parts(container, "target")[0]?.style.insetInlineStart).toBe("10%");
    expect(parts(container, "zero")).toHaveLength(1);
  });
});

describe("bullet scales", () => {
  const rows = [
    { v: 30, t: 90 },
    { v: 60, t: "n/a" },
  ].map((original) => ({ original, getValue: () => original.v }));

  it("spans values, targets and bands, and zero", () => {
    const extent = { min: 30, max: 60 };
    expect(bulletDomain({ kind: "bullet", targetKey: "t" }, rows, extent)).toEqual([0, 90]);
    expect(bulletDomain({ kind: "bullet", targetKey: "t", bands: BANDS }, rows, extent)).toEqual([
      0, 100,
    ]);
    expect(bulletDomain({ kind: "bullet", targetKey: "none", valueKey: "v" }, rows, null)).toEqual([
      0, 60,
    ]);
    expect(bulletDomain({ kind: "bullet", targetKey: "t", range: [20, 50] }, rows, extent)).toEqual(
      [0, 50],
    );
  });

  it("places a number and finds its band, holding both inside the scale", () => {
    expect(positionOn(500, [0, 100])).toBe(100);
    expect(positionOn(-20, [-40, 40])).toBe(25);
    expect(bulletBandOf(40, BANDS)?.label).toBe("Poor");
    expect(bulletBandOf(500, BANDS)?.label).toBe("Good");
    expect(bulletBandOf(null, BANDS)).toBeUndefined();
  });
});
