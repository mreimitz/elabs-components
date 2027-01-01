import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TagInput } from "./tag-input";

describe("TagInput", () => {
  it("renders existing tags", () => {
    render(<TagInput defaultValue={["react", "typescript"]} aria-label="Tags" />);
    expect(screen.getByText("react")).toBeInTheDocument();
    expect(screen.getByText("typescript")).toBeInTheDocument();
  });

  it("adds a tag on Enter", async () => {
    const onValueChange = vi.fn();
    render(<TagInput aria-label="Tags" onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "newtag{Enter}");
    expect(onValueChange).toHaveBeenCalledWith(["newtag"]);
  });

  it("adds a tag on comma delimiter", async () => {
    const onValueChange = vi.fn();
    render(<TagInput aria-label="Tags" onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "alpha,");
    expect(onValueChange).toHaveBeenCalledWith(["alpha"]);
  });

  it("removes a tag via remove button", async () => {
    const onValueChange = vi.fn();
    render(<TagInput defaultValue={["foo", "bar"]} onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove foo" }));
    expect(onValueChange).toHaveBeenCalledWith(["bar"]);
  });

  it("removes last tag on Backspace when input is empty", async () => {
    const onValueChange = vi.fn();
    render(
      <TagInput defaultValue={["one", "two"]} aria-label="Tags" onValueChange={onValueChange} />,
    );
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.click(input);
    await userEvent.keyboard("{Backspace}");
    expect(onValueChange).toHaveBeenCalledWith(["one"]);
  });

  it("does not add duplicate tags by default", async () => {
    const onValueChange = vi.fn();
    render(<TagInput defaultValue={["dup"]} aria-label="Tags" onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "dup{Enter}");
    // error should appear
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("allows duplicates when allowDuplicates=true", async () => {
    const onValueChange = vi.fn();
    render(
      <TagInput
        defaultValue={["dup"]}
        aria-label="Tags"
        allowDuplicates
        onValueChange={onValueChange}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "dup{Enter}");
    expect(onValueChange).toHaveBeenCalledWith(["dup", "dup"]);
  });

  it("shows validation error message when validate returns a string", async () => {
    render(<TagInput aria-label="Tags" validate={(t) => (t.length < 3 ? "Too short." : true)} />);
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "ab{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Too short.");
  });

  it("enforces max tag count", async () => {
    render(<TagInput defaultValue={["a", "b"]} max={2} aria-label="Tags" />);
    // input should be disabled when at max
    expect(screen.getByRole("textbox", { name: "Tags" })).toBeDisabled();
  });

  it("prevents Enter from submitting a wrapping form", async () => {
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <TagInput aria-label="Tags" />
        <button type="submit">Submit</button>
      </form>,
    );
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "hello{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("normalizes, commits on blur and renders a custom chip", async () => {
    const onValueChange = vi.fn();
    render(
      <TagInput
        addOnBlur
        aria-label="Tags"
        normalize={(tag) => tag.toLowerCase()}
        onValueChange={onValueChange}
        renderTag={(tag) => <em>{tag}!</em>}
        tagVariant={() => ({ variant: "destructive", appearance: "tint" })}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.type(input, "Ada");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenCalledWith(["ada"]);
  });

  it("renders the custom chip content and variant for existing tags", () => {
    render(
      <TagInput
        aria-label="Tags"
        defaultValue={["x"]}
        renderTag={(tag) => <em>{tag}!</em>}
        tagVariant={() => ({ variant: "destructive", appearance: "tint" })}
      />,
    );
    expect(screen.getByText("x!")).toBeInTheDocument();
    const chip = screen.getByText("x!").closest("[data-slot=badge]");
    expect(chip).toHaveClass("bg-destructive");
    expect(chip).toHaveAttribute("data-appearance", "tint");
  });

  it("adds every pasted part in one change", async () => {
    const onValueChange = vi.fn();
    render(<TagInput aria-label="Tags" onValueChange={onValueChange} />);
    const input = screen.getByRole("textbox", { name: "Tags" });
    await userEvent.click(input);
    await userEvent.paste("a,b,c,");
    expect(onValueChange.mock.calls).toEqual([[["a", "b", "c"]]]);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Remove a",
      "Remove b",
      "Remove c",
    ]);
    expect(input).toHaveValue("");
  });

  it("checks pasted parts against each other for duplicates and max", async () => {
    const onValueChange = vi.fn();
    const { rerender } = render(<TagInput aria-label="Tags" onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("textbox", { name: "Tags" }));
    await userEvent.paste("a,a,b,");
    expect(onValueChange.mock.calls).toEqual([[["a", "b"]]]);
    // The part that was left out is explained even though others were added.
    expect(screen.getByRole("alert")).toHaveTextContent("Duplicate tag.");

    onValueChange.mockClear();
    rerender(<TagInput key="max" aria-label="Tags" max={2} onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("textbox", { name: "Tags" }));
    await userEvent.paste("x,y,z,");
    expect(onValueChange.mock.calls).toEqual([[["x", "y"]]]);
    expect(screen.getByRole("alert")).toHaveTextContent("Maximum of 2 tags reached.");
  });

  it("submits the tags under `name`, one entry per tag", async () => {
    render(
      <form data-testid="form">
        <TagInput aria-label="Tags" name="tags" defaultValue={["a", "b"]} />
      </form>,
    );
    const form = screen.getByTestId<HTMLFormElement>("form");
    expect(new FormData(form).getAll("tags")).toEqual(["a", "b"]);
    await userEvent.type(screen.getByRole("textbox", { name: "Tags" }), "c,draft");
    expect(new FormData(form).getAll("tags")).toEqual(["a", "b", "c"]);
  });

  it("submits the tags at `max`, and nothing when disabled", () => {
    const { rerender } = render(
      <form data-testid="form">
        <TagInput aria-label="Tags" name="tags" value={["a", "b"]} max={2} />
      </form>,
    );
    const form = screen.getByTestId<HTMLFormElement>("form");
    expect(new FormData(form).getAll("tags")).toEqual(["a", "b"]);
    rerender(
      <form data-testid="form">
        <TagInput aria-label="Tags" name="tags" value={["a", "b"]} disabled />
      </form>,
    );
    expect(new FormData(form).getAll("tags")).toEqual([]);
  });
});
