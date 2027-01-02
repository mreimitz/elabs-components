import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The engine cache lives in the module, so every test gets a fresh copy of it.
beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock("katex");
});

const TEX = "E = mc^2";
const ERROR_MARK = '[aria-label], [title], .text-destructive-text, [role="math"]';

/**
 * The rendered formulas, by their TeX name. Not `getByRole`: it also matches KaTeX's own
 * `<math>` element, and jsdom's getComputedStyle throws on MathML.
 */
const formulas = () => [...document.querySelectorAll('[role="math"]')];
const names = () => formulas().map((el) => el.getAttribute("aria-label"));

/** Let every settled promise (and the re-render it causes) land. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

function failKatex() {
  const load = vi.fn(() => {
    throw new Error("chunk 404");
  });
  vi.doMock("katex", load);
  return load;
}

describe("math while KaTeX is not there", () => {
  it("shows the TeX source with no error styling before the engine resolves", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.doMock("katex", async () => {
      await gate;
      return vi.importActual("katex");
    });
    const { MathInline, MathBlock } = await import("./math");
    const { container } = render(
      <>
        <MathInline tex={TEX} />
        <MathBlock tex={TEX} />
      </>,
    );
    await settle();
    expect(screen.getAllByText(TEX)).toHaveLength(2);
    expect(container.querySelector(ERROR_MARK)).toBeNull();

    release();
    await waitFor(() => expect(names()).toEqual([TEX, TEX]));
  });

  it("keeps the TeX source, with no error label, after the engine import is rejected", async () => {
    const load = failKatex();
    const { MathInline, MathBlock } = await import("./math");
    const { container } = render(
      <>
        <MathInline tex={TEX} />
        <MathBlock tex={TEX} />
      </>,
    );
    await waitFor(() => expect(load).toHaveBeenCalled());
    await settle();
    expect(screen.getAllByText(TEX)).toHaveLength(2);
    expect(container.querySelector(ERROR_MARK)).toBeNull();
  });

  it("retries on the next mount, and shows no failed state while the retry is in flight", async () => {
    const load = failKatex();
    const { MathInline } = await import("./math");
    const first = render(<MathInline tex={TEX} />);
    await waitFor(() => expect(load).toHaveBeenCalled());
    await settle();
    first.unmount();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.doMock("katex", async () => {
      await gate;
      return vi.importActual("katex");
    });
    const { container } = render(<MathInline tex={TEX} />);
    await settle();
    expect(screen.getByText(TEX)).toBeInTheDocument();
    expect(container.querySelector(ERROR_MARK)).toBeNull();

    release();
    await waitFor(() => expect(names()).toEqual([TEX]));
  });
});

describe("math once KaTeX is loaded", () => {
  it("is a role=math element named by its TeX", async () => {
    const { MathInline, MathBlock } = await import("./math");
    render(
      <>
        <MathInline tex={TEX} />
        <MathBlock tex="x^2" />
      </>,
    );
    await waitFor(() => expect(names()).toEqual([TEX, "x^2"]));
    const [inline, block] = formulas();
    expect(inline?.querySelector(".katex")).toBeInTheDocument();
    expect(block?.tagName).toBe("DIV");
  });

  it("still shows the error state for a malformed expression", async () => {
    const { MathInline } = await import("./math");
    const { container } = render(<MathInline tex="\frac{1}{" />);
    // KaTeX marks a parse error itself: the source in the error colour, the reason as title.
    await waitFor(() => expect(container.querySelector(".katex-error")).toBeInTheDocument());
    const error = container.querySelector(".katex-error") as HTMLElement;
    expect(error).toHaveTextContent("\\frac{1}{");
    expect(error.title).toMatch(/ParseError/);
    expect(error.getAttribute("style")).toContain("var(--destructive)");
  });

  it("labels the source as unrenderable when KaTeX itself throws", async () => {
    vi.doMock("katex", () => ({
      default: {
        renderToString: () => {
          throw new Error("not a parse error");
        },
      },
    }));
    const { MathInline } = await import("./math");
    const { container } = render(<MathInline tex={TEX} />);
    await waitFor(() => expect(container.querySelector("code[title]")).toBeInTheDocument());
    expect(container.querySelector("code")).toHaveClass("text-destructive-text");
  });
});
