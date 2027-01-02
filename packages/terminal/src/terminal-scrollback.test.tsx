/**
 * terminal-scrollback.test.tsx — the long-output path of `Terminal`.
 *
 * `Terminal` cuts a growing output into memoised blocks of lines. Two things must
 * hold: what renders is exactly what ONE parse of the whole string renders (colour
 * state crosses every cut), and a chunk re-parses the unfinished tail only.
 */
import { Profiler } from "react";
import { render } from "@testing-library/react";
import Ansi from "ansi-to-react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createScrollbackReader } from "./_terminal-scrollback";
import { Terminal } from "./terminal";

const parsed = vi.hoisted(() => ({ chars: 0 }));
vi.mock("ansi-to-react", async (importOriginal) => {
  const { default: Real } = await importOriginal<typeof import("ansi-to-react")>();
  return {
    default: (props: Parameters<typeof Real>[0]) => {
      parsed.chars += String(props.children ?? "").length;
      return Real(props);
    },
  };
});
beforeEach(() => {
  parsed.chars = 0;
});

const ESC = "\x1b";
const pre = (container: HTMLElement) => container.querySelector("pre")!;

/** Every character with the classes that paint it. */
function paint(root: Element): string[] {
  const out: string[] = [];
  for (const span of root.querySelectorAll("code > span")) {
    for (const char of span.textContent ?? "") out.push(`${char}|${span.className}`);
  }
  return out;
}
const wholeParse = (output: string) => paint(render(<Ansi useClasses>{output}</Ansi>).container);
const numbered = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `line ${from + i}\n`).join("");

