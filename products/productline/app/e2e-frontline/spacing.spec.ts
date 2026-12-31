import { test, expect, type Page } from "@playwright/test";
import { cramped, space } from "../e2e/spacing";

// #496: with a reader's own text spacing nothing is cut, and no heading lies over what stands under it.
for (const [name, address] of [["the landing page", "./"], ["the docs", "./docs/"], ["the app", "./app/?model=billing"]])
  for (const width of name === "the docs" ? [1280, 390, 320] : [1280, 390])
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

/** The landing page's words that end below what holds them: a stage that stays put, a sheet of film or a tile. */
const cut = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll(".say__foot, .ask form, .tile__why, .tile .sheet")].filter((el) => {
    for (let at = el.parentElement; at && !at.matches(".landing"); at = at.parentElement)
      if (at.matches(".peel, .wall__pin, .film--say, .tile") && el.getBoundingClientRect().bottom > at.getBoundingClientRect().bottom + 1) return true;
    return false;
  }).map((el) => `${el.className || el.tagName}: ${el.textContent!.trim().slice(0, 30)}`));
const staysPut = (page: Page) => page.locator(".peel").evaluate((el) => getComputedStyle(el).position === "sticky");
const LARGE = "html { font-size: 200% !important; }"; // the browser's own setting for larger text
const WIDE = "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }";

for (const [name, css] of [["wider text", WIDE], ["text of twice the size", LARGE]])
  for (const [width, height] of [[1280, 800], [1280, 672], [390, 844]])
    test(`the landing page cuts no words of ${name} at ${width} by ${height} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("./");
      await page.evaluate(() => document.fonts.ready);
      expect(await staysPut(page)).toBe(width === 1280);
      await page.addStyleTag({ content: css });
      await expect.poll(() => cut(page)).toEqual([]);
      expect(await staysPut(page)).toBe(false);
      await page.getByRole("button", { name: "Peel it back" }).click();
      await expect(page.locator(width === 390 ? ".easel" : "#ask-h")).toBeInViewport(); // on a phone the screen stands above the question
      await expect(page.locator(".film--say").first()).toHaveAttribute("inert");
    });

test("the stages stay put with normal text, also after wider text was there", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await expect(page.locator(".easel .gen--design")).toBeAttached();
  const style = await page.addStyleTag({ content: WIDE });
  await expect.poll(() => staysPut(page)).toBe(false);
  await style.evaluate((el) => (el as HTMLElement).remove());
  await expect.poll(() => staysPut(page)).toBe(true);
});

test("a reader keeps their place when the stages let go and when they stay put again", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await expect(page.locator(".easel .gen--design")).toBeAttached();
  for (const part of ["#ask-h", ".tile:nth-child(3)", ".last__go"]) {
    if (part === "#ask-h") await page.getByRole("button", { name: "Peel it back" }).click();
    else await page.locator(part).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(page.locator(".film--say").first()).toHaveAttribute("inert");
    await expect(page.locator(part)).toBeInViewport();
    const style = await page.addStyleTag({ content: WIDE });
    await expect.poll(() => staysPut(page)).toBe(false);
    await expect(page.locator(part)).toBeInViewport();
    await style.evaluate((el) => (el as HTMLElement).remove());
    await expect.poll(() => staysPut(page)).toBe(true);
    await expect(page.locator(part)).toBeInViewport();
  }
});

test("with wider text, scrolling through the page takes off every sheet of film", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  await page.addStyleTag({ content: WIDE });
  await expect.poll(() => staysPut(page)).toBe(false);
  for (let y = 0, end = await page.evaluate(() => document.documentElement.scrollHeight); y < end; y += 250) {
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(60);
  }
  await expect(page.locator(".last__go")).toContainText("Every gap in the tool library has an answer");
  await expect(page.locator(".film--say:not([inert])")).toHaveCount(0);
});
