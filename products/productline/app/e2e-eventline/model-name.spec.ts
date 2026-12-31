import fs from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { MODEL_KEY, billing, board, nameless, openProjects, options } from "../e2e-productline/helpers";
import { keptByToday, visit } from "./helpers";

// #624, as #476 in productline: a model that does not name its system goes by its name in the bar, for display only.
const drawing = (page: Page) => board(page).locator("svg");
async function open(page: Page, model: { name?: string; text: string }) {
  const kept = keptByToday((s) => void s.create(model));
  await visit(page, kept, `#m=${Object.keys(kept).find((k) => k.startsWith(MODEL_KEY))!.slice(MODEL_KEY.length)}`);
}
async function download(page: Page, menu: Locator, item: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), menu.getByRole("menuitem", { name: item, exact: true }).click()]);
  await expect(page.getByRole("menu")).toHaveCount(0); // one on its way out would take the focus from the next
  return { name: file.suggestedFilename(), text: fs.readFileSync(await file.path(), "utf8") };
}

test("a model without a system goes by its name in all five diagrams, also after a rename, and its text stays as it is", async ({ page }) => {
  await open(page, { text: nameless });
  for (const name of ["Event model", "Timeline", "Context", "Context map", "Flows"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(drawing(page)).toContainText("Untitled");
  }
  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  await (await openProjects(page)).getByRole("menuitem", { name: "Rename Untitled" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Acme invoices");
  await page.keyboard.press("Enter");
  await expect(drawing(page)).toContainText("Acme invoices · timeline");
  const svg = await download(page, await options(page), "Download SVG");
  expect(svg.name).toBe("timeline.svg");
  expect(svg.text).toContain("Acme invoices · timeline");
  expect(await download(page, await openProjects(page), "Download model")).toEqual({ name: "Acme invoices.dsl", text: nameless });
});

test("a model that names its system keeps that name, whatever it is called in the bar", async ({ page }) => {
  await open(page, { name: "Acme invoices", text: billing });
  await expect(drawing(page)).toContainText("BillingPlatform");
  await expect(drawing(page)).not.toContainText("Acme");
});
