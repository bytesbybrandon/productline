import { test, expect, type Page } from "@playwright/test";

const NAMES = ["Model", "Arch", "Load", "Services", "Data"];
const list = (page: Page) => page.getByRole("complementary", { name: "Model and design" }).getByRole("tablist");
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

/** Opens the workspace with its left panel, which waits behind a button below 1024 px. */
async function open(page: Page, width: number, height = 844) {
  await page.setViewportSize({ width, height });
  await page.goto("./app");
  await expect(page.getByTestId("diagram")).toBeVisible();
  if (width < 1024) await page.getByRole("button", { name: "Show design panel" }).click();
  await expect(list(page)).toBeVisible();
  // The panel slides in.
  await page.getByRole("complementary", { name: "Model and design" }).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
}

const boxes = (page: Page) =>
  list(page).evaluate((e) => {
    const box = (x: Element) => x.getBoundingClientRect().toJSON() as DOMRect;
    const close = e.closest("aside")!.querySelector('button[aria-label^="Close"]')!;
    return { list: box(e), tabs: [...e.children].map(box), content: box(e.nextElementSibling!), close: box(close), panel: box(e.closest("aside")!), cut: [...e.children].some((t) => t.scrollWidth > t.clientWidth) };
  });
const apart = (a: DOMRect, b: DOMRect) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

for (const width of [1280, 800])
  test(`at ${width} px the design panel's tabs are a bar beside the content`, async ({ page }) => {
    await open(page, width);
    const { list: bar, tabs, content, close, panel, cut } = await boxes(page);
    expect(tabs.map((t) => t.left)).toEqual(tabs.map(() => tabs[0].left));
    expect([bar.top, bar.bottom, bar.right]).toEqual([panel.top, panel.bottom, content.left]);
    expect(cut).toBe(false);
    if (width < 1024) expect([content, ...tabs].every((b) => apart(b, close))).toBe(true);
    await expect(list(page)).toHaveAttribute("aria-orientation", "vertical");
    await tab(page, "Model").press("ArrowRight");
    await expect(tab(page, "Model")).toBeFocused();
    await tab(page, "Model").press("ArrowDown");
    await expect(tab(page, "Arch")).toBeFocused();
    await expect(tab(page, "Arch")).toHaveAttribute("aria-selected", "true");
  });

for (const width of [390, 320])
  test(`at ${width} px they are one row of words beside the close button`, async ({ page }) => {
    await open(page, width);
    const { tabs, content, close, panel, cut } = await boxes(page);
    expect(tabs.map((t) => t.top)).toEqual(tabs.map(() => tabs[0].top));
    expect(tabs.every((t) => t.width >= 24 && t.height >= 24 && t.left >= panel.left && t.right <= panel.right)).toBe(true);
    expect([content, ...tabs].every((b) => apart(b, close))).toBe(true);
    expect(cut).toBe(false);
    await expect(list(page).locator("svg").filter({ visible: true })).toHaveCount(0);
    await expect(list(page)).toHaveAttribute("aria-orientation", "horizontal");
    await tab(page, "Model").press("ArrowDown");
    await expect(tab(page, "Model")).toBeFocused();
    await tab(page, "Model").press("ArrowRight");
    await expect(tab(page, "Arch")).toBeFocused();
  });

test("in a low window every tab of the bar can be reached", async ({ page }) => {
  for (const height of [500, 260]) {
    await open(page, 1280, height);
    for (const name of NAMES) {
      await tab(page, name).click();
      await expect(tab(page, name)).toBeInViewport({ ratio: 1 });
    }
  }
});

test("the open tab, its text and the caret stay when the width crosses 768 px", async ({ page }) => {
  await open(page, 800);
  await tab(page, "Arch").click();
  const text = page.getByTestId("arch-text");
  await text.fill("arch 1\nnot a statement");
  for (const [width, way] of [[700, "horizontal"], [800, "vertical"]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await expect(list(page)).toHaveAttribute("aria-orientation", way);
    await expect(tab(page, "Arch")).toHaveAttribute("aria-selected", "true");
    await expect(text).toHaveValue("arch 1\nnot a statement");
    await expect(text).toBeFocused();
  }
});

test("the picker of examples keeps its name beside the bar", async ({ page }) => {
  for (const width of [1280, 320]) {
    await open(page, width);
    const name = page.getByTestId("example-select").locator("span").first();
    expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
});
