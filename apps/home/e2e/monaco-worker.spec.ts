import { expect, test, type Page } from "@playwright/test";

// Issue 575: without a `MonacoEnvironment` Monaco runs its language services on the main thread
// and says so in the console. Every page that mounts the editor must start real workers.
const FALLBACK = /MonacoEnvironment|Could not create web worker/;

function watch(page: Page) {
  const seen = { fallback: [] as string[], errors: [] as string[], workers: [] as string[] };
  page.on("console", (message) => {
    if (FALLBACK.test(message.text())) seen.fallback.push(message.text());
  });
  page.on("pageerror", (error) => seen.errors.push(error.message));
  page.on("worker", (worker) => seen.workers.push(worker.url()));
  return seen;
}

test("#emit-ui: Monaco's JSON service runs in a worker", async ({ page }) => {
  const seen = watch(page);
  await page.goto("/agents", { waitUntil: "load" });
  const section = page.locator("#emit-ui");
  await section.scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute("data-editor", "monaco", { timeout: 30_000 });

  // Invalid JSON is only marked when the JSON worker answered.
  await section.locator(".monaco-editor .view-lines").click();
  await page.keyboard.type("oops");
  await expect(section.locator(".squiggly-error").first()).toBeVisible({ timeout: 20_000 });

  expect(seen.workers.length).toBeGreaterThan(0);
  expect(seen.fallback).toEqual([]);
  expect(seen.errors).toEqual([]);
});

for (const [name, path] of [
  ["code workspace block", "/blocks/ai-and-terminal-code-workspace"],
  ["developer platform template", "/templates/developer-platform"],
] as const) {
  test(`the ${name} runs Monaco in a worker`, async ({ page }) => {
    const seen = watch(page);
    await page.goto(path, { waitUntil: "load" });
    const line = page.locator(".monaco-editor .view-line").first();
    await expect(line).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => seen.workers.length, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(seen.fallback).toEqual([]);
    expect(seen.errors).toEqual([]);
  });
}
