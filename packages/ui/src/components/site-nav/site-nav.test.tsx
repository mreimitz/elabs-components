import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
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

const slot = (name: string) =>
  document.querySelector<HTMLElement>(`[data-slot="site-nav-${name}"]`)!;
/** jsdom has no CSS: the bar and the closed menu are both there, and a test looks into one. */
const bar = () => within(slot("list"));
const menu = () => within(slot("menu"));

describe("SiteNav", () => {
  it("is one navigation landmark with the current page marked", () => {
    render(<SiteNav {...PROPS} className="mine" data-testid="nav" />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toBe(screen.getByTestId("nav"));
    expect(nav).toHaveClass("mine");
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
    for (const part of [bar(), menu()])
      expect(part.getByRole("link", { name: "Pricing" })).toHaveAttribute("aria-current", "page");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Start free" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
  });

  it("marks nothing without `current`, also when a link has no address", () => {
    render(<SiteNav {...PROPS} current={undefined} items={[{ label: "Offer" }]} />);
    expect(document.querySelector("[aria-current]")).toBeNull();
    expect(screen.queryByRole("link", { name: "Offer" })).toBeNull();
    expect(bar().getByText("Offer")).toHaveAttribute("data-unresolved");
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

  it("static HTML has every link, also those of a closed group and of the menu", () => {
    document.body.innerHTML = renderToStaticMarkup(<SiteNav {...PROPS} />);
    const hrefs = (part: ReturnType<typeof bar>) =>
      part.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs(bar())).toEqual(["/pricing", "/docs"]);
    expect(hrefs(menu())).toEqual(["/pricing", "/docs", "/sign-in"]);
    // Native and closed: a browser opens them without a script, and hides what is inside.
    const details = [...document.querySelectorAll("details")];
    expect(details).toHaveLength(2);
    for (const one of details) {
      expect(one).not.toHaveAttribute("open");
      expect(one.firstElementChild!.tagName).toBe("SUMMARY");
    }
    document.body.innerHTML = "";
  });

  it("hydrates without a warning", async () => {
    const onError = vi.spyOn(console, "error");
    const container = document.createElement("div");
    container.innerHTML = renderToString(<SiteNav {...PROPS} />);
    document.body.append(container);
    const { unmount } = render(<SiteNav {...PROPS} />, { container, hydrate: true });
    expect(onError).not.toHaveBeenCalled();
    unmount();
    container.remove();
  });

  it("an open group or menu closes on Escape, a link, and a press or a focus outside", async () => {
    const user = userEvent.setup();
    render(
      <>
        <SiteNav {...PROPS} />
        <button>outside</button>
      </>,
    );
    const outside = screen.getByRole("button", { name: "outside" });
    for (const details of document.querySelectorAll("details")) {
      const summary = details.querySelector("summary")!;
      const link = within(details).getByRole("link", { name: "Docs" });
      link.addEventListener("click", (event) => event.preventDefault());
      const open = () => {
        details.open = true;
        link.focus();
        expect(details.open).toBe(true);
      };
      open();
      await user.keyboard("{Escape}");
      expect(details.open).toBe(false);
      expect(summary).toHaveFocus();
      open();
      await user.click(link);
      expect(details.open).toBe(false);
      open();
      await user.click(outside);
      expect(details.open).toBe(false);
      open();
      outside.focus();
      expect(details.open).toBe(false);
    }
  });

  it("the menu names itself and its groups", () => {
    render(<SiteNav {...PROPS} />);
    expect(slot("menu-trigger")).toHaveAccessibleName("Open the menu");
    const docs = within(menu().getByRole("list", { name: "Resources" })).getByRole("link");
    expect(docs).toHaveAttribute("href", "/docs");
  });

  it("has no menu when there is nothing to put into it", () => {
    render(<SiteNav brand={{ name: "Harbourline" }} items={[]} />);
    expect(document.querySelector("details")).toBeNull();
  });
});
