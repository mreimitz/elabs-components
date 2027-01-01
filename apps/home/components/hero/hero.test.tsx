// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import cliPackageJson from "../../../../packages/cli/package.json";
import { SiteFooter } from "../site-footer";
import { Hero } from "./hero";

// The fact said "On npm" with no version while the footer printed one (#498).
test("the npm fact names the version the footer prints", () => {
  render(
    <>
      <Hero />
      <SiteFooter />
    </>,
  );
  const facts = screen.getByLabelText("Facts about the library");
  const link = within(facts).getByRole("link", { name: `On npm v${cliPackageJson.version}` });
  expect(link.getAttribute("href")).toBe("https://www.npmjs.com/org/elabs-ai");
  expect(screen.getByText(`Version ${cliPackageJson.version}`)).toBeTruthy();
});

// The fact links to every published package, so one number is only true while they all share it.
test("every published package has the version the npm fact shows", () => {
  const root = join(__dirname, "../../../../packages");
  const published = readdirSync(root)
    .map((dir) => JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")))
    .filter((pkg) => !pkg.private);
  expect(published.length).toBeGreaterThan(1);
  expect(published.filter((pkg) => pkg.version !== cliPackageJson.version)).toEqual([]);
});

test("the line above the headline names the newest release and opens the release notes", () => {
  const { container } = render(<Hero />);
  const link = container.querySelector('[data-slot="hero-release"]');
  expect(link?.getAttribute("href")).toBe("/releases");
  expect(link?.textContent).toContain(cliPackageJson.version);
  expect(link?.hasAttribute("target")).toBe(false);
});
