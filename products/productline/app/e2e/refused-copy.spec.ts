import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { DOC_VERSION } from "archline-axi";
import { expect, test, type Page } from "@playwright/test";

// A saved design that this version refuses is offered as the file it was stored as, before it is deleted (#465).
const KEY = "archline.document";
const COPY = "archline.document.rejected";
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const bar = (page: Page) => page.getByTestId("refused-copy");
const newer = `{"rev":3,"version":${DOC_VERSION + 1},"arch":"arch 1\\n","note":"café ✓"}`;

async function open(page: Page, raw: string) {
  await page.goto("./app");
  await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [KEY, raw]);
  await page.reload();
}
async function downloaded(page: Page) {
  const file = page.waitForEvent("download");
  await bar(page).getByRole("button", { name: "Download the copy" }).click();
  return fs.readFileSync(await (await file).path(), "utf8");
}
async function remove(page: Page) {
  await bar(page).getByRole("button", { name: "Delete the copy" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(bar(page)).toHaveCount(0);
}

for (const [what, raw, why] of [
  ["of a newer version", newer, `version ${DOC_VERSION + 1} is not supported`],
  ["that is no JSON", "{ half a docu", "not JSON"],
] as const) {
  test(`a saved design ${what} is downloaded as it is stored, then deleted`, async ({ page }) => {
    await open(page, raw);
    await expect(bar(page)).toContainText(why);
    await expect(bar(page)).toContainText("Download it first if you want to keep it.");
    expect((await new AxeBuilder({ page }).include("[data-testid=refused-copy]").analyze()).violations).toEqual([]);
    expect(await downloaded(page)).toBe(raw);

    await bar(page).getByRole("button", { name: "Delete the copy" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("The document that couldn't be restored is then gone from this browser.");
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    expect(await stored(page, COPY)).toBe(raw);
    await remove(page);
    expect([await stored(page, KEY), await stored(page, COPY)]).toEqual([null, null]);
    await page.reload();
    await expect(page.getByRole("radio", { name: "Microservices", exact: true })).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
  });
}

test("the copy outlives new work, and deleting it leaves that work", async ({ page }) => {
  await open(page, newer);
  await page.getByRole("radio", { name: "Microservices", exact: true }).click();
  await expect.poll(() => stored(page, KEY)).toContain("microservices");
  await page.reload();
  expect(await downloaded(page)).toBe(newer);
  await bar(page).getByRole("button", { name: "Hide" }).click();
  await expect(bar(page)).toHaveCount(0);
  await page.reload();
  await remove(page);
  expect(await stored(page, KEY)).toContain("microservices");
});

test("a browser with no room for the copy still offers the file, and saves nothing over it", async ({ page }) => {
  await page.addInitScript((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  }, COPY);
  await open(page, newer);
  await page.getByRole("radio", { name: "Microservices", exact: true }).click();
  expect(await downloaded(page)).toBe(newer);
  expect(await stored(page, KEY)).toBe(newer);
});
