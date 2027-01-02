import { LocaleProvider } from "@elabs-ai/components-ui";
import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKETING_A2UI_BINDINGS } from "./marketing-catalog";

// That the keys and the icon names match the profile is checked in
// packages/ai/src/a2ui/site-sections.test.tsx, which may see both packages.
const [CTASection, FeatureGrid, Hero, StatsBand, Faq, Testimonial, PricingTable] = [
  MARKETING_A2UI_BINDINGS.CTASection!,
  MARKETING_A2UI_BINDINGS.FeatureGrid!,
  MARKETING_A2UI_BINDINGS.Hero!,
  MARKETING_A2UI_BINDINGS.StatsBand!,
  MARKETING_A2UI_BINDINGS.Faq!,
  MARKETING_A2UI_BINDINGS.Testimonial!,
  MARKETING_A2UI_BINDINGS.PricingTable!,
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
        <Faq items={[]} id="e" />
        <Testimonial quote="q" name="n" id="f" />
        <PricingTable columns={[]} rows={[]} id="g" />
      </>,
    );
    expect([...container.children].map((el) => el.id).join("")).toBe("abcdefg");
  });

  it("the hero has no textured ground: contrast on it cannot be checked", () => {
    const { container } = render(<Hero title="t" />);
    expect(container.firstElementChild).not.toHaveClass("bg-paper");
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
    render(<Testimonial quote="q" name="Ada Byron" avatar={[]} />);
    expect(screen.getByText("AB")).toBeInTheDocument();
  });

  describe("PricingTable: a row of the data is a column of plans", () => {
    const eur = { style: "currency", currency: "EUR", decimals: 0 };
    const columns = [
      { key: "plan", label: "Plan" },
      { key: "price", label: "a month", format: eur },
      { key: "share", label: "Discount", format: { style: "percent" } },
      { key: "sso", label: "Single sign-on" },
    ];
    const rows = [
      ["Free", 0, 0, false],
      ["Team", 1250, 0.2, true],
      ["Large", "On request", null],
    ];
    const cells = () =>
      within(screen.getByRole("table"))
        .getAllByRole("row")
        .map((row) => [...row.children].map((cell) => cell.textContent));

    it("formats the cells, and shows the price under the name", () => {
      render(<PricingTable columns={columns} rows={rows} price="price" highlight="Team" />);
      expect(cells()).toEqual([
        ["Feature", "Free€0a month", "TeamMost popular€1,250a month", "LargeOn request"],
        ["Discount", "0%", "20%", "—"],
        ["Single sign-on", "Not included", "Included", "—"],
      ]);
    });

    it("without `price` or `highlight` every column is a row", () => {
      render(<PricingTable columns={columns} rows={rows} price="nope" highlight="Nope" />);
      expect(cells()[0]).toEqual(["Feature", "Free", "Team", "Large"]);
      expect(cells()).toHaveLength(4);
    });

    it("speaks the language of the app, and an amount without its currency does not throw", () => {
      render(
        <LocaleProvider locale="de" messages={{ "marketing.pricingTable.highlighted": "Beliebt" }}>
          <PricingTable
            columns={[columns[0], { ...columns[1], format: { style: "currency" } }]}
            rows={rows}
            highlight="Team"
          />
        </LocaleProvider>,
      );
      expect(cells()[0]![2]).toBe("TeamBeliebt");
      expect(cells()[1]![2]).toBe("1.250");
    });
  });
});
