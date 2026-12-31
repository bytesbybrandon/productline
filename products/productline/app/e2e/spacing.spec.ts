import { test, expect } from "@playwright/test";
import { cramped, space } from "./spacing";

// #496: with a reader's own text spacing nothing on archline's pages is cut or runs off the window.
for (const [name, address] of [["the landing page", "./"], ["the docs", "./docs/loads"], ["the app", "./app"]])
  for (const width of [1280, 390])
    test(`on ${name}, there is room for wider text at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(address);
      await expect(page.getByRole(name === "the app" ? "button" : "heading").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await cramped(page)).toEqual([]);
      await space(page);
      expect(await cramped(page)).toEqual([]);
    });

test("the slider in the sentence stays off the words under it, with wider text too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const slider = page.getByRole("slider", { name: "Requests a second" });
  await expect(slider).toBeVisible();
  // The knob is 24 px high with its ring, in the middle of the slider.
  const gap = () => slider.evaluate((el) => {
    const { left, right, top, height } = el.getBoundingClientRect();
    const words = [...el.closest(".al-sentence")!.childNodes].find((n) => n.textContent!.includes("requests a second"))!;
    const range = document.createRange();
    range.selectNodeContents(words);
    const under = [...range.getClientRects()].filter((r) => r.left < right && r.right > left);
    if (!under.length) throw new Error("no words under the slider");
    return Math.min(...under.map((r) => r.top)) - (top + height / 2 + 12);
  });
  await space(page);
  expect(await gap()).toBeGreaterThan(0);
});
