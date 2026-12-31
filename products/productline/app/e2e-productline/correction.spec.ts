import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { modelText, record, seed, stored } from "./helpers";

// A correction on the Screens side is read once (#469). What a correction writes and its Undo are in screens.spec.ts.
const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
const count = (page: Page) => page.locator("#cover-h");
const press = (page: Page) => page.locator("li.gap").getByRole("button", { name: "No one reads it" }).first();
async function open(page: Page) {
  await seed(page, [record("a", library, { project: { v: 1, screens: { on: true } } })], "#project=a&side=screens");
  await expect(count(page)).toHaveText("5 gaps");
}

test("a press shows the engine's new result at once, never the old one first, and Undo has the text read again", async ({ page }) => {
  await open(page);
  // Before any timer or frame: the result comes from the check that the press itself made.
  const now = await page.evaluate(async () => {
    [...document.querySelectorAll<HTMLElement>("li.gap button")].find((b) => b.textContent === "No one reads it")!.click();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    return document.querySelector("#cover-h")!.textContent;
  });
  expect(now).toBe("4 gaps");
  const wrote = await modelText(page).inputValue();
  expect(wrote).not.toBe(library);
  await expect.poll(async () => (await stored(page, "a")).text).toBe(wrote);
  await page.locator(".did").getByRole("button", { name: "Undo" }).click();
  await expect(count(page)).toHaveText("5 gaps");
  await expect(modelText(page)).toHaveValue(library);
});

test("a correction that the browser cannot keep changes nothing, and works once there is room", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    w.full = true;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (w.full) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await press(page).click();
  await expect(page.getByText("The correction was not made")).toBeVisible();
  await expect(count(page)).toHaveText("5 gaps");
  await expect(modelText(page)).toHaveValue(library);
  await page.evaluate(() => { (window as unknown as { full: boolean }).full = false; });
  await press(page).click();
  await expect(count(page)).toHaveText("4 gaps");
  await expect.poll(async () => (await stored(page, "a")).text).not.toBe(library);
});
