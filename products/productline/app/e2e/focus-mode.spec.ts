import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// Two flaws of archline's drawing (#584).
test.beforeEach(async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.locator("input[type=file]").first().setInputFiles(fileURLToPath(new URL("../src/examples/rate-limiter.dsl", import.meta.url)));
  await page.getByRole("radio", { name: "Serverless" }).click();
  await expect(page.locator('[data-node-id$="/fn/makeRequest"]')).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`at ${width} px nothing covers the legend or a box in focus mode`, async ({ page }) => {
    if (width < 640) {
      await page.setViewportSize({ width, height: 844 });
      await page.reload(); // with the panels closed, as a phone opens it
      await page.getByRole("button", { name: "Document menu" }).click();
    }
    await page.getByRole(width < 640 ? "menuitem" : "button", { name: /^Focus mode/ }).click();
    const exit = (await page.getByRole("button", { name: /^Exit focus/ }).boundingBox())!;
    const title = (await page.getByText("rate-limiter", { exact: true }).last().locator("..").boundingBox())!;
    const legend = (await page.getByTestId("edge-legend").boundingBox())!;
    const tops = await page.locator(".al-node-box").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
    const bar = Math.max(exit.y + exit.height, title.y + title.height);
    expect(legend.y).toBeGreaterThanOrEqual(bar);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(bar);
  });
}

test("at a small zoom every label fits its pill, and no line runs into the count beside it", async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const tooWide = () => page.evaluate(() => {
    const rect = (el: Element, part: string) => el.querySelector(part)?.getBoundingClientRect();
    return [
      ...[...document.querySelectorAll(".al-edge-label")].filter((g) => rect(g, "text")!.width > rect(g, "rect")!.width),
      ...[...document.querySelectorAll(".al-node")].filter((g) => (rect(g, ".al-node-refs")?.left ?? Infinity) < rect(g, ".al-node-kind")!.right),
    ].map((g) => g.textContent);
  });
  for (let zoom = 100; zoom > 30; ) {
    await page.getByRole("button", { name: "Zoom out" }).click();
    const now = parseInt((await page.locator(".canvas-tools").innerText()).match(/\d+(?=%)/)![0]);
    expect(await tooWide(), `at ${now}%`).toEqual([]);
    if (now >= zoom) break;
    zoom = now;
  }
});
