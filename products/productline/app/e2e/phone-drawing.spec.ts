import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "./settled";

// Spec 097: on a phone the drawing goes from the top down and fits the width, also when boxes have been moved (#461).
test.use({ hasTouch: true });

const boxes = (page: Page) => page.locator("[data-node-id] .al-node-box").evaluateAll((all) => all.map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height }; }));
const scroller = (page: Page) => page.getByTestId("diagram-scroll");
const sideways = (page: Page) => scroller(page).evaluate((el) => el.scrollWidth - el.clientWidth);

for (const width of [390, 320]) {
  test(`at ${width} px the drawing goes from the top down, fits the width, and nothing lies over its boxes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./app");
    await expect(page.getByTestId("diagram")).toBeVisible();
    await settled(page);
    const all = await boxes(page);
    expect(all).toHaveLength(3);
    for (const [i, box] of all.entries()) {
      expect(box.width).toBeGreaterThan(150);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (i) expect(box.y).toBeGreaterThan(all[i - 1].y + all[i - 1].height);
    }
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const legend = (await page.getByTestId("edge-legend").boundingBox())!, tools = (await page.locator(".canvas-tools").boundingBox())!;
    expect(all[0].y).toBeGreaterThanOrEqual(legend.y + legend.height);
    expect(all[2].y + all[2].height).toBeLessThanOrEqual(tools.y);
    expect(tools.x).toBeGreaterThanOrEqual(0);
    expect(tools.x + tools.width).toBeLessThanOrEqual(width);
  });
}

for (const width of [390, 320]) {
  test(`at ${width} px no label of an arrow is cut off at the side`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto("./app");
    await page.getByRole("tab", { name: "Model" }).click();
    await page.locator("input[type=file]").first().setInputFiles(fileURLToPath(new URL("../src/examples/rate-limiter.dsl", import.meta.url)));
    await page.getByRole("radio", { name: "Serverless" }).click();
    await expect(page.locator('[data-node-id$="/fn/makeRequest"]')).toBeVisible();
    await page.setViewportSize({ width, height: 844 });
    await page.reload(); // with the panels closed, as a phone opens it
    await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
    const labels = await page.locator(".al-edge-label rect").evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
    expect(labels).toHaveLength(20);
    for (const { left, right } of labels) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
    }
  });
}

test("on a phone no box can be moved, and nothing offers to", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app");
  const box = page.locator("[data-node-id]").first();
  await expect(box).toBeVisible();
  await settled(page);
  const before = await boxes(page);
  await expect(page.getByLabel("Snap")).toBeHidden();
  await expect(page.getByRole("button", { name: "Auto-layout" })).toBeHidden();
  await expect(page.getByTestId("diagram")).not.toHaveAttribute("aria-label", /arrow keys/);
  await box.focus();
  await page.keyboard.press("ArrowRight");
  const at = (await box.boundingBox())!;
  await page.mouse.move(at.x + 40, at.y + 20);
  await page.mouse.down();
  await page.mouse.move(at.x + 90, at.y + 90, { steps: 4 });
  await page.mouse.up();
  expect(await boxes(page)).toEqual(before);
  // A press still selects: with a mouse, as in a narrow window, and with the keyboard.
  await box.click();
  await expect(box).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-node-id]").nth(1).press("Enter");
  await expect(page.locator("[data-node-id]").nth(1)).toHaveAttribute("aria-pressed", "true");
});

test("a drawing with moved boxes goes from the top down on a phone, and a wider window has their places again", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto("./app");
  const places = () => page.locator("[data-node-id] .al-node-box").evaluateAll((all) => all.map((el) => [el.getAttribute("x"), el.getAttribute("y")]));
  const saved = () => page.evaluate(() => localStorage.getItem("archline.document"));
  const box = page.locator("[data-node-id]").first();
  await box.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await box.blur();
  await page.reload();
  await expect(box).toBeVisible();
  const [wide, document] = [await places(), await saved()];
  expect(document).toMatch(/"positions":\{"/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload(); // with the panels closed, as a phone opens it
  await expect(box).toBeVisible();
  await settled(page);
  const all = await boxes(page);
  for (const [i, { y }] of all.entries()) if (i) expect(y).toBeGreaterThan(all[i - 1].y + all[i - 1].height);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await expect(page.getByLabel("Snap")).toBeHidden();
  await expect(page.getByRole("button", { name: "Auto-layout" })).toBeHidden();
  await expect(page.getByTestId("diagram")).not.toHaveAttribute("aria-label", /arrow keys/);
  await box.focus();
  await page.keyboard.press("ArrowRight");
  expect(await boxes(page)).toEqual(all);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.reload();
  await expect.poll(places).toEqual(wide);
  expect(await saved()).toBe(document);
});
