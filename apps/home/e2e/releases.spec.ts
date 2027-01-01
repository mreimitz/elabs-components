import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { THEME_FAMILIES, selectTheme, settle } from "./helpers";

test.use({ contextOptions: { reducedMotion: "reduce" } });

async function open(page: Page) {
  await page.goto("/releases");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

for (const mode of ["light", "dark"] as const) {
  test(`${mode}: no accessibility violations, closed or with every fold open`, async ({ page }) => {
    await open(page);
    await selectTheme(page, THEME_FAMILIES.find((family) => family.slug === "default")!, mode);
    for (const all of [false, true]) {
      if (all)
        await page.evaluate(() =>
          document.querySelectorAll("main details").forEach((el) => el.setAttribute("open", "")),
        );
      await settle(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    }
  });
}

test("a change and the rest of a release open from the keyboard, with a visible ring", async ({
  page,
}) => {
  await open(page);
  const latest = page.locator("article").nth(1);
  for (const fold of [
    latest.locator("li > details").first(),
    latest.locator("details").filter({ has: page.getByText(/^Show \d+ more$/) }),
  ]) {
    const summary = fold.locator("> summary");
    await summary.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(summary).toBeFocused();
    await expect(summary).not.toHaveCSS("box-shadow", "none");
    await page.keyboard.press("Enter");
    await expect(fold).toHaveAttribute("open", "");
  }
});

test("a link to one version lands on it, and nothing is wider than a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/releases#v6.2.0");
  await expect(page.locator('[id="v6.2.0"] h2')).toBeInViewport();
  await page.evaluate(() =>
    document.querySelectorAll("main details").forEach((el) => el.setAttribute("open", "")),
  );
  const port = page.locator('[data-slot="app-shell-content"]');
  expect(await port.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