describe("Terminal — long output", () => {
  it("renders a short output as the single <code> it always was", () => {
    const { container } = render(<Terminal output={numbered(0, 20)} />);
    expect(pre(container).querySelectorAll("code")).toHaveLength(1);
    expect(pre(container).querySelector("code")).not.toHaveClass("block");
  });

  it("keeps the text byte for byte across blocks", () => {
    const output = numbered(0, 1234) + "no newline yet";
    const { container } = render(<Terminal output={output} />);
    expect(pre(container).textContent).toBe(output);
  });

  it("carries a colour opened on one line to a line in a later block, and closes it there", () => {
    const output =
      `${ESC}[1;31mopen\n` + numbered(0, 150) + `still red${ESC}[0m plain\n` + numbered(0, 150);
    const { container } = render(<Terminal output={output} />);
    const spans = [...pre(container).querySelectorAll("code > span")];
    const red = spans.filter((s) => s.textContent?.includes("still red"));
    expect(red).toHaveLength(1);
    expect(red[0]).toHaveClass("ansi-red-fg");
    expect(red[0]).toHaveClass("ansi-bold");
    expect(spans.find((s) => s.textContent?.startsWith(" plain"))).not.toHaveAttribute("class");
  });

  it("joins an escape sequence split across two chunks, and never shows its first half", () => {
    const head = numbered(0, 99);
    const whole = `${head}a${ESC}[32mgreen${ESC}[0m end\n${numbered(0, 5)}`;
    const { container, rerender } = render(<Terminal output="" isStreaming />);
    for (let at = head.length; at <= whole.length; at++) {
      rerender(<Terminal output={whole.slice(0, at)} isStreaming />);
      // eslint-disable-next-line no-control-regex
      expect(pre(container).textContent).not.toMatch(/\x1b|\[3?2?$/);
    }
    expect(paint(pre(container))).toEqual(wholeParse(whole));
  });

  it("paints every character as one parse of the whole output would, for random logs and chunks", () => {
    // A fixed-seed generator: failures must reproduce.
    let seed = 242;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const codes = [
      "0", "", "1", "2", "3", "4", "7", "9", "21", "22", "23", "24", "27", "29", "31", "39", "42",
      "49", "93", "104", "1;31", "0;32", "38;5;1", "38;5;200", "48;5;12", "48;2;1;2;3", "38;5",
      "38;2;999;0;0", "38;5;1;4",
    ]; // prettier-ignore
    for (let round = 0; round < 12; round++) {
      let output = "";
      for (let line = 0; line < 350; line++) {
        for (let part = next(3); part > 0; part--) {
          output += `${ESC}[${codes[next(codes.length)]}mw${next(1000)} `;
        }
        // Always followed by a colour: after a non-colour sequence `anser` prints
        // unstyled until the next one, while a new block restores the colour in
        // force (as a real terminal does). The one place the two may differ.
        if (next(12) === 0) output += `${ESC}[2K${ESC}[32m`;
        if (next(15) === 0) output += "10%\r20%";
        if (next(15) === 0) output += "typo\b\b\b";
        output += next(4) === 0 ? "\r\n" : "\n";
      }
      const { container, rerender, unmount } = render(<Terminal output="" />);
      for (let at = 0; at < output.length; ) {
        at += 1 + next(4000);
        rerender(<Terminal output={output.slice(0, at)} />);
      }
      expect(paint(pre(container))).toEqual(wholeParse(output));
      unmount();
    }
  });

  it("re-parses only the unfinished tail as chunks arrive", () => {
    let output = "";
    const { rerender } = render(<Terminal output={output} isStreaming />);
    for (let i = 0; i < 1000; i++) {
      output += `line ${i}\n`;
      rerender(<Terminal output={output} isStreaming />);
    }
    // One parse per chunk of a tail under 100 lines; the whole string every time
    // would be ~500 × its final length.
    expect(parsed.chars).toBeLessThan(output.length * 70);
  });

  it("starts over when the output is cleared or replaced", () => {
    const { container, rerender } = render(<Terminal output={`${ESC}[31m${numbered(0, 250)}`} />);
    rerender(<Terminal output="" />);
    expect(pre(container).textContent).toBe("");
    rerender(<Terminal output={numbered(500, 750)} />);
    expect(pre(container).textContent).toBe(numbered(500, 750));
    expect(pre(container).querySelector(".ansi-red-fg")).toBeNull();
  });

  it("does not re-render settled blocks when only the streaming flag changes", () => {
    const output = numbered(0, 500);
    const onRender = vi.fn();
    const view = (isStreaming: boolean) => (
      <Profiler id="terminal" onRender={onRender}>
        <Terminal output={output} isStreaming={isStreaming} />
      </Profiler>
    );
    const { rerender } = render(view(true));
    parsed.chars = 0;
    rerender(view(false));
    expect(onRender).toHaveBeenCalledTimes(2);
    expect(parsed.chars).toBe(0);
  });
});

describe("Terminal — scrollback", () => {
  it.each([1, 7, 100, 150, 249])("keeps exactly the newest %i lines", (scrollback) => {
    const { container } = render(<Terminal output={numbered(0, 250)} scrollback={scrollback} />);
    expect(pre(container).textContent).toBe(numbered(250 - scrollback, 250));
  });

  it("counts an unfinished last line", () => {
    const { container } = render(<Terminal output={`${numbered(0, 250)}tail`} scrollback={2} />);
    expect(pre(container).textContent).toBe("line 249\ntail");
  });

  it("keeps the colour that a dropped line opened", () => {
    const { container } = render(
      <Terminal output={`${ESC}[32m${numbered(0, 250)}`} scrollback={30} />,
    );
    const spans = [...pre(container).querySelectorAll("code > span")];
    expect(spans.length).toBeGreaterThan(0);
    for (const span of spans) expect(span).toHaveClass("ansi-green-fg");
  });

  it("keeps 10,000 lines by default, and every line with Infinity", () => {
    const output = numbered(0, 10_050);
    const { container, rerender } = render(<Terminal output={output} />);
    expect(pre(container).textContent).toBe(numbered(50, 10_050));
    rerender(<Terminal output={output} scrollback={Infinity} />);
    expect(pre(container).textContent).toBe(output);
  });

  it("says how many lines it dropped, and nothing when it dropped none", () => {
    const output = numbered(0, 250);
    const { container, rerender } = render(<Terminal output={output} scrollback={30} />);
    const note = () => container.querySelector('[data-slot="terminal-dropped-lines"]');
    expect(note()).toHaveTextContent("… 220 earlier lines not shown. Copy has all of them.");
    expect(note()).not.toHaveAttribute("aria-hidden");
    expect(note()!.nextElementSibling).toBe(pre(container));
    rerender(<Terminal output={output} scrollback={249} />);
    expect(note()).toHaveTextContent("… 1 earlier line not shown.");
    rerender(<Terminal output={output} scrollback={250} />);
    expect(note()).toBeNull();
  });

  it("frees the text of dropped blocks, keeps their colour, and reads them again on demand", () => {
    const cache: NonNullable<Parameters<typeof createScrollbackReader>[0]> = [];
    const read = createScrollbackReader(cache);
    const output = `${ESC}[32m${numbered(0, 1000)}`;
    for (let at = 0; at < output.length; at += 500) read(output.slice(0, at), 150);
    const { blocks, dropped } = read(output, 150);
    expect(dropped).toBe(850);
    expect(blocks.map(({ index }) => index)).toEqual([8, 9, 10]);
    expect(cache).toHaveLength(10);
    for (const block of cache.slice(0, 8)) expect(block).toMatchObject({ body: "", text: "" });
    expect(cache[7]!.sgr.fg).toBe("32");
    expect(cache[8]!.text).toContain("line 800");

    expect(read(output, Infinity)).toEqual(createScrollbackReader()(output, Infinity));
    expect(cache[0]!.text).toContain("line 0");
  });
});
