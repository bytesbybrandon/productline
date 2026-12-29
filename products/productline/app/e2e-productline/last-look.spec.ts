import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import { addArchitecture, billing, board, box, details, modelText, nodes, part, record, seed } from "./helpers";

const { site } = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));

// What the last look before the release found, each at the widths where it showed.

const toSide = (page: Page, name: string) => page.getByTestId("side-switch").getByRole("button", { name });
const ON = { project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH }, screens: { on: true } } };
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

    test("the open Details are whole on every side, and no box of their own hides a part", async ({ page }) => {
      await seed(page, [record("a", billing, ON)], "#project=a");
      await box(page, "cmd:openInvoice").tap();
      await details(page).tap();
      for (const name of ["Model", "Architecture", "Screens"]) {
        if (name !== "Model") await toSide(page, name).tap();
        const drawing = name === "Model" ? board(page) : name === "Architecture" ? page.getByTestId("diagram") : page.locator("#stage");
        await expect(drawing).toBeVisible();
        await expect(part(page, "screens")).toContainText("On InvoicesPage");
        expect((await drawing.boundingBox())!.height, name).toBeGreaterThan(100);
        const cut = await page.locator(".sp-parts").evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(cut, name).toBeLessThanOrEqual(1);
        await page.screenshot({ path: `test-results-productline/details-${name}-${width}.png` });
        const hide = page.getByRole("button", { name: "Hide from project: Screens" });
        await hide.scrollIntoViewIfNeeded();
        await expect(hide).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: `test-results-productline/details-${name}-${width}-end.png` });
        await hide.tap({ trial: true, timeout: 2000 });
      }
    });
  });
}

test("the docs' logo leads to the landing page at every width", async ({ page }) => {
  for (const width of [320, 390, 899, 900, 1199, 1200, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("../docs/");
    await page.getByRole("banner").getByRole("link", { name: "productline", exact: true }).click({ timeout: 3000 });
    await expect(page, `${width} px`).toHaveURL(new URL(site, page.url()).href);
  }
});

test("Screens opened on a text with an error shows the last screens that worked, with the reason, and none after a reload", async ({ page }) => {
  await seed(page, [record("a", billing, ON)], "#project=a");
  await expect(board(page)).toBeVisible();
  // Screens was not open yet: any side's last good text will do.
  await modelText(page).fill(`${billing}\nCustomer -> payOrder(\n`);
  await expect(page.getByTestId("board-status")).toContainText("Behind");
  await toSide(page, "Screens").click();
  await expect(page.locator(".tabs")).toContainText("InvoicesPage");
  await expect(page.locator(".say")).toContainText("The screens are from the last version that parsed.");
  await expect(page.locator("#stage .blank")).toHaveCount(0);
  await expect(page.locator("#play")).toHaveAttribute("aria-disabled", "true");
  await page.screenshot({ path: "test-results-productline/screens-after-mistake.png" });
  await page.reload();
  await expect(page.locator(".blank")).toContainText("There are no screens to show.");
  await modelText(page).fill(billing);
  await expect(page.locator(".tabs")).toContainText("InvoicesPage");
  await expect(page.locator(".is-stale")).toHaveCount(0);
});

for (const width of [390, 1280]) {
  test(`Architecture says at ${width} px that nothing can be saved`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, [record("a", billing, ON)], "#project=a&side=architecture");
    await expect(nodes(page).first()).toBeVisible();
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
    // Another side added or put away is a change that is saved at once.
    await details(page).click();
    await page.getByRole("button", { name: "Hide from project: Screens" }).click();
    await expect(page.getByTestId("notice-storage")).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results-productline/storage-notice-${width}.png` });
  });
}
