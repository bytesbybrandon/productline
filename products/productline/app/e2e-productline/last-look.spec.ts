import { expect, test, type Page } from "@playwright/test";
import { addArchitecture, billing, board, modelText, nodes, record, seed } from "./helpers";

// What the last look before the release found, each at the widths where it showed.

const toSide = (page: Page, name: string) => page.getByTestId("side-switch").getByRole("button", { name });
const panel = (page: Page) => page.getByRole("complementary", { name: "Model and design" });

for (const width of [390, 320]) {
  test.describe(`on a phone of ${width} px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 640 }, isMobile: true, hasTouch: true });

    test("Add Architecture shows the drawing, and the text panel stays as the person leaves it", async ({ page }) => {
      await page.goto("./");
      await modelText(page).fill(billing);
      await addArchitecture(page).tap();
      // A real press, which fails when something lies over the part.
      await nodes(page).first().tap();
      await expect(panel(page)).toHaveCount(0);
      await page.getByRole("button", { name: "Show design panel" }).tap();
      await expect(modelText(page)).toBeVisible();
      await toSide(page, "Model").tap();
      await expect(board(page)).toBeVisible();
      await toSide(page, "Architecture").tap();
      await expect(panel(page)).toBeVisible();
      await page.getByRole("button", { name: "Close Model and design" }).tap();
      await toSide(page, "Model").tap();
      await toSide(page, "Architecture").tap();
      await expect(nodes(page).first()).toBeVisible();
      await expect(panel(page)).toHaveCount(0);
      // Its text is what this press asks for.
      await toSide(page, "Model").tap();
      await page.getByRole("button", { name: /\.arch$/ }).tap();
      await expect(page.getByTestId("arch-text")).toBeVisible();
    });

    test("after a delete the message leaves the start buttons free", async ({ page }) => {
      await seed(page, [record("a", billing)], "#project=a");
      await expect(board(page)).toBeVisible();
      await page.getByTestId("projects-menu").tap();
      await page.getByRole("menuitem", { name: "Delete a" }).tap();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).tap();
      const message = page.locator("[data-sonner-toast]").filter({ hasText: "a deleted." });
      await expect(message).toBeInViewport({ ratio: 1 });
      for (const name of ["Use these lines", "Open the billing example"]) {
        const button = page.getByRole("button", { name });
        await expect.poll(async () => (await button.boundingBox())!.y - (await message.boundingBox())!.y - (await message.boundingBox())!.height).toBeGreaterThan(0);
      }
      await addArchitecture(page).tap({ trial: true, timeout: 2000 });
      await page.screenshot({ path: `test-results-productline/after-delete-${width}.png` });
      await page.getByRole("button", { name: "Use these lines" }).tap({ timeout: 2000 });
      await expect(message).toBeVisible();
      await expect(modelText(page)).toHaveValue(/placeOrder/);
    });
  });
}

test("the docs' logo leads to the landing page at every width", async ({ page }) => {
  for (const width of [320, 390, 899, 900, 1199, 1200, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("../docs/");
    await page.getByRole("banner").getByRole("link", { name: "productline", exact: true }).click({ timeout: 3000 });
    await expect(page, `${width} px`).toHaveURL(/\/productline\/$/);
  }
});
