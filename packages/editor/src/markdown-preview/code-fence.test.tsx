import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The engine cache lives in the module, so every test gets a fresh copy of it.
beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock("@streamdown/code");
});

const SOURCE = "const a = 1;";

/** Let every settled promise (and the re-render it causes) land. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const mockHighlight = (highlight: () => unknown) =>
  vi.doMock("@streamdown/code", () => ({ code: { highlight } }));

const TOKENS = { tokens: [[{ content: SOURCE, offset: 0, htmlStyle: { color: "inherit" } }]] };

async function loadFence() {
  const { CodeFence } = await import("./code-fence");
  return () => (
    <CodeFence codeText={SOURCE} language="ts">
      <code data-testid="plain">{SOURCE}</code>
    </CodeFence>
  );
}

describe("CodeFence when the highlighter is unavailable", () => {
  it("keeps the plain code after a rejected import, and the next mount retries", async () => {
    const load = vi.fn(() => {
      throw new Error("chunk 404");
    });
    vi.doMock("@streamdown/code", load);
    const Fence = await loadFence();
    const first = render(
      <>
        <Fence />
        <Fence />
      </>,
    );
    await waitFor(() => expect(load).toHaveBeenCalled());
    await settle();
    expect(screen.getAllByTestId("plain")).toHaveLength(2);
    first.unmount();

    const highlight = vi.fn(() => TOKENS);
    mockHighlight(highlight);
    render(<Fence />);
    await waitFor(() => expect(screen.queryByTestId("plain")).toBeNull());
    expect(screen.getByText(SOURCE)).toBeInTheDocument();
    expect(highlight).toHaveBeenCalledTimes(1);
  });

  it("keeps the plain code when the highlighter throws, with no unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const highlight = vi.fn(() => {
        throw new Error("bad grammar");
      });
      mockHighlight(highlight);
      const Fence = await loadFence();
      render(<Fence />);
      await waitFor(() => expect(highlight).toHaveBeenCalled());
      await settle();
      expect(screen.getByTestId("plain")).toBeInTheDocument();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});
