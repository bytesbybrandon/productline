import { expect, test } from "@playwright/test";
import { addArchitecture, billing, board, record, seed, stored } from "./helpers";

// #476: a model that does not name its system goes by the project's name on each side, for display only.
const nameless = `${billing.replace(/^system [^{]*\{[^}]*\}\n/m, "")}\nflow Refund { openInvoice, refundInvoice }\n`;

test("a model without a system goes by the project's name, and nothing of that is saved", async ({ page }) => {
  expect(nameless).not.toMatch(/^system/m);
  await seed(page, [{ ...record("a", nameless), name: "Acme invoices" }], "#project=a");
  for (const name of ["Event model", "Timeline", "Context", "Context map", "Flows"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(board(page).locator("svg")).toContainText("Acme invoices");
  }
  await addArchitecture(page).click();
  await expect(page.getByTestId("source-name")).toHaveText("Acme invoices");
  await page.getByRole("radio", { name: "Microservices", exact: true }).click();
  await expect.poll(async () => JSON.stringify((await stored(page, "a")).project)).toContain("microservices");
  expect(JSON.stringify((await stored(page, "a")).project)).not.toContain("Acme");

  await page.getByRole("button", { name: "Add Screens" }).click();
  const names = page.locator(".g-nav b");
  await expect(names.first()).toHaveText("Acme invoices");
  await page.getByText("Full design").click();
  await expect(page.locator(".gen--design .g-nav b").first()).toHaveText("Acme invoices");
  expect(new Set(await names.allTextContents())).toEqual(new Set(["Acme invoices"]));
});

test("a model that names its system keeps that name", async ({ page }) => {
  await seed(page, [{ ...record("a", billing), name: "Acme invoices" }], "#project=a");
  await expect(board(page).locator("svg")).toContainText("BillingPlatform");
  await addArchitecture(page).click();
  await expect(page.getByTestId("source-name")).toHaveText("BillingPlatform");
});
