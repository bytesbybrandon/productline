import { test, expect } from "@playwright/test";
import { cramped, space } from "../e2e/spacing";
import { billing } from "../e2e-productline/helpers";
import { enc } from "./helpers";

for (const width of [1280, 390])
  test(`the app has room for a reader's own text spacing at ${width} px (#496)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`./#play=${enc(billing)}`);
    await expect(page.getByTestId("board")).toBeVisible();
    await space(page);
    expect(await cramped(page)).toEqual([]);
  });
