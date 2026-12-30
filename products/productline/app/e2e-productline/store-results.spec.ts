import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { billing, modelText, openProjects, projectId, record, savedState, seed, stored, undoButton, withArchitecture, MODEL_KEY } from "./helpers";

// Spec 071 FR-044 and data-model.md Notices: an outcome for every store result.
test("a create refused by full storage keeps the text in memory, says Not saved, and the next key saves it", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    (window as unknown as { full: boolean }).full = true;
    Storage.prototype.setItem = function (k: string, v: string) {
      if ((window as unknown as { full: boolean }).full) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await modelText(page).fill("system One {}\n");
  // Spec 074 FR-017: the saved state says it, in place of spec 071's badge.
  await expect(savedState(page)).toHaveAttribute("data-state", "Not saved: storage full or blocked");
  await expect(page.getByTestId("notice-storage")).toBeVisible();
  await expect(modelText(page)).toHaveValue("system One {}\n");
  await expect(page).not.toHaveURL(/#project=/);

  await page.evaluate(() => ((window as unknown as { full: boolean }).full = false));
  await modelText(page).fill("system One {}\n// more\n");
  const id = await projectId(page);
  await expect(savedState(page)).not.toHaveAttribute("data-state", /^Not saved/);
  await expect.poll(async () => (await stored(page, id))?.text).toBe("system One {}\n// more\n");
});

test("full storage on a later write says Not saved and keeps working in memory", async ({ page }) => {
  await withArchitecture(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.getByRole("radio", { name: "Microservices" }).click();
  // Spec 074 FR-017: the saved state says it, in place of spec 071's badge.
  await expect(savedState(page)).toHaveAttribute("data-state", "Not saved: storage full or blocked");
  await expect(page.getByTestId("notice-storage")).toBeVisible();
});

test("a project deleted in another tab offers to save what is on screen as a new project", async ({ context }) => {
  const a = await context.newPage();
  const id = await withArchitecture(a);
  const b = await context.newPage();
  await b.goto(`./#project=${id}`);
  await b.evaluate((key) => localStorage.removeItem(key), MODEL_KEY + id);
  await expect(a.getByTestId("notice-deleted")).toBeVisible();
  await a.getByRole("button", { name: "Save as a new project" }).click();
  const fresh = await projectId(a);
  expect(fresh).not.toBe(id);
  expect((await stored(a, fresh)).text).toBe(billing);
});

for (const [why, project, words] of [
  ["newer", { v: 2, architecture: { on: true, rev: 1, text: "arch 1\n" } }, "newer productline"],
  ["damaged", { v: 1, architecture: "not an object" }, "damaged"],
] as const) {
  test(`a ${why} project part opens the Model only, says why, and is discarded only when confirmed`, async ({ page }) => {
    await seed(page, [record("a", billing, { project })], "#project=a");
    await expect(modelText(page)).toHaveValue(billing);
    await expect(page.getByTestId("notice-unreadable")).toContainText(words);
    await expect(page.getByRole("button", { name: "Add Architecture" })).toHaveCount(0);
    await expect(page.locator("[data-node-id]")).toHaveCount(0);

    await expect(page.getByTestId("notice-unreadable")).toContainText("Download it first if you want to keep it.");
    const raw = await page.evaluate((k) => localStorage.getItem(k), `${MODEL_KEY}a`);
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download the saved copy" }).click();
    expect(fs.readFileSync(await (await file).path(), "utf8")).toBe(raw);

    await page.getByRole("button", { name: "Discard the unreadable part" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect((await stored(page, "a")).project).toEqual(project);
    await page.getByRole("button", { name: "Discard the unreadable part" }).click();
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(page.getByRole("button", { name: "Add Architecture" })).toBeVisible();
    expect((await stored(page, "a")).project).toBeUndefined();
  });
}

test("a running practice attempt is not opened: a message and a new project", async ({ page }) => {
  await seed(page, [record("p", billing, { practice: { status: "running" } })], "#project=p");
  await expect(page.getByTestId("notice-practice")).toBeVisible();
  await expect(modelText(page)).toHaveValue("");
});

test("a finished practice attempt opens read-only and nothing is written", async ({ page }) => {
  const r = record("p", billing, { practice: { status: "finished" } });
  await seed(page, [r], "#project=p");
  await expect(page.getByTestId("notice-read-only")).toBeVisible();
  await expect(modelText(page)).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Add Architecture" })).toHaveCount(0);
  expect(await stored(page, "p")).toEqual(r);
});

test("#project= naming nothing gives a message and a new project", async ({ page }) => {
  await seed(page, [], "#project=nothing-here");
  await expect(page.getByTestId("notice-practice")).toBeVisible();
  await expect(modelText(page)).toHaveValue("");
});

// Issue 364: a press that comes to nothing because nothing can be saved says so, and what the person can do.
const FULL = "browser storage is full or blocked.";
const LOST = "what is on screen is not saved, and it would be lost.";
const said = (page: Page, words: string) => page.locator("[data-sonner-toast]").filter({ hasText: words });

for (const why of ["full", "blocked"] as const) {
  test(`with storage ${why}, each press says what did not happen, no text is lost, and the project file lets the person go on`, async ({ page }) => {
    await page.addInitScript((blocked) => {
      if (blocked) Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("blocked", "SecurityError"); } });
      else Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    }, why === "blocked");
    await page.goto("./");
    await modelText(page).fill(billing);
    await expect(page.getByTestId("notice-storage")).toContainText("Download the project file to keep it.");

    await page.getByRole("button", { name: "Add Architecture" }).click();
    await expect(said(page, `The Architecture side was not added: ${FULL}`)).toBeVisible();
    await expect(said(page, `The Architecture side was not added: ${FULL}`)).toHaveCSS("font-family", await page.locator("body").evaluate((el) => getComputedStyle(el).fontFamily));
    // A second press is answered too.
    await page.getByRole("button", { name: "Add Architecture" }).click();
    await expect(said(page, `The Architecture side was not added: ${FULL}`)).toHaveCount(2);
    await page.getByRole("button", { name: "Add Screens" }).click();
    await expect(said(page, `The Screens side was not added: ${FULL}`)).toBeVisible();

    await (await openProjects(page)).getByRole("menuitem", { name: "New project" }).click();
    await expect(said(page, `No new project was started: ${LOST}`)).toBeVisible();
    await expect(modelText(page)).toHaveValue(billing);
    const two = { name: "two.dsl", mimeType: "text/plain", buffer: Buffer.from("system Two {}\n") };
    await page.getByTestId("open-files").setInputFiles(two);
    const report = page.getByTestId("file-report");
    await expect(report).toContainText("What is on screen is not saved, and it would be lost. Download it first");
    const file = page.waitForEvent("download");
    await report.getByRole("button", { name: "Download" }).click();
    expect(JSON.parse(fs.readFileSync(await (await file).path(), "utf8")).text).toBe(billing);
    await report.getByRole("button", { name: "OK" }).click();

    // What is on screen is in a file now, so the person can go on.
    await page.getByTestId("open-files").setInputFiles(two);
    await expect(report).toContainText(`two.dsl: ${FULL.slice(0, -1)}`);
    await report.getByRole("button", { name: "OK" }).click();
    await (await openProjects(page)).getByRole("menuitem", { name: "New project" }).click();
    await expect(modelText(page)).toHaveValue("");
  });
}

test("a saved project whose last text could not be saved is not left for another one, and typing after a download holds it again", async ({ page }) => {
  await seed(page, [record("a", billing), record("b", "system Two {}\n")], "#project=a");
  await expect(modelText(page)).toHaveValue(billing);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
  });
  const typed = `${billing}// one\n`;
  await modelText(page).fill(typed);
  const other = async () => (await openProjects(page)).getByRole("menuitem", { name: /^Open b/ }).click();
  await other();
  await expect(said(page, `The project was not opened: ${LOST}`)).toBeVisible();
  await other();
  await expect(modelText(page)).toHaveValue(typed);
  await page.evaluate(() => { location.hash = "#project=b"; });
  await expect(page.getByTestId("link-refused")).toContainText("what is on screen is not saved");
  await expect(page).toHaveURL(/#project=a/);

  // Each way to have it in a file is about the text as it was then.
  let now = typed;
  for (const press of [
    () => page.getByTestId("notice-storage").getByRole("button", { name: "Download project file" }).click(),
    async () => (await openProjects(page)).getByRole("menuitem", { name: /^Export all/ }).click(),
  ]) {
    const file = page.waitForEvent("download");
    await press();
    await file;
    now += "// more\n";
    await modelText(page).fill(now);
    await other();
    await expect(said(page, `The project was not opened: ${LOST}`).first()).toBeVisible();
    await expect(modelText(page)).toHaveValue(now);
  }
  // Unchanged since the export, it may go.
  const file = page.waitForEvent("download");
  await (await openProjects(page)).getByRole("menuitem", { name: /^Export all/ }).click();
  await file;
  await other();
  await expect(modelText(page)).toHaveValue("system Two {}\n");
});

