import { test, expect, type Page } from "@playwright/test";

// Spec 097: what a phone sees first in frontline is a screen of the model, under a header of two rows and one row of tabs.
const SMALLEST = 40;
const inside = async (page: Page, width: number) => {
  for (const el of await page.locator(".top :is(button, a, label, select):visible").all()) {
    const box = (await el.boundingBox())!, name = (await el.textContent()) ?? "";
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(width);
  }
};

for (const width of [390, 320]) {
  test(`at ${width} px the first screen starts in the upper half, under two rows of controls and one of tabs`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./app/?model=billing");
    await expect(page.locator(".thumb").first()).toBeVisible();
    expect((await page.locator(".thumb").first().boundingBox())!.y).toBeLessThan(844 / 2);
    expect((await page.locator(".top").boundingBox())!.height).toBeLessThan(130);
    await inside(page, width);
    for (const el of await page.locator(".top > button, .top .models__button, #play").all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(SMALLEST);
    const rows = await page.locator(".tabs button").evaluateAll((all) => new Set(all.map((el) => Math.round(el.getBoundingClientRect().y))).size);
    expect(rows).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // The flow's name leaves the button on a phone, and stays in what it is called.
    await page.goto("./app/?model=tool-library");
    await expect(page.locator("#play")).toHaveAccessibleName(/^Play \S/);
  });

  test(`at ${width} px the header keeps its two rows wherever the model's button stands in it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./app/?model=billing");
    await expect(page.locator(".thumb").first()).toBeVisible();
    // As the first thing in the header, an icon.
    await page.locator('.top > [aria-controls="model-pane"]').evaluate((el) => { el.textContent = ""; el.style.width = "2.5rem"; el.parentElement!.prepend(el); });
    expect((await page.locator(".top").boundingBox())!.height).toBeLessThan(130);
    await inside(page, width);
    const y = (what: string) => page.locator(what).evaluate((el) => el.getBoundingClientRect().y);
    expect(Math.abs((await y('.top > [aria-controls="model-pane"]')) - (await y(".models__button")))).toBeLessThan(4);
  });
}

test("on a phone the chosen tab is in the row, and one reached with the keyboard too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app/?model=billing");
  const last = page.locator(".tabs button").last(), first = page.locator(".tabs button").first();
  await expect(last).not.toBeInViewport({ ratio: 1 });
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.goto("./app/?model=billing&screen=OverdueInvoicesScreen");
  await expect(page.locator(".tabs [aria-pressed=true]")).toContainText("OverdueInvoicesScreen");
  await expect(page.locator(".tabs [aria-pressed=true]")).toBeInViewport({ ratio: 1 });
  await first.focus();
  for (const tab of await page.locator(".tabs button").all()) {
    await expect(tab).toBeFocused();
    await expect(tab).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Tab");
  }
});
