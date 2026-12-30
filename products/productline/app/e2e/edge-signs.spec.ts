import { test, expect, type Page } from "@playwright/test";
import { settled } from "./settled";
import { signsLeaveNames } from "./signs-on-a-phone";

// Issue 516: a sign at each edge that has boxes out of view, with their number.
const sign = (page: Page, side: string) => page.getByTestId(`edge-sign-${side}`);
const scroller = (page: Page) => page.getByTestId("diagram-scroll");
const left = (page: Page) => scroller(page).evaluate((el) => el.scrollLeft);
const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

async function microservices(page: Page) {
  await page.goto("./app");
  await expect(page.getByTestId("diagram")).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 500) {
    await page.getByRole("button", { name: "Document menu" }).click();
    await page.getByRole("menuitemradio", { name: "Microservices" }).click();
  } else await page.getByRole("radio", { name: "Microservices" }).click();
  await settled(page);
}

test("with the keyboard a sign brings its boxes into view, and the focus stays on it", async ({ page }) => {
  await microservices(page);
  const right = sign(page, "right");
  await expect(right).toHaveAccessibleName(/^Show \d+ more box(es)? to the right$/);
  await expect(sign(page, "left")).toHaveCount(0);
  await right.focus();
  for (let i = 0; i < 9 && (await right.getAttribute("aria-disabled")) === null; i++) {
    const before = await left(page);
    await page.keyboard.press("Enter");
    await expect.poll(() => left(page)).toBeGreaterThan(before);
    await expect.poll(async () => { const a = await left(page); await page.waitForTimeout(100); return (await left(page)) - a; }).toBe(0);
    await expect(right).toBeFocused();
  }
  await expect(right).toHaveAccessibleName("No more boxes to the right");
  await expect(sign(page, "left")).toHaveAccessibleName(/to the left$/);
  await page.keyboard.press("Tab");
  await expect(right).toHaveCount(0);
});

test("with less motion the view moves at once, and a mouse press leaves the focus where it was", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await microservices(page);
  await page.getByRole("radio", { name: "Microservices" }).focus();
  const moved = await sign(page, "right").evaluate((el: HTMLElement) => {
    el.click();
    return document.querySelector("[data-testid=diagram-scroll]")!.scrollLeft;
  });
  expect(moved).toBeGreaterThan(0);
  await sign(page, "left").click();
  await expect(page.getByRole("radio", { name: "Microservices" })).toBeFocused();
});

test("the signs stay as they are while a box is dragged, and none is there when all is in view", async ({ page }) => {
  await microservices(page);
  const text = await sign(page, "right").textContent();
  const first = (await page.locator("[data-node-id]").first().boundingBox())!;
  await page.mouse.move(first.x + 20, first.y + 20);
  await page.mouse.down();
  await page.mouse.move(first.x + 20, first.y - 500, { steps: 5 });
  expect(await sign(page, "right").textContent()).toBe(text);
  await expect(sign(page, "above")).toHaveCount(0);
  await page.mouse.up();
  await page.getByRole("button", { name: /^Fit diagram/ }).click();
  await expect(page.locator("[data-testid^=edge-sign-]")).toHaveCount(0);
});

for (const [width, height] of [[1280, 800], [1024, 600]])
  test(`at ${width} by ${height} no sign lies over the legend, the minimap, the tools or another sign`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await microservices(page);
    const zoomIn = page.getByRole("button", { name: "Zoom in" });
    for (let i = 0; i < 9; i++) await zoomIn.click();
    await scroller(page).evaluate((el) => el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2));
    const signs = page.locator("[data-testid^=edge-sign-]");
    await expect.poll(() => signs.count()).toBeGreaterThan(1);
    const all = await signs.evaluateAll((els) => els.map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height }; }));
    const others = [await box(page, "edge-legend"), await box(page, "minimap"), (await page.locator(".canvas-tools").boundingBox())!];
    for (const [i, a] of all.entries()) for (const b of [...others, ...all.slice(i + 1)]) expect(apart(a, b), JSON.stringify([a, b])).toBe(true);
  });

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("the sign below stands above the tools, and a tap brings its boxes above them", async ({ page }) => {
    await microservices(page);
    // At first all of this small drawing is in view.
    await expect(page.locator("[data-testid^=edge-sign-]")).toHaveCount(0);
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Zoom in" }).tap();
    const below = sign(page, "below");
    const at = (await below.boundingBox())!, tools = (await page.locator(".canvas-tools").boundingBox())!;
    expect(at.y + at.height).toBeLessThanOrEqual(tools.y);
    for (let i = 0; i < 9 && (await below.count()); i++) {
      await below.tap();
      await page.waitForTimeout(700);
    }
    await expect(below).toHaveCount(0);
    await expect(sign(page, "above")).toBeVisible();
  });

  test("no sign hides a name that it could leave in view, is 32 px high and has 44 px to press", async ({ page }) => {
    await page.goto("./app");
    await page.getByRole("button", { name: "Show design panel" }).tap();
    await page.getByRole("button", { name: "Load", exact: true }).tap(); // twitter-pure
    await page.getByRole("button", { name: "Document menu" }).tap();
    await page.getByRole("menuitemradio", { name: "Microservices" }).tap();
    await expect(sign(page, "below")).toBeVisible();
    // The message about the loaded model stands above the sign (#552).
    await expect(page.getByText("Loaded twitter-pure", { exact: true })).toBeVisible();
    await signsLeaveNames(page);
  });
});
