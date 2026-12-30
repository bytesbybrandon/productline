import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "./settled";

// Spec 097: on a phone the drawing goes from the top down and fits the width, unless boxes have been moved.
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

test("a drawing with a moved box keeps its direction on a phone, and Auto-layout turns it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto("./app");
  const box = page.locator("[data-node-id]").first();
  await box.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload(); // with the panels closed, as a phone opens it
  await expect.poll(() => sideways(page)).toBeGreaterThan(0);
  const [first, second] = await boxes(page);
  expect(second.x).toBeGreaterThan(first.x + first.width);
  await expect(page.getByTestId("diagram")).toHaveAttribute("aria-label", /arrow keys/);
  // Its boxes can still be moved: hold one, then drag.
  await settled(page);
  const at = (await box.boundingBox())!, cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", dy: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at.x + 30, y: at.y + 20 + dy }] });
  await touch("touchStart", 0);
  await expect(box).toHaveClass(/is-dragging/);
  await touch("touchMove", 60);
  await touch("touchEnd", 0);
  await expect(box).not.toHaveClass(/is-dragging/);
  const [moved, next] = await boxes(page);
  expect(moved.y - next.y).toBeGreaterThan(first.y - second.y + 40); // from the next box: the drawing centres itself again
  await page.getByRole("button", { name: "Auto-layout" }).click();
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  const turned = await boxes(page);
  expect(turned[1].y).toBeGreaterThan(turned[0].y + turned[0].height);
});
