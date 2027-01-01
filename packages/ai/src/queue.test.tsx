import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { QueueItemAction, QueueItemContent, QueueItemDescription, QueueItemImage } from "./queue";

afterEach(cleanup);

describe("QueueItemImage", () => {
  it("renders the ui Image as a 32 px decorative thumbnail with its own slot", () => {
    const { container } = render(<QueueItemImage src="/thumb.png" />);
    const img = container.firstElementChild;
    expect(img?.tagName).toBe("IMG");
    expect(img).toHaveAttribute("data-slot", "queue-item-image");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("width", "32");
    expect(img).toHaveClass("object-cover");
  });

  it("keeps a caller's alt and settles into a fallback on a load error", () => {
    const { container, getByRole } = render(<QueueItemImage src="/thumb.png" alt="Screenshot" />);
    fireEvent.error(getByRole("img", { name: "Screenshot" }));
    expect(container.querySelector("img")).toBeNull();
    expect(getByRole("img", { name: "Screenshot" })).toBeInTheDocument();
  });
});

describe("QueueItemAction — reachable without a mouse (RM-223)", () => {
  it("takes a Tab stop, is named, and is revealed by focus", async () => {
    const user = userEvent.setup();
    render(<QueueItemAction aria-label="Remove from queue">x</QueueItemAction>);
    await user.tab();
    const button = screen.getByRole("button");
    expect(button).toHaveFocus();
    expect(button).toHaveAccessibleName("Remove from queue");
    expect(button).not.toHaveClass("opacity-0");
    expect(button).toHaveClass(
      "pointer-fine:opacity-0",
      "group-hover:opacity-100",
      "group-focus-within:opacity-100",
      "focus-visible:opacity-100",
    );
    // At least 24 px whatever the caller puts inside.
    expect(button).toHaveClass("min-h-6", "min-w-6");
  });
});

describe("Queue completed text (RM-223)", () => {
  it.each([
    ["content", QueueItemContent],
    ["description", QueueItemDescription],
  ])("keeps completed %s at full muted ink, struck through", (_name, Part) => {
    const { container } = render(<Part completed>Done</Part>);
    expect(container.firstElementChild).toHaveClass("text-muted-foreground", "line-through");
    expect(container.firstElementChild?.className).not.toMatch(/text-muted-foreground\//);
  });
});
