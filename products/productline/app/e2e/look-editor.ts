// What frontline's and productline's suites share for the look's editor: moving a slider, and the editor on a phone.
import { expect, test, type Locator, type Page } from "@playwright/test";

export const title = (page: Page) => page.getByRole("heading", { name: "tokens.json" });

/** Moves the held slider to a value. Browsers draw the knob in different sizes, so the last pixels are found by looking. */
export async function slide(page: Page, slider: Locator, to: number) {
  const at = (await slider.boundingBox())!;
  const [min, max] = await slider.evaluate((el: HTMLInputElement) => [Number(el.min), Number(el.max)]);
  let x = at.x + 8 + ((at.width - 16) * (to - min)) / (max - min);
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(x, at.y + at.height / 2, { steps: 4 });
    const now = Number(await slider.inputValue());
    if (now === to) return;
    x += Math.sign(to - now);
  }
  throw new Error(`the slider did not reach ${to}`);
}
export async function grab(page: Page, slider: Locator, to: number) {
  await slider.scrollIntoViewIfNeeded();
  const at = (await slider.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await slide(page, slider, to);
}

const top = (at: Locator) => at.evaluate((el) => Math.round(el.getBoundingClientRect().top));

export function phoneEditor(open: (page: Page) => Promise<unknown>, press: string) {
  for (const [width, height] of [[390, 844], [320, 640]])
    test(`at ${width} px the look's editor is the lower half, under the screen that it changes`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await page.getByRole("button", { name: press }).click();
      await expect(title(page)).toBeFocused();
      const pane = page.locator(".tokens-pane");
      const screen = page.locator(".board .gen").first();
      expect(await top(pane)).toBe(height / 2);
      expect(await top(screen)).toBeGreaterThanOrEqual(0);
      expect(await top(screen)).toBeLessThan(height / 4);
      const small = page.getByRole("slider", { name: "Text sizes, small", exact: true });
      const done = page.getByRole("button", { name: "Done" });
      const undo = page.getByRole("button", { name: "Undo changes" });
      await grab(page, small, 1.2);
      await page.mouse.up();
      // Letting go moves nothing: the slider, the screen and the two buttons are where they were.
      for (const at of [small, done, undo]) await expect(at).toBeInViewport({ ratio: 1 });
      expect(await top(screen)).toBeLessThan(height / 4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      // Typing takes the whole window, and one press on a button there is enough.
      const text = page.getByLabel("The whole file");
      await text.click();
      expect(await top(pane)).toBe(0);
      expect(await top(text)).toBeLessThan(height / 2);
      await undo.click();
      await expect(undo).toBeDisabled();
      await expect(title(page)).toBeFocused();
      expect(await top(pane)).toBe(height / 2);
      await text.click();
      await done.click();
      await expect(pane).toHaveCount(0);
      await expect(page.getByRole("button", { name: press })).toBeFocused();
    });

  test("the whole file is reached with Tab from the editor's top, and typed into", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: press }).click();
    await expect(title(page)).toBeFocused();
    const text = page.getByLabel("The whole file");
    const reached = () => text.evaluate((el) => el === document.activeElement);
    // Two buttons, eleven colors, seven sliders and a link stand before it.
    for (let i = 0; i < 25 && !(await reached()); i++) await page.keyboard.press("Tab");
    await expect(text).toBeFocused();
    const was = await text.inputValue();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" ");
    await expect(text).toHaveValue(`${was} `);
  });

  test("on a phone held sideways the look's editor stands under the screens, as on a page", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page);
    await page.getByRole("button", { name: press }).click();
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toBeInViewport();
    expect(await page.locator(".tokens-pane").evaluate((el) => getComputedStyle(el).position)).toBe("static");
  });
}
