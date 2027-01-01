// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ThemeProvider } from "@elabs-ai/components-tokens";
import cliPackageJson from "../../../packages/cli/package.json";
import { SiteShell } from "./blocks/app-shell/site-shell";
import { LATEST_RELEASE } from "../lib/releases";
import { VersionBadge } from "./version-badge";

const path = vi.hoisted(() => ({ current: "/start" }));
vi.mock("next/navigation", () => ({
  usePathname: () => path.current,
  useRouter: () => ({ push: () => {} }),
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const RELEASE = { version: cliPackageJson.version, date: LATEST_RELEASE.date };
const NAME = `Latest v${cliPackageJson.version}, release notes`;

test("the label says it is the latest version and opens the release notes", () => {
  const { unmount } = render(<VersionBadge version={cliPackageJson.version} />);
  const link = screen.getByRole("link", { name: NAME });
  expect(link.getAttribute("href")).toBe("/releases");
  // A page of this site opens in the same tab.
  expect(link.hasAttribute("target")).toBe(false);
  unmount();
});

// Two copies, one on screen: the rail's at desktop width, the top bar's where the rail is away.
test("the site frame shows the label beside the brand and, on a phone, in the top bar", () => {
  const { container } = render(
    <ThemeProvider>
      <SiteShell hosts={[]} routine="" release={RELEASE}>
        <p>Page</p>
      </SiteShell>
    </ThemeProvider>,
  );
  const brand = container.querySelector('[data-slot="sidebar-brand"]');
  expect(brand?.nextElementSibling?.getAttribute("data-slot")).toBe("version-badge");
  const inTopBar = container.querySelector('[data-slot="app-top-bar"] [data-slot="version-badge"]');
  expect(inTopBar?.className).toContain("md:hidden");
  expect(screen.getAllByRole("link", { name: NAME })).toHaveLength(2);
});

test("the layout hands the frame the version of the published packages", () => {
  const layout = readFileSync(join(__dirname, "../app/layout.tsx"), "utf8");
  expect(layout).toContain("version: cliPackageJson.version, date: LATEST_RELEASE.date");
});

test("the rail marks a new release until the release notes were opened", () => {
  const frame = (date: string) => (
    <ThemeProvider>
      <SiteShell hosts={[]} routine="" release={{ version: "9.9.9", date }}>
        <p>Page</p>
      </SiteShell>
    </ThemeProvider>
  );
  const item = (container: HTMLElement) =>
    [...container.querySelectorAll('a[href="/releases"]')].find(
      (link) => link.getAttribute("data-slot") !== "version-badge",
    )?.parentElement?.textContent;
  const today = new Date().toISOString().slice(0, 10);

  const fresh = render(frame(today));
  expect(item(fresh.container)).toBe("Release notesNew");
  fresh.unmount();

  const old = render(frame("2026-01-01"));
  expect(item(old.container)).toBe("Release notes");
  old.unmount();

  path.current = "/releases";
  render(frame(today)).unmount();
  path.current = "/start";
  const seen = render(frame(today));
  expect(item(seen.container)).toBe("Release notes");
});
