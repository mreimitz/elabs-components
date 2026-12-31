import { expect, test, type Page } from "@playwright/test";

/**
 * Issue 539: React Flow's stylesheet loads with a canvas, and before that canvas renders. Counted
 * by `.react-flow__renderer`, which only that stylesheet styles — the flow package's own Tailwind
 * utilities may name other React Flow classes.
 */
const flowRules = (page: Page) =>
  page.evaluate(
    () =>
      [...document.styleSheets].flatMap((sheet) =>
        [...sheet.cssRules].filter((rule) => rule.cssText.includes(".react-flow__renderer")),
      ).length,
  );

test("the home page's stylesheets carry no React Flow rules", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  expect(await flowRules(page)).toBe(0);
});

test("a flow canvas is styled the moment its nodes appear", async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      const node = document.querySelector(".react-flow__node");
      if (!node) return;
      document.documentElement.dataset.firstNodePosition = getComputedStyle(node).position;
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  // Hold every stylesheet back, so a canvas that did not wait for its own would be caught.
  await page.route(/\.css(\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.goto("/blocks/process-and-flow-flow-canvas", { waitUntil: "load" });
  await expect(page.locator("html")).toHaveAttribute("data-first-node-position", "absolute", {
    timeout: 30_000,
  });
  expect(await flowRules(page)).toBeGreaterThan(0);
});
