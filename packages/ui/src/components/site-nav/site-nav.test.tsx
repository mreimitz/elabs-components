import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteNav, type SiteNavProps } from "./index";

const PROPS: SiteNavProps = {
  brand: { name: "Harbourline", href: "/" },
  items: [
    { label: "Pricing", href: "/pricing" },
    { label: "Resources", items: [{ label: "Docs", href: "/docs" }, { label: "Offer" }] },
  ],
  actions: [
    { label: "Sign in", href: "/sign-in" },
    { label: "Start free", href: "/start", target: "_blank", rel: "noopener noreferrer" },
  ],
  current: "/pricing",
};

describe("SiteNav", () => {
  it("is one navigation landmark with the current page marked", () => {
    render(<SiteNav {...PROPS} className="mine" data-testid="nav" />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toBe(screen.getByTestId("nav"));
    expect(nav).toHaveClass("mine");
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Start free" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
  });

  it("marks nothing without `current`, also when a link has no address", () => {
    render(<SiteNav {...PROPS} current={undefined} items={[{ label: "Offer" }]} />);
    expect(document.querySelector("[aria-current]")).toBeNull();
    expect(screen.queryByRole("link", { name: "Offer" })).toBeNull();
    expect(screen.getByText("Offer")).toHaveAttribute("data-unresolved");
  });

  it("a logo takes the place of the name, which stays the name of the link", () => {
    render(
      <SiteNav
        {...PROPS}
        brand={{
          name: "Harbourline",
          href: "/",
          logo: <svg role="img" aria-label="Harbourline" />,
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "Harbourline" })).toHaveAttribute("href", "/");
  });

  it("static HTML has the links and the menu button: CSS chooses between them", () => {
    const html = renderToStaticMarkup(<SiteNav {...PROPS} />);
    expect(html).toContain('href="/pricing"');
    expect(html).toContain('aria-label="Open the menu"');
    expect(html).toContain("@3xl:hidden");
  });

  it("the menu: keyboard, groups, one Escape, focus returned, closed by a link", async () => {
    const user = userEvent.setup();
    render(<SiteNav {...PROPS} />);
    const trigger = screen.getByRole("button", { name: "Open the menu" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const menu = within(screen.getByRole("dialog", { name: "Harbourline" }));
    expect(menu.getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
    expect(
      within(menu.getByRole("list", { name: "Resources" })).getByRole("link", { name: "Docs" }),
    ).toHaveAttribute("href", "/docs");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();

    await user.keyboard("{Enter}");
    const link = within(screen.getByRole("dialog")).getByRole("link", { name: "Docs" });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("has no menu when there is nothing to put into it", () => {
    render(<SiteNav brand={{ name: "Harbourline" }} items={[]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
