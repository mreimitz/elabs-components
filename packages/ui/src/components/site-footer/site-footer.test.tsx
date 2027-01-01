import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter, type SiteFooterProps } from "./index";

const PROPS: SiteFooterProps = {
  brand: { name: "Harbourline", tagline: "Arrival times you can plan with." },
  columns: [{ title: "Product", links: [{ label: "Pricing", href: "/pricing" }] }],
  legal: [{ label: "Privacy", href: "/privacy" }, { label: "Terms" }],
  note: "© 2027 Harbourline",
};

describe("SiteFooter", () => {
  it("is the contentinfo landmark, with each column as a named navigation", () => {
    render(<SiteFooter {...PROPS} className="mine" />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveClass("mine");
    const column = within(screen.getByRole("navigation", { name: "Product" }));
    expect(column.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    expect(screen.queryByRole("link", { name: "Terms" })).toBeNull();
    expect(footer).toHaveTextContent("© 2027 Harbourline");
  });

  it("is complete as static HTML", () => {
    const html = renderToStaticMarkup(<SiteFooter {...PROPS} />);
    const { container } = render(<SiteFooter {...PROPS} />);
    expect(html).toBe(container.innerHTML);
  });

  it("is made of modules a server component may load: no hook, no context, no client module", () => {
    const here = import.meta.dirname;
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/^\s*["']use client["']/m);
      expect(source, file).not.toMatch(/\b(use[A-Z]\w*|createContext)\s*[(<]/);
      for (const [, path] of source.matchAll(/from "(\.[^"]+)"/g)) {
        const at = join(dirname(file), path!);
        visit(path!.endsWith("/cn") ? `${at}.ts` : `${at}.tsx`);
      }
    };
    visit(join(here, "site-footer.tsx"));
    expect(seen.size).toBe(3);
  });
});
