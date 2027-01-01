import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKETING_A2UI_BINDINGS } from "./marketing-catalog";

// That the keys and the icon names match the profile is checked in
// packages/ai/src/a2ui/site-sections.test.tsx, which may see both packages.
const [CTASection, FeatureGrid, Hero, StatsBand] = [
  MARKETING_A2UI_BINDINGS.CTASection!,
  MARKETING_A2UI_BINDINGS.FeatureGrid!,
  MARKETING_A2UI_BINDINGS.Hero!,
  MARKETING_A2UI_BINDINGS.StatsBand!,
];

describe("the marketing sections of a stored page", () => {
  it("never animate: the static HTML is complete", () => {
    const html = renderToStaticMarkup(
      <>
        <Hero title="One" media={<i />} animate />
        <FeatureGrid features={[{ title: "Two", description: "d" }]} animate />
        <StatsBand stats={[{ value: "3", label: "Three" }]} animate />
        <CTASection title="Four" animate />
      </>,
    );
    expect(html).not.toMatch(/animate-in|animation-delay/);
    for (const text of ["One", "Two", "Three", "Four"]) expect(html).toContain(text);
  });

  it("pass the id of the element to the root, so a link can lead to it", () => {
    const { container } = render(
      <>
        <Hero title="t" id="a" />
        <FeatureGrid features={[]} id="b" />
        <StatsBand stats={[]} id="c" />
        <CTASection title="t" id="d" />
      </>,
    );
    expect([...container.children].map((el) => el.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("an icon is drawn by its name; another name draws nothing", () => {
    const features = ["clock", "constructor", undefined].map((icon, i) => ({
      title: `t${i}`,
      description: "d",
      icon,
    }));
    const { container } = render(<FeatureGrid features={features} />);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("collapse from the width of their container, never of the window", () => {
    const { container } = render(
      <>
        <Hero title="t" media={<i />} />
        <FeatureGrid features={[]} />
        <FeatureGrid features={[]} columns={2} />
        <FeatureGrid features={[]} columns={4} />
        <StatsBand stats={[]} />
      </>,
    );
    for (const el of container.children) {
      expect(el.className).toMatch(/@(xl|2xl|4xl):/);
      // A window breakpoint may stay only where it changes nothing.
      for (const [rule] of el.className.matchAll(/(?<=^| )(sm|md|lg):\S+/g))
        expect(["sm:grid-cols-1", "lg:grid-cols-1", "sm:py-16"]).toContain(rule);
    }
  });

  it("an empty slot is no slot", () => {
    const { container } = render(<Hero title="t" media={[]} actions={[]} />);
    expect(container.querySelector(".lg\\:grid-cols-2")).toBeNull();
    expect(screen.getByRole("heading").nextElementSibling).toBeNull();
  });
});
