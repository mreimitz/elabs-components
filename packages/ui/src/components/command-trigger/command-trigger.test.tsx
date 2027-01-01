import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { LocaleProvider } from "../locale-provider";
import { CommandTrigger } from "./command-trigger";

describe("CommandTrigger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("announces only its label — the shortcut glyph must not pollute the accessible name", () => {
    render(<CommandTrigger />);
    // #117: a Kbd inside a control concatenates into the computed name. Assert the
    // EXACT name; a regex match would happily pass on the polluted string.
    expect(screen.getByRole("button")).toHaveAccessibleName("Search");
  });

  it("takes a custom label and shortcut", () => {
    render(<CommandTrigger label="Find anything" shortcut="Ctrl K" />);
    expect(screen.getByRole("button")).toHaveAccessibleName("Find anything");
    expect(screen.getByText("Ctrl K")).toBeInTheDocument();
  });

  it("speaks the app's language when no label is given", () => {
    render(
      <LocaleProvider messages={{ "ui.commandTrigger.label": "Suchen" }}>
        <CommandTrigger />
      </LocaleProvider>,
    );
    expect(screen.getByRole("button")).toHaveAccessibleName("Suchen");
  });

  it("hydrates without a mismatch and then shows the reader's own shortcut", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const container = document.createElement("div");
    container.innerHTML = renderToString(<CommandTrigger />);
    expect(container).toHaveTextContent("Ctrl K");
    document.body.append(container);
    const { unmount } = render(<CommandTrigger />, { container, hydrate: true });
    expect(container).toHaveTextContent("⌘ K");
    expect(errors).not.toHaveBeenCalled();
    unmount();
    container.remove();
  });
});
