import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { MarkdownPreview } from "./markdown-preview";

afterEach(cleanup);

const DOC = "---\ntitle: Plan\n---\n# Plan\n\n## Costs {#budget}\n\n## Costs\n\n::toc\n";

test("#671 — an explicit id is the heading's id and never shows, TOC off", () => {
  const { container } = render(<MarkdownPreview>{DOC}</MarkdownPreview>);
  const [, costs, plain] = screen.getAllByRole("heading");
  expect(costs).toHaveTextContent(/^Costs$/);
  expect(costs).toHaveAttribute("id", "budget");
  // Headings without one are as before: no id unless the TOC is on.
  expect(plain).not.toHaveAttribute("id");
  expect(container.textContent).not.toContain("{#");
});

test("#671 — the table of contents links to the explicit id", () => {
  render(<MarkdownPreview toc>{DOC}</MarkdownPreview>);
  const links = screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
  expect(links).toEqual([
    ["Plan", "#plan"],
    ["Costs", "#budget"],
    ["Costs", "#costs"],
  ]);
  expect(document.getElementById("budget")).toHaveTextContent("Costs");
});

test("#671 — code spans, code blocks and escapes keep a literal {#id}", () => {
  const md = "## Use `x {#a}`\n\n```\n## B {#b}\n```\n\n## C \\{#c}\n";
  const { container } = render(<MarkdownPreview>{md}</MarkdownPreview>);
  expect(container.textContent).toContain("x {#a}");
  expect(container.textContent).toContain("## B {#b}");
  expect(container.textContent).toContain("C {#c}");
  expect(container.querySelector("h2[id]")).toBeNull();
});

test("#671 — an embedded document hides the marker but does not reuse the host's ids", () => {
  const { container } = render(
    <MarkdownPreview resolveTransclusion={() => "## Inner {#inner}\n"}>
      {"## Host {#host}\n\n![[Other]]\n"}
    </MarkdownPreview>,
  );
  expect(container.textContent).toContain("Inner");
  expect(container.textContent).not.toContain("{#");
  expect([...container.querySelectorAll("h2[id]")].map((h) => h.id)).toEqual(["host"]);
});
