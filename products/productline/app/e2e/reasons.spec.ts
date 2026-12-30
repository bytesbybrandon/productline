import { test, expect, type Page } from "@playwright/test";

// archline spec 015 B4: pressing the statement that Trace gives as the reason of a box shows its line in the Arch tab.
const LINE = "target 99.99%";
const text = (page: Page) => page.getByTestId("arch-text");
const selected = (page: Page) => text(page).evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd));
const reason = (page: Page) => page.getByTestId("reasons").getByRole("button", { name: LINE });

async function write(page: Page, arch: string) {
  await page.getByRole("tab", { name: "Arch", exact: true }).click();
  await text(page).fill(arch);
  await text(page).blur();
}
const trace = (page: Page) => page.getByTestId("node-list").getByRole("button", { name: /^Health Checks/ }).click();

test("with the keyboard, a line in Trace opens the Arch tab with that line selected, each time", async ({ page }) => {
  await page.goto("./app");
  await write(page, `arch 1\nstyle eda state microservices\n${LINE}\n`);
  await trace(page);
  await expect(page.getByTestId("reasons")).toContainText(`From ${LINE}, line 3.`);
  for (let i = 0; i < 2; i++) {
    await page.getByRole("tab", { name: "Load", exact: true }).click();
    await reason(page).focus();
    await page.keyboard.press("Enter");
    await expect(text(page)).toBeFocused();
    expect(await selected(page)).toBe(LINE);
  }
});

test("while the text holds an error, the reason stays and its line is no link", async ({ page }) => {
  await page.goto("./app");
  await write(page, `arch 1\nstyle eda state microservices\n${LINE}\n`);
  await trace(page);
  await expect(reason(page)).toBeVisible();
  await text(page).fill(`arch 1\nstyle eda state microservices\nnonsense\n${LINE}\n`);
  await text(page).blur();
  await expect(reason(page)).toHaveCount(0);
  await expect(page.getByTestId("reasons")).toContainText(LINE);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("a tap on the line in Trace closes that drawer and opens the text at the line", async ({ page }) => {
    await page.goto("./app");
    await page.getByRole("button", { name: "Show design panel" }).tap();
    await write(page, `arch 1\nstyle eda state microservices\n${LINE}\n`);
    await page.getByRole("button", { name: /^Close/ }).first().tap();
    await page.getByRole("button", { name: /Show (trace|inspector|details)/i }).first().tap();
    await trace(page);
    await reason(page).tap();
    await expect(page.getByTestId("reasons")).toBeHidden();
    await expect(text(page)).toBeInViewport();
    expect(await selected(page)).toBe(LINE);
  });
});
