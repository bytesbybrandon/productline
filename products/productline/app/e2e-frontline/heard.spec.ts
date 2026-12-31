import { test, expect, type Page } from "@playwright/test";
import { listen } from "../e2e/said";

// #496: a pressed gap says what it opened, a tab's name has its words apart, and full screen gives the focus back.
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await expect(page.locator("#cover-h")).toHaveText("5 gaps");
});

test("a pressed gap says its screen, its state and the lines it marks; the lines only while the model is shown", async ({ page }) => {
  const said = await listen(page);
  const gap = page.locator("li.gap").filter({ hasText: "LOAN_LIMIT has no message" }).locator(".find");
  await gap.press("Enter");
  await expect.poll(said).toEqual([expect.stringMatching(/^ToolPage, state: LOAN_LIMIT\. Lines? .+ marked in the text\.$/)]);
  await button(page, "All screens").click();
  await button(page, "Hide model").click();
  await said();
  await gap.press("Enter");
  await expect.poll(said).toEqual(["ToolPage, state: LOAN_LIMIT."]);
});

test("a tab's name says how many gaps in words of their own", async ({ page }) => {
  for (const name of ["ToolPage 1 gap", "All screens"]) await expect(page.locator(".tabs").getByRole("button", { name, exact: true })).toHaveCount(1);
});

test("full screen gives the focus back to its button, by key and by button", async ({ page }) => {
  await page.locator(".tabs").getByRole("button", { name: /^ToolPage/ }).click();
  for (const key of ["Escape", "Enter"]) {
    await button(page, "Full screen").press("Enter");
    await expect(button(page, "Exit full screen")).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.locator(".is-full")).toHaveCount(0);
    await expect(button(page, "Full screen")).toBeFocused();
  }
});
