import { test, expect } from "@playwright/test";
import { cramped, space } from "../e2e/spacing";

// #496: with a reader's own text spacing nothing is cut, and no heading lies over what stands under it.
for (const [name, address] of [["the landing page", "./"], ["the docs", "./docs/"], ["the app", "./app/?model=billing"]])
  for (const width of [1280, 390])
    test(`on ${name}, there is room for wider text at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(address);
      await expect(page.getByRole("heading").first()).toBeVisible();
      expect(await cramped(page)).toEqual([]);
      await space(page);
      expect(await cramped(page)).toEqual([]);
    });

test("the headline keeps its size with normal spacing, and leaves the paragraph free with wider text", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto("./");
  const line = page.locator("h1.shout span").first();
  const size = (selector: string) => page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size("h1.shout span")).toBe(await size("h1.shout"));
  await expect(line).toBeVisible();
  await space(page);
  const [head, words] = [await page.locator("h1.shout").boundingBox(), await page.locator(".say__foot p").boundingBox()];
  expect(head!.y + head!.height).toBeLessThan(words!.y);
});

test("the page's title is its first heading", async ({ page }) => {
  await page.goto("./");
  const levels = await page.getByRole("heading").evaluateAll((all) => all.map((h) => h.tagName));
  expect(levels[0]).toBe("H1");
  expect(levels.filter((l) => l === "H1")).toHaveLength(1);
});
