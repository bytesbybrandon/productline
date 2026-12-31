import { test, expect, type Page } from "@playwright/test";
import { canHoldSaves, savedOverUnheard } from "../e2e/held-saves";
import { MODEL_KEY, modelText } from "../e2e-productline/helpers";
import { keptByToday, openTodays, visit } from "./helpers";

// #362: a tab that read the model before this one saved writes over the text, and saves again before this one hears of it.
const [MINE, THEIRS, AGAIN] = ["system Mine { }", "system Theirs { }", "system Again { }"];
const saved = (page: Page) => page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)).map((x) => [x, JSON.parse(localStorage.getItem(x)!).text]), MODEL_KEY);
const texts = async (page: Page) => (await saved(page)).map(([, text]) => text).sort();

test("a text saved over twice before this tab hears of it: the dialog asks, and both texts are kept (#362)", async ({ page }) => {
  await canHoldSaves(page);
  const kept = keptByToday((s) => s.create({ text: "system Start { }" }));
  await visit(page, kept, `#m=${Object.keys(kept).find((k) => k.startsWith(MODEL_KEY))!.slice(MODEL_KEY.length)}`);
  await modelText(page).fill(MINE);
  await expect.poll(() => texts(page)).toEqual([MINE]);
  await savedOverUnheard(page, (await saved(page))[0][0], [THEIRS, AGAIN]);
  await expect(page.getByTestId("conflict-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Keep this tab's version" }).click();
  await expect.poll(() => texts(page)).toEqual([AGAIN, MINE]);
  await expect(modelText(page)).toHaveValue(MINE);
});

test("today's app asks too, and keeps both texts (#362)", async ({ page }) => {
  await canHoldSaves(page);
  await openTodays(page);
  const text = page.locator("textarea").first();
  await text.fill(MINE);
  await expect.poll(() => texts(page)).toEqual([MINE]);
  await savedOverUnheard(page, (await saved(page))[0][0], [THEIRS, AGAIN]);
  await page.getByRole("button", { name: "Keep this one" }).click();
  await expect.poll(() => texts(page)).toEqual([AGAIN, MINE]);
  await expect(text).toHaveValue(MINE);
});
