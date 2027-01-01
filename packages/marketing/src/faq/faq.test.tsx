import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Faq } from "./faq";

const items = [
  { question: "One?", answer: "First." },
  { question: "Two?", answer: "Second." },
];

describe("Faq", () => {
  it("is native details, each question a heading in its summary", () => {
    const { container } = render(<Faq items={items} defaultOpen={1} headingLevel={4} />);
    const heading = screen.getByRole("heading", { level: 4, name: "One?" });
    expect(heading.parentElement?.tagName).toBe("SUMMARY");
    expect([...container.querySelectorAll("details")].map((d) => d.open)).toEqual([false, true]);
  });

  it("the static HTML has every answer", () => {
    const html = renderToStaticMarkup(<Faq items={items} />);
    expect(html).toContain("First.");
    expect(html).toContain("Second.");
    expect(html).not.toContain(" open");
  });

  it("`single` gives the details of one list one name, another list another", () => {
    const { container } = render(
      <>
        <Faq items={items} single />
        <Faq items={items} single />
        <Faq items={items} />
      </>,
    );
    const names = [...container.querySelectorAll("details")].map((d) => d.getAttribute("name"));
    expect(names[0]).toBeTruthy();
    expect(names[1]).toBe(names[0]);
    expect(names[2]).not.toBe(names[0]);
    expect(names.slice(4)).toEqual([null, null]);
  });
});
