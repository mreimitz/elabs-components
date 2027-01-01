import { expect, test } from "@playwright/test";

/**
 * The hero headline keeps its place when Inter arrives late. The font files are held back until
 * the page has painted with the stand-in, so the result does not depend on who wins the race.
 */
interface Shift {
  value: number;
  nodes: string[];
}

for (const mode of ["light", "dark"] as const) {
  test(`the headline does not move when the web font loads (${mode})`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript(() => {
      const shifts: Shift[] = [];
      (window as unknown as { __shifts: Shift[] }).__shifts = shifts;
      type Entry = PerformanceEntry & { value: number; sources: { node: Node | null }[] };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Entry[]) {
          shifts.push({
            value: entry.value,
            nodes: entry.sources.map(({ node }) =>
              node instanceof Element
                ? `${node.localName}#${node.id}`
                : `text in ${node?.parentElement?.localName}`,
            ),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let held = 0;
    await page.route("**/*.woff2", async (route) => {
      held += 1;
      await released;
      await route.continue();
    });

    // `load` would wait for the fonts this test is holding.
    await page.goto(`/?mode=${mode}`, { waitUntil: "domcontentloaded" });
    const title = page.locator("#hero-title");
    await expect(title).toBeVisible();
    await expect.poll(() => held).toBeGreaterThan(0);
    // Long enough to paint the stand-in and finish hydrating.
    await page.waitForTimeout(2_000);

    // Over CDP, because `page.screenshot()` waits for the fonts this test is holding.
    const cdp = await page.context().newCDPSession(page);
    const shoot = async (name: string) => {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      await testInfo.attach(name, { body: Buffer.from(data, "base64"), contentType: "image/png" });
    };
    const measure = () =>
      title.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].map((r) => [r.x, r.y, r.width].map(Math.round));
        const box = el.getBoundingClientRect();
        return { top: box.top, height: box.height, lines };
      });
    const interLoaded = () =>
      page.evaluate(() =>
        [...document.fonts].some(
          (f) => f.family.replace(/"/g, "") === "Inter" && f.status === "loaded",
        ),
      );
    expect(await interLoaded(), "Inter must still be on its way").toBe(false);
    const before = await measure();
    await shoot("stand-in.png");
    const sentinel = await page.evaluate(
      () => (window as unknown as { __shifts: Shift[] }).__shifts.length,
    );

    release();
    await expect.poll(interLoaded).toBe(true);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(500);
    const after = await measure();
    await shoot("inter.png");
    const shifts = await page.evaluate(
      (from) => (window as unknown as { __shifts: Shift[] }).__shifts.slice(from),
      sentinel,
    );
    const total = shifts.reduce((sum, s) => sum + s.value, 0);
    const detail = JSON.stringify({ before, after, total, shifts });
    testInfo.annotations.push({ type: "font-swap", description: detail });

    expect(after.lines.length, detail).toBe(before.lines.length);
    expect(after.top, detail).toBeCloseTo(before.top, 0);
    expect(after.height, detail).toBeCloseTo(before.height, 0);
    expect(total, detail).toBeLessThan(0.01);
  });
}
