import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "../site-footer";
import { SiteShell, SiteShellMain } from "../site-shell";
import { SiteHeader } from "./index";

const HEADER = { brand: { name: "Harbourline" }, items: [{ label: "Pricing", href: "/pricing" }] };

describe("SiteHeader", () => {
  it("in a SiteShell: banner, navigation, main and contentinfo, with one skip link", () => {
    render(
      <SiteShell>
        <SiteHeader {...HEADER} className="mine" data-testid="header" />
        <SiteShellMain>body</SiteShellMain>
        <SiteFooter brand={{ name: "Harbourline" }} columns={[]} />
      </SiteShell>,
    );
    const banner = screen.getByRole("banner");
    expect(banner).toBe(screen.getByTestId("header"));
    expect(banner).toHaveClass("mine", "sticky");
    expect(banner).toContainElement(screen.getByRole("navigation", { name: "Main" }));
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /skip/i })).toHaveLength(1);
  });

  it("sticky={false} lets it scroll away", () => {
    render(<SiteHeader {...HEADER} sticky={false} />);
    expect(screen.getByRole("banner")).not.toHaveClass("sticky");
  });
});
