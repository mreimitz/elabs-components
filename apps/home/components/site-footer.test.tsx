// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import cliPackageJson from "../../../packages/cli/package.json";
import { catalogCopy, shellCopy } from "../content/copy";
import { startCopy } from "../content/start-copy";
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

// Search results cut a description at about 155 characters (#507). The layout is read as text, so
// the test follows whichever copy string its meta, Open Graph and Twitter descriptions name.
test("the site and index page descriptions fit in a search result", () => {
  const layout = readFileSync(join(__dirname, "../app/layout.tsx"), "utf8");
  const used = [...layout.matchAll(/description: shellCopy\.(\w+)/g)].map((m) => m[1]);
  expect(used).toHaveLength(3);
  const descriptions = [
    ...used.map((key) => String(shellCopy[key as keyof typeof shellCopy])),
    ...Object.values(catalogCopy.sectionMetaDescription),
    startCopy.metaDescription,
  ];
  expect(descriptions.filter((text) => text.length > 155)).toEqual([]);
});

test("Release notes opens this site's page in the same tab", () => {
  const { container } = render(<SiteFooter />);
  const link = container.querySelector('a[href="/releases"]');
  expect(link?.textContent).toBe("Release notes");
  expect(link?.hasAttribute("target")).toBe(false);
});
