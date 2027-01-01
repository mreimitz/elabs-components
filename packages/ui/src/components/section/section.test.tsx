import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Section } from "./index";

describe("Section", () => {
  it("is a section with a heading of the asked level, and its id for anchors", () => {
    render(
      <Section id="plans" title="Plans" titleAs="h3" className="mine" data-testid="section">
        body
      </Section>,
    );
    const section = screen.getByTestId("section");
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("id", "plans");
    expect(section).not.toHaveAttribute("title");
    expect(section).toHaveClass("mine", "bg-background", "py-12");
    expect(screen.getByRole("heading", { level: 3, name: "Plans" })).toBeInTheDocument();
  });

  it("without a title it has no empty heading", () => {
    render(<Section description="lost without a title">body</Section>);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("on the brand ground the content gets a panel, and a header alone gets none", () => {
    const { container, rerender } = render(
      <Section tone="brand" title="T">
        body
      </Section>,
    );
    const content = () => container.querySelector('[data-slot="section-content"]');
    expect(content()).toHaveClass("bg-background", "text-foreground");
    rerender(<Section tone="brand" title="T" />);
    expect(content()).toBeNull();
    expect(container.firstElementChild).toHaveClass("bg-primary", "text-primary-foreground");
  });
});