test("Undo and Redo with full storage say so and lose no step, and work again once there is room", async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if ((window as unknown as { full?: boolean }).full) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  const full = (is: boolean) => page.evaluate((to) => { (window as unknown as { full: boolean }).full = to; }, is);
  const [undo, redo] = [undoButton(page), page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" })];
  await seed(page, [record("a", billing)], "#project=a");
  const [one, two] = [`${billing}// one\n`, `${billing}// one\n// two\n`];
  await modelText(page).fill(one);
  await undo.click();
  await expect(modelText(page)).toHaveValue(billing);
  await full(true);
  await redo.click();
  await expect(said(page, `Nothing was redone: ${FULL}`)).toBeVisible();
  await expect(modelText(page)).toHaveValue(billing);
  await full(false);
  await redo.click();
  await expect(modelText(page)).toHaveValue(one);
  await expect(redo).toBeDisabled();

  // A saved step, then a text that could not be saved: neither is lost.
  await full(true);
  await undo.click();
  await expect(said(page, `Nothing was undone: ${FULL}`)).toHaveCount(1);
  await expect(modelText(page)).toHaveValue(one);
  await modelText(page).fill(two);
  await undo.click();
  await undo.click();
  await expect(said(page, `Nothing was undone: ${FULL}`)).toHaveCount(3);
  await expect(modelText(page)).toHaveValue(two);
  await full(false);
  await undo.click();
  await expect(modelText(page)).toHaveValue(one);
  await undo.click();
  await expect(modelText(page)).toHaveValue(billing);
  await expect(undo).toBeDisabled();
});
