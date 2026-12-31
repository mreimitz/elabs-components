// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import cliPackageJson from "../../../packages/cli/package.json";
import { SiteFooter } from "./site-footer";

// `/mcp` only answers MCP clients; a browser that opens it gets an empty 405 (#506).
test("Hosted MCP links to the setup steps and nothing links to the endpoint", () => {
  const { container, unmount } = render(<SiteFooter />);
  const link = screen.getByRole("link", { name: "Hosted MCP" });
  expect(link.getAttribute("href")).toBe("/start#connect");
  expect(container.querySelector('a[href="/mcp"]')).toBeNull();
  unmount();
});

// `aria-label` is ignored on a plain <span> (role `generic`), so the word has to be text (#511).
test("the version is named by its own text, not by a label on a generic element", () => {
  render(<SiteFooter />);
  const version = screen.getByText(`Version ${cliPackageJson.version}`);
  expect(version).toBeTruthy();
  expect(version.hasAttribute("aria-label")).toBe(false);
});
