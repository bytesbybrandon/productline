import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { canHoldSaves } from "../e2e/held-saves";

// Two tabs and the model's tokens file (#648): a file that another tab saved over is asked about, as the model's text is.
const model = (page: Page) => page.getByTestId("model-text");
const notice = (page: Page) => page.locator(".kept");
const ASKS = "Another tab changed this model's tokens file too. Nothing is lost until you choose.";
const accent = (hex: string) => JSON.stringify({ color: { accent: { $value: hex } } });
const styleOf = (page: Page) => page.locator(".one .gen--design").evaluate((el) => getComputedStyle(el).getPropertyValue("--t-accent"));
const idOf = (page: Page) => new URL(page.url()).searchParams.get("model")!;
const openTokens = (page: Page, text: string) =>
  page.locator('input[type=file][accept=".json"]').setInputFiles({ name: "brand.json", mimeType: "application/json", buffer: Buffer.from(text) });
/** Each kept model with its text and its tokens file, as the storage has them. */
const stored = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage)
  .filter((k) => k.startsWith("frontline.app.v1.model."))
  .map((k) => JSON.parse(localStorage.getItem(k)!))
  .map((m) => [m.name, [m.text, localStorage.getItem(`frontline.app.v1.tokens.${m.id}`)]])));

/** A model of its own with a tokens file, in the full design. */
async function start(page: Page) {
  await canHoldSaves(page);
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await openTokens(page, accent("#111111"));
  await expect.poll(() => styleOf(page)).toBe("#111111");
  await expect.poll(() => idOf(page)).toMatch(/^[0-9a-f-]{36}$/);
}

test("a tab that has not heard of the other's tokens file saves its own: one of them asks, and no file is lost (#648)", async ({ page, context }) => {
  await start(page);
  const two = await context.newPage();
  await canHoldSaves(two);
  await two.goto(page.url());
  await expect.poll(() => styleOf(two)).toBe("#111111");
  await two.evaluate(() => { (window as unknown as { held: { events: StorageEvent[] } }).held.events = []; });
  await openTokens(page, accent("#222222"));
  await expect.poll(() => styleOf(page)).toBe("#222222");
  await openTokens(two, accent("#333333"));
  await expect.poll(async () => `${await notice(page).innerText()}${await notice(two).innerText()}`).toContain(ASKS);
  expect([await styleOf(page), await styleOf(two)]).toEqual(["#222222", "#333333"]);
});

/** What another tab writes when it read the model before this tab saved: the same revisions with another file, and another text too. */
async function sameMoment(page: Page, file: string, text?: string) {
  const two = await page.context().newPage();
  await two.goto("./favicon.svg");
  await two.evaluate(([id, file, text]) => {
    const key = `frontline.app.v1.model.${id}`;
    if (text !== undefined) localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), text }));
    localStorage.setItem(`frontline.app.v1.tokens.${id}`, file);
  }, [idOf(page), file, text] as const);
  await two.close();
}

test("two tabs save a tokens file at the same moment: Keep mine keeps the other in a new model, Load the other takes it, and leaving asks first (#648)", async ({ page }) => {
  await start(page);
  const text = await model(page).inputValue();
  await sameMoment(page, accent("#222222"));
  await expect(notice(page)).toContainText(ASKS);
  expect(await styleOf(page)).toBe("#111111");
  const asked = page.waitForEvent("dialog");
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  await (await asked).dismiss();
  const saved = page.waitForEvent("download");
  await notice(page).getByRole("button", { name: "Download the tokens file" }).click();
  expect((await saved).suggestedFilename()).toBe("billing copy.tokens.json");
  expect((await new AxeBuilder({ page }).include(".kept").analyze()).violations).toEqual([]);
  await notice(page).getByRole("button", { name: "Keep mine: tokens file" }).press("Enter");
  await expect(notice(page)).toBeEmpty();
  await expect(page.locator("#tokens-button")).toBeFocused();
  expect(await stored(page)).toEqual({ "billing copy": [text, accent("#111111")], "billing copy (other tab)": [text, accent("#222222")] });

  await sameMoment(page, accent("#333333"));
  await page.getByRole("radio", { name: "Wireframe" }).check();
  await notice(page).getByRole("button", { name: "Load the other: tokens file" }).press("Enter");
  await expect(notice(page)).toBeEmpty();
  await expect(page.locator("#edit-look")).toBeFocused();
  await page.getByRole("radio", { name: "Full design" }).check();
  await expect.poll(() => styleOf(page)).toBe("#333333");
  await page.reload();
  await expect.poll(() => styleOf(page)).toBe("#333333");
});

for (const [first, second, text, file] of [
  ["Keep mine", "Keep mine: tokens file", "mine", "#111111"],
  ["Keep mine: tokens file", "Keep mine", "mine", "#111111"],
  ["Keep mine", "Load the other: tokens file", "mine", "#222222"],
  ["Load the other", "Keep mine: tokens file", "theirs", "#111111"],
]) {
  test(`the text and the tokens file both clash: ${first}, then ${second}, leaves one new model with the other tab's text and file (#648)`, async ({ page }) => {
    await start(page);
    const mine = await model(page).inputValue();
    const theirs = `${mine}\n// theirs`;
    await sameMoment(page, accent("#222222"), theirs);
    await expect(notice(page).getByRole("button", { name: "Load the other" })).toHaveCount(2);
    for (const name of [first, second]) await notice(page).getByRole("button", { name, exact: true }).click();
    await expect(notice(page)).toBeEmpty();
    expect(await stored(page)).toEqual({ "billing copy": [text === "mine" ? mine : theirs, accent(file)], "billing copy (other tab)": [theirs, accent("#222222")] });
  });
}
