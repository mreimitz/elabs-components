// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ThemeProvider } from "@elabs-ai/components-tokens";
import cliPackageJson from "../../../packages/cli/package.json";
import { SiteShell } from "./blocks/app-shell/site-shell";
import { VersionBadge } from "./version-badge";

vi.mock("next/navigation", () => ({
  usePathname: () => "/start",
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

const NAME = `Latest v${cliPackageJson.version}, release notes`;

test("the label says it is the latest version and opens the release notes", () => {
  const { unmount } = render(<VersionBadge version={cliPackageJson.version} />);
  const link = screen.getByRole("link", { name: NAME });
  expect(link.getAttribute("href")).toBe("https://github.com/mreimitz/elabs-components/releases");
  unmount();
});

// Two copies, one on screen: the rail's at desktop width, the top bar's where the rail is away.
test("the site frame shows the label beside the brand and, on a phone, in the top bar", () => {
  const { container } = render(
    <ThemeProvider>
      <SiteShell hosts={[]} routine="" version={cliPackageJson.version}>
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
  expect(layout).toContain("version={cliPackageJson.version}");
});
