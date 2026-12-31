import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { listen } from "../e2e/said";
import { billing, openProjects, record, seed } from "./helpers";
import { testsOfTheProjectsMenu } from "./focus-back";

// #496: what closes gives the focus back, and a press on Architecture and on Screens says what it did.
const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
const project = (parts: object) => ({ project: { v: 1, ...parts } });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function screens(page: Page) {
  await seed(page, [record("a", library, project({ screens: { on: true } }))], "#project=a&side=screens&screen=ToolPage");
  await expect(button(page, "Full screen")).toBeVisible();
}

testsOfTheProjectsMenu();

test("Delete of the open project while its text is hidden gives the focus to the menu, since the new project's text cannot take it", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "Alpha" }), record("b", billing, { name: "Beta" })], "#project=a");
  await button(page, "Hide text").click();
  const list = await openProjects(page);
  await list.getByRole("menuitem", { name: "Delete Alpha", exact: true }).press("Enter");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByTestId("projects-menu")).toBeFocused();
});

async function architecture(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [record("a", billing, project({ architecture: { on: true, rev: 1, text: "" } }))], "#project=a&side=architecture");
  const box = page.locator("svg [data-node-id]").first();
  await expect(box).toBeVisible();
  return box;
}

test("Architecture has one main heading, before its code is here too", async ({ page }) => {
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  await page.route(/\/ArchitectureSide-/, async (route) => { await held; await route.continue(); });
  const there = architecture(page);
  await expect(page.getByTestId("architecture-frame")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Architecture");
  go();
  await there;
  await expect(page.getByTestId("architecture-frame")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Architecture");
});

test("Architecture says a pressed box once, and Clear selection keeps the focus", async ({ page }) => {
  const box = await architecture(page);
  const said = await listen(page);
  await box.press("Enter");
  await expect(page.getByTestId("node-details")).toBeVisible();
  const label = await page.getByTestId("node-details").locator("p").first().innerText();
  await expect(page.getByTestId("announcer")).toContainText(label);
  await page.waitForTimeout(300);
  expect(await said()).toHaveLength(1);
  await page.getByTestId("clear-selection").press("Enter");
  await expect(page.getByTestId("node-list").getByRole("button", { name: new RegExp(`^${label}`) }).first()).toBeFocused();
});

test("full screen on Screens gives the focus back to its button, by key and by button", async ({ page }) => {
  await screens(page);
  for (const key of ["Escape", "Enter"]) {
    await button(page, "Full screen").press("Enter");
    await expect(button(page, "Exit full screen")).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.locator(".is-full")).toHaveCount(0);
    await expect(button(page, "Full screen")).toBeFocused();
  }
});

test("a pressed gap on Screens says its screen, its state and the lines it marks", async ({ page }) => {
  await screens(page);
  const said = await listen(page);
  await page.locator("li.gap").filter({ hasText: "LOAN_LIMIT has no message" }).locator(".find").press("Enter");
  await expect.poll(said).toEqual([expect.stringMatching(/^ToolPage, state: LOAN_LIMIT\. Lines? .+ marked in the text\.$/)]);
});
