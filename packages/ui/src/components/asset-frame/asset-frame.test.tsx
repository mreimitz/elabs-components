import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../locale-provider";
import { AssetFrame, type AssetFrameState } from "./asset-frame";

const STATES: AssetFrameState[] = ["ready", "loading", "unavailable", "not-permitted"];

const content = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('[data-slot="asset-frame-content"]')!;

describe("AssetFrame", () => {
  it.each(STATES)("is a figure named by its caption when %s", (state) => {
    render(<AssetFrame caption="Pass rate per run" state={state} source="Quality" />);
    expect(screen.getByRole("figure")).toHaveAccessibleName("Pass rate per run");
  });

  it("draws the content, source and revision note when ready", () => {
    const { container } = render(
      <AssetFrame caption="Pass rate" state="ready" source="Quality dashboard" asOf="Revision 12">
        <p>Asset body</p>
      </AssetFrame>,
    );
    expect(screen.getByText("Asset body")).toBeInTheDocument();
    expect(container.querySelector("figcaption")).toHaveTextContent(
      "Pass rateSource: Quality dashboardAs of Revision 12",
    );
    expect(container.querySelector('[role="img"]')).toBeNull();
  });

  it("exposes the content as one named image when alt is set", () => {
    render(
      <AssetFrame caption="Pass rate" state="ready" alt="Bar chart, all above 95%">
        <svg />
      </AssetFrame>,
    );
    expect(screen.getByRole("img")).toHaveAccessibleName("Bar chart, all above 95%");
  });

  it.each(["loading", "unavailable", "not-permitted", undefined, "stale"])(
    "never mounts the content or its alt text when state is %s",
    (state) => {
      const Asset = vi.fn(() => <p>Secret figures</p>);
      const { container } = render(
        <AssetFrame caption="Pass rate" state={state as AssetFrameState} alt="Secret description">
          <Asset />
        </AssetFrame>,
      );
      expect(Asset).not.toHaveBeenCalled();
      expect(container.innerHTML).not.toContain("Secret");
    },
  );

  it("withholds source and revision when not permitted, and only then", () => {
    const { container, rerender } = render(
      <AssetFrame caption="Pass rate" state="not-permitted" source="Board pack" asOf="Rev 3" />,
    );
    expect(container.innerHTML).not.toMatch(/Board pack|Rev 3/);
    expect(screen.getByRole("status")).toHaveTextContent("You don’t have access to this content");

    rerender(<AssetFrame caption="Pass rate" state="unavailable" source="Board pack" />);
    expect(screen.getByText(/Board pack/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("This content is unavailable");
  });

  it("keeps one live region mounted across states", () => {
    const { container, rerender } = render(<AssetFrame caption="Pass rate" state="loading" />);
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Loading…");
    expect(screen.getByRole("figure")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();

    rerender(<AssetFrame caption="Pass rate" state="ready" />);
    expect(screen.getByRole("status")).toBe(region);
    expect(region).toBeEmptyDOMElement();
    expect(screen.getByRole("figure")).not.toHaveAttribute("aria-busy");
  });

  it.each(STATES)("reserves the same box when %s", (state) => {
    const { container } = render(<AssetFrame caption="Pass rate" state={state} aspectRatio={2} />);
    expect(content(container).style.aspectRatio).toMatch(/^2( \/ 1)?$/);
  });

  it("lets content without a ratio take its own height", () => {
    const { container } = render(<AssetFrame caption="Findings" state="ready" />);
    expect(content(container).style.aspectRatio).toBe("");
  });

  it("renders the frame and the embed to static markup", () => {
    const html = renderToStaticMarkup(
      <AssetFrame caption="Pass rate" state="ready" aspectRatio={2} alt="Bars">
        <svg viewBox="0 0 2 1">
          <rect width="1" height="1" />
        </svg>
      </AssetFrame>,
    );
    expect(html).toMatch(/^<figure/);
    expect(html).toContain('<svg viewBox="0 0 2 1"><rect width="1" height="1"></rect></svg>');
    expect(html).toContain("Pass rate");
  });

  it("forwards ref, className and native attributes, and takes locale messages", () => {
    const ref = createRef<HTMLElement>();
    render(
      <LocaleProvider messages={{ "ui.assetFrame.unavailable": "Nicht verfügbar" }}>
        <AssetFrame ref={ref} id="a" className="mt-8" caption="Quote" state="unavailable" />
      </LocaleProvider>,
    );
    expect(ref.current).toBe(screen.getByRole("figure"));
    expect(ref.current).toHaveAttribute("id", "a");
    expect(ref.current).toHaveClass("mt-8");
    expect(screen.getByRole("status")).toHaveTextContent("Nicht verfügbar");
  });
});
