import { expect, test } from "@playwright/test";

/**
 * The "Connect" cards on `/start` ran off the right edge of a phone: their grid named no column
 * below `lg`, so the implicit column grew to the longest one-line command. The app shell clips
 * what sticks out, so the document's scroll width stays 390 — each section has to be measured.
 */
test("/start: no section is wider than a 390px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  for (const id of ["connect", "routes", "wiring"]) {
    const { content, box } = await page
      .locator(`#${id}`)
      .evaluate((el) => ({ content: el.scrollWidth, box: el.clientWidth }));
    expect(box, `#${id} box`).toBeLessThanOrEqual(390);
    expect(content, `#${id} content`).toBeLessThanOrEqual(box);
  }
});
