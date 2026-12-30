import { test, expect, type Page } from "@playwright/test";
import { MODEL_KEY, billing, modelText, openProjects, savedState, box, board } from "../e2e-productline/helpers";
import { enc, keptByToday, root, visit } from "./helpers";

// Spec 099's table of addresses, with records written by today's store.js (FR-010). Practice attempts come with practice.
const OTHER = "system Shop\n\nactor Buyer\n";
const name = (page: Page) => page.getByTestId("project-name");
const add = (s: Parameters<Parameters<typeof keptByToday>[0]>[0], text: string, more = {}) => {
  const r = s.create({ text, ...more });
  if (!("model" in r)) throw new Error("not kept");
  return r.model;
};

test("no address: the model that today's app had open last, until this app has its own", async ({ page }) => {
  await visit(page, keptByToday((s) => {
    const last = add(s, billing);
    add(s, OTHER);
    s.setMeta({ lastOpenedId: last.id });
  }));
  await expect(modelText(page)).toHaveValue(billing);
  await expect(page).toHaveURL(/#project=/);
  await expect(page).toHaveTitle("BillingPlatform - eventline");
  await (await openProjects(page)).getByRole("menuitem", { name: /^Open Shop/ }).click();
  await expect(modelText(page)).toHaveValue(OTHER);
  await page.goto("about:blank");
  await page.goto("./");
  await expect(modelText(page)).toHaveValue(OTHER);
});

test("the last model was deleted: the app opens normally", async ({ page }) => {
  await visit(page, keptByToday((s) => {
    const last = add(s, billing);
    add(s, OTHER);
    s.setMeta({ lastOpenedId: last.id });
    s.remove(last.id);
  }));
  await expect(savedState(page)).toHaveAttribute("data-state", "Draft");
  await expect((await openProjects(page)).getByTestId("project-row")).toHaveCount(1);
});

test("the first visit has the small example, dark, and also at index.html", async ({ page }) => {
  for (const address of ["", "index.html"]) {
    await visit(page, {}, address);
    await expect(modelText(page)).toHaveValue(/^system /);
    await expect(board(page)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  }
  await visit(page, {}, `index.html#play=${enc(OTHER)}`);
  await expect(modelText(page)).toHaveValue(OTHER);
});

test("#m= opens a saved model, and one that is not here says so", async ({ page }) => {
  let id = "";
  const kept = keptByToday((s) => void (id = add(s, billing).id));
  await visit(page, kept, `#m=${id}`);
  await expect(modelText(page)).toHaveValue(billing);
  await expect(page).toHaveURL(new RegExp(`#project=${id}`));
  await visit(page, kept, "#m=0193f0a0-0000-7000-8000-000000000009");
  await expect(page.getByTestId("notice-practice")).toContainText("That model could not be opened here");
});

test("#play= opens unsaved with its diagram, or as the saved model with that text", async ({ page }) => {
  await visit(page, {}, `#play=${enc(billing)}&d=context`);
  await expect(page.getByTestId("from-link")).toContainText("This model came from a link and is not saved.");
  await expect(page.getByRole("tab", { selected: true })).toHaveText("Context");
  await page.getByTestId("from-link").getByRole("button", { name: "Save" }).click();
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
  await visit(page, keptByToday((s) => void add(s, billing)), `#play=${enc(billing)}`);
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
  await visit(page, keptByToday((s) => void add(s, billing, { name: "Mine" })), `#play=${enc(billing)}`);
  await expect(savedState(page)).toHaveAttribute("data-state", "Draft");
});

test("a damaged link says so, and one over 1 MB leads to the page that opens it", async ({ page, browserName }) => {
  test.skip(browserName === "firefox", "Firefox opens no address over 1 MB, so the link never gets here");
  await visit(page, {}, "#play=%%%");
  await expect(page.getByTestId("link-refused")).toContainText("damaged");
  const big = `#play=${enc(`${billing}\n// ${"x".repeat(900_000)}\n`)}`;
  await visit(page, {}, big);
  await expect(page.getByTestId("link-refused")).toContainText("over 1 MB");
  const to = await page.getByRole("link", { name: /editor on eventline's page/ }).getAttribute("href");
  expect(to === root + big).toBe(true);
});

test("#project= opens the model and never another side, and keeps its other parts", async ({ page }) => {
  const kept = keptByToday((s) => void add(s, billing));
  const key = Object.keys(kept).find((k) => k.startsWith(MODEL_KEY))!;
  const project = { v: 1, architecture: { on: true, rev: 1, text: "arch 1\n", positions: {} }, screens: { on: true } };
  const record = { ...JSON.parse(kept[key]), project };
  await visit(page, { ...kept, [key]: JSON.stringify(record) }, `#project=${record.id}&side=screens`);
  await expect(board(page)).toBeVisible();
  await expect(page).not.toHaveURL(/side=/);
  await modelText(page).fill(`${billing}// more\n`);
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
  const now = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
  expect(now.text).toBe(`${billing}// more\n`);
  expect(now.project.screens).toEqual(project.screens);
  expect(now.project.architecture.text).toBe(project.architecture.text);
  const row = (await openProjects(page)).getByRole("menuitem", { name: "Delete BillingPlatform" });
  await row.click();
  await expect(page.getByRole("alertdialog")).toContainText("Its Architecture and Screens are deleted too.");
});
