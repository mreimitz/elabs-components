import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Testimonial } from "./testimonial";

describe("Testimonial", () => {
  it("is a figure with the quote and, in its caption, who said it", () => {
    const { container } = render(
      <Testimonial quote="It works." name="Ada Byron" role="Engineer" />,
    );
    expect(screen.getByRole("figure").querySelector("blockquote")).toHaveTextContent("It works.");
    expect(container.querySelector("figure > figcaption cite")).toHaveTextContent("Ada Byron");
    expect(screen.getByText("AB")).toBeInTheDocument();
  });

  it("takes a picture and a rating; the company is part of the large form", () => {
    const parts = {
      quote: "q",
      name: "Ada Byron",
      company: "Engines",
      avatar: <img alt="" src="/a.png" />,
      rating: <b>five</b>,
    };
    const { rerender } = render(<Testimonial {...parts} />);
    expect(screen.queryByText("AB")).toBeNull();
    expect(screen.getByText("five")).toBeInTheDocument();
    expect(screen.queryByText("Engines")).toBeNull();
    rerender(<Testimonial {...parts} size="lg" />);
    expect(screen.getByText("five")).toBeInTheDocument();
    expect(screen.getByText("Engines")).toBeInTheDocument();
  });
});
