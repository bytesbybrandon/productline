import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { settled } from "./settled";
import { DOC_VERSION } from "archline-axi";

// archline spec 014 (#361). Two pages in one context share storage and its events.
const KEY = "archline.document";
const OTHER = "archline.document.other";
const topology = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const zonesBox = (page: Page) => page.getByRole("textbox", { name: "Zones" });
const zones = async (page: Page, n: string) => {
  await page.getByRole("tab", { name: "Load", exact: true }).click();
  await zonesBox(page).fill(n);
  await zonesBox(page).press("Enter");
};
const stored = (page: Page, key = KEY) => page.evaluate((k) => localStorage.getItem(k), key);
const arch = async (page: Page, key = KEY): Promise<string> => JSON.parse((await stored(page, key)) ?? "{}").arch ?? "";
const question = (page: Page) => page.getByRole("alertdialog");
const undo = (page: Page) => page.getByRole("button", { name: "Undo (Ctrl+Z)" });
const documentOf = (text: string) => ({ version: DOC_VERSION, arch: text, source: null, positions: {}, history: [] });
const STYLE = "arch 1\n\nstyle eda event-sourced";

/** A page of the same site without the app: it writes what another tab would. */
async function otherTab(context: BrowserContext) {
  await context.route("**/blank.html", (route) => route.fulfill({ contentType: "text/html", body: "" }));
  const other = await context.newPage();
  await other.goto("./blank.html");
  /** Another tab's save of the document it had before this tab saved: storage has no lock, so it has the same revision. */
  const clash = (text: string) =>
    other.evaluate(([key, text]) => localStorage.setItem(key, `{"rev":${JSON.parse(localStorage.getItem(key)!).rev},${text.slice(1)}`), [KEY, JSON.stringify(documentOf(text))]);
  const write = (value: string) => other.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, value]);
  return { clash, write };
}

async function stay(page: Page) {
  const asked = page.waitForEvent("dialog");
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
}

test("the steps of issue 361 end with both changes, and neither tab asks", async ({ page, context }) => {
  await page.goto("./app");
  const two = await context.newPage();
  await two.goto("./app");
  await topology(page, "Microservices").click();
  await expect(topology(two, "Microservices")).toBeChecked();
  await zones(two, "2");
  await expect(topology(two, "Microservices")).toBeChecked();
  await expect.poll(() => arch(page)).toMatch(/microservices[\s\S]*zones 2/);
  await page.getByRole("tab", { name: "Load", exact: true }).click();
  await expect(zonesBox(page)).toHaveValue("2");
  await expect(question(page)).toHaveCount(0);
  await expect(question(two)).toHaveCount(0);
  await expect(page.getByTestId("other-copy")).toHaveCount(0);

  // Undo in this tab would take the other tab's zones away, so it asks; Load the other brings them back.
  await undo(page).click();
  await expect(question(page)).toContainText("Another tab changed this document too. The one you don't choose is kept as a copy.");
  expect(await arch(page)).toMatch(/zones 2/);
  await question(page).getByRole("button", { name: "Load the other" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(zonesBox(page)).toHaveValue("2");
  expect(await arch(page)).toMatch(/zones 2/);
  expect(await arch(page, OTHER)).not.toMatch(/zones/);
});

test("two saves in the same moment: the question holds the page, and Keep mine keeps the other as a copy through a reload", async ({ page, context }) => {
  await page.goto("./app");
  const { clash } = await otherTab(context);
  await topology(page, "Microservices").click();
  await clash(`${STYLE} serverless\n`);
  await expect(question(page)).toBeVisible();
  await expect(question(page).getByRole("button", { name: "Keep mine" })).toBeFocused();
  await settled(page);
  expect((await new AxeBuilder({ page }).include("[role=alertdialog]").analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(question(page)).toBeVisible();
  await stay(page);
  await expect(question(page)).toBeVisible();
  expect(await arch(page)).toMatch(/serverless/);

  await question(page).getByRole("button", { name: "Keep mine" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(topology(page, "Microservices")).toBeChecked();
  expect(await arch(page)).toMatch(/microservices/);
  expect(await arch(page, OTHER)).toMatch(/serverless/);

  await page.reload();
  await expect(topology(page, "Microservices")).toBeChecked();
  await settled(page);
  expect((await new AxeBuilder({ page }).include("[data-testid=other-copy]").analyze()).violations).toEqual([]);
  const saved = page.waitForEvent("download");
  await page.getByTestId("other-copy").getByRole("button", { name: "Download the copy" }).click();
  const file = await (await saved).path();
  expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(documentOf(`${STYLE} serverless\n`));
  await page.getByTestId("other-copy").getByRole("button", { name: "Hide" }).click();
  await expect(page.getByTestId("other-copy")).toHaveCount(0);

  // The file opens again, and the document it replaces is a step back.
  await page.locator('input[type="file"][accept*="json"]').setInputFiles({ name: "copy.json", mimeType: "application/json", buffer: fs.readFileSync(file) });
  await expect(topology(page, "Serverless")).toBeChecked();
});

/** What the button's file holds. */
async function fileOf(page: Page, button: Locator) {
  const saved = page.waitForEvent("download");
  await button.click();
  const file = await saved;
  return { name: file.suggestedFilename(), text: fs.readFileSync(await file.path(), "utf8") };
}

const BAD = { arch: `${STYLE} monolith\nzones 2\ncache TypedByMe nonsense\n`, model: "system Shop {}\nactor TypedByMe {{{\n" };
const boxOf = { arch: (page: Page) => page.getByTestId("arch-text"), model: (page: Page) => page.getByTestId("eventline-text") };
async function typeBad(page: Page, box: "arch" | "model") {
  await page.getByRole("tab", { name: box === "arch" ? "Arch" : "Model", exact: true }).click();
  await boxOf[box](page).fill(BAD[box]);
  await expect(page.getByTestId("unsaved-text")).toBeVisible();
}

for (const box of ["arch", "model"] as const) {
  const button = box === "arch" ? "Download the .arch text" : "Download the model's text";
  test(`an error in the ${box} text: Enter keeps it in its box, and Load the other keeps it beside the copy`, async ({ page, context }) => {
    await page.goto("./app");
    const two = await context.newPage();
    await two.goto("./app");
    await typeBad(page, box);
    await topology(two, "Serverless").click();
    await expect(question(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(question(page)).toHaveCount(0);
    await expect(boxOf[box](page)).toHaveValue(BAD[box]);
    expect(await arch(page, OTHER)).toMatch(/serverless/);

    await topology(two, "Microservices").click();
    await question(page).getByRole("button", { name: "Load the other" }).click();
    await expect(topology(page, "Microservices")).toBeChecked();
    await expect(boxOf[box](page)).not.toHaveValue(BAD[box]);
    await page.reload();
    const strip = page.getByTestId("other-copy");
    await expect(strip).toContainText("and its text with an error beside it");
    expect(await fileOf(page, strip.getByRole("button", { name: button }))).toEqual({ name: `archline-other-copy.${box === "arch" ? "arch" : "dsl"}`, text: BAD[box] });
    await settled(page);
    expect((await new AxeBuilder({ page }).include("[data-testid=other-copy]").analyze()).violations).toEqual([]);
    await strip.getByRole("button", { name: "Delete the copy" }).click();
    await question(page).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(strip).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("archline.document.")))).toEqual([]);
  });

  test(`a full browser keeps the ${box} text with an error in its box, and the question can download it`, async ({ page, context }) => {
    await page.goto("./app");
    const two = await context.newPage();
    await two.goto("./app");
    await typeBad(page, box);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
    await topology(two, "Serverless").click();
    await question(page).getByRole("button", { name: "Load the other" }).click();
    await expect(question(page).getByRole("alert")).toContainText("nothing was replaced");
    await expect(boxOf[box](page)).toHaveValue(BAD[box]);
    expect((await fileOf(page, question(page).getByRole("button", { name: button }))).text).toBe(BAD[box]);
    await settled(page);
    expect((await new AxeBuilder({ page }).include("[role=alertdialog]").analyze()).violations).toEqual([]);
  });
}

test("a second clash says that the answer replaces the earlier copy, and offers all of it first", async ({ page, context }) => {
  await page.goto("./app");
  const { clash } = await otherTab(context);
  await topology(page, "Microservices").click();
  await expect.poll(() => stored(page)).toContain("microservices");
  await typeBad(page, "arch");
  await page.getByRole("tab", { name: "Model", exact: true }).click();
  await boxOf.model(page).fill(BAD.model);
  await expect(page.getByTestId("unsaved-text")).toBeVisible();
  const earlier = question(page).getByText("A copy from an earlier question is still kept. Your answer replaces it.");
  const load = question(page).getByRole("button", { name: "Load the other" });
  const download = (name: string) => question(page).getByRole("button", { name });

  await clash(`${STYLE} serverless\n`);
  await expect(question(page)).toBeVisible();
  await expect(earlier).toHaveCount(0);
  await load.click();
  await expect(question(page)).toHaveCount(0);

  await topology(page, "Monolith").click();
  await expect.poll(() => arch(page)).toContain("monolith");
  await clash(`${STYLE} serverless\nzones 3\n`);
  await expect(earlier).toBeVisible();
  await expect(download("Keep mine")).toBeFocused();
  const copy = await fileOf(page, download("Download the earlier copy"));
  expect(JSON.parse(copy.text).arch).toContain("microservices");
  expect((await fileOf(page, download("Download the earlier .arch text"))).text).toBe(BAD.arch);
  expect((await fileOf(page, download("Download the earlier model's text"))).text).toBe(BAD.model);
  await settled(page);
  expect((await new AxeBuilder({ page }).include("[role=alertdialog]").analyze()).violations).toEqual([]);
  // Without a text with an error, the new copy leaves none of the earlier one's behind.
  await load.click();
  await expect(question(page)).toHaveCount(0);
  expect(await arch(page, OTHER)).toContain("monolith");
  await expect(page.getByTestId("other-copy").getByRole("button", { name: "text" })).toHaveCount(0);
});

test("the question shows in focus mode, and a tab from before revisions is asked about", async ({ page, context }) => {
  await page.goto("./app");
  const { write } = await otherTab(context);
  await topology(page, "Microservices").click();
  await page.getByRole("button", { name: /^Focus mode/ }).click();
  await write(JSON.stringify(documentOf(`${STYLE} serverless\n`)));
  await expect(question(page)).toBeVisible();
  await question(page).getByRole("button", { name: "Load the other" }).click();
  expect(await arch(page, OTHER)).toMatch(/microservices/);
  await expect(question(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(topology(page, "Serverless")).toBeChecked();
});

test("a document saved before revisions opens unchanged and unwritten; exports and share links hold no revision", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { write } = await otherTab(context);
  const old = JSON.stringify(documentOf(`${STYLE} serverless\n`));
  await write(old);
  await page.goto("./app");
  await expect(topology(page, "Serverless")).toBeChecked();
  await zones(page, "2");
  expect(JSON.parse((await stored(page))!).rev).toBe(1);
  await undo(page).click();
  await expect.poll(async () => JSON.parse((await stored(page))!)).toEqual({ rev: 2, ...JSON.parse(old) });

  await write(old);
  await page.reload();
  await expect(topology(page, "Serverless")).toBeChecked();
  expect(await stored(page)).toBe(old);

  await zones(page, "3");
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.getByText("Share link copied", { exact: true })).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await expect(page.getByTestId("announcer")).toContainText("copied");
  const blob = page.waitForEvent("download");
  await page.getByRole("button", { name: "Document menu" }).click();
  await page.getByRole("menuitem", { name: /Export JSON/ }).click();
  expect(Object.keys(JSON.parse(fs.readFileSync(await (await blob).path(), "utf8")))).toEqual(["version", "arch", "source", "positions", "history"]);

  // A share link opened in another tab is taken here, and Undo back past it asks.
  const two = await context.newPage();
  await zones(page, "2");
  await two.goto(url);
  await expect.poll(() => arch(page)).toMatch(/zones 3/);
  await expect(zonesBox(page)).toHaveValue("3");
  await undo(page).click();
  await expect(question(page)).toBeVisible();
});

test("a full browser: nothing stored is replaced, and the work waits while the visitor is on the landing page", async ({ page, context }) => {
  await page.goto("./app");
  const { clash } = await otherTab(context);
  await topology(page, "Microservices").click();
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    const set = Storage.prototype.setItem;
    w.full = true;
    Storage.prototype.setItem = function (...a) {
      if (w.full) throw new DOMException("full", "QuotaExceededError");
      set.apply(this, a);
    };
  });
  await zones(page, "2");
  await expect(page.getByTestId("announcer")).toContainText("Couldn't save to browser storage");
  await stay(page);
  await page.getByRole("link", { name: "archline home" }).click();
  await expect(page.getByTestId("live-drawing")).toBeVisible();
  await stay(page);
  await page.goBack();
  await page.getByRole("tab", { name: "Load", exact: true }).click();
  await expect(zonesBox(page)).toHaveValue("2");

  await clash(`${STYLE} serverless\n`);
  // The save before the clash failed, so it says so before an answer as well as after one that can't keep the copy.
  await expect(question(page).getByRole("alert")).toContainText("couldn't save");
  await question(page).getByRole("button", { name: "Keep mine" }).click();
  await expect(question(page).getByRole("alert")).toContainText("nothing was replaced");
  expect(await arch(page)).toMatch(/serverless/);
  const saved = page.waitForEvent("download");
  await question(page).getByRole("button", { name: "Download" }).click();
  expect(fs.readFileSync(await (await saved).path(), "utf8")).toMatch(/zones 2/);
  await page.evaluate(() => { (window as unknown as { full: boolean }).full = false; });
  await question(page).getByRole("button", { name: "Keep mine" }).click();
  await expect(question(page)).toHaveCount(0);
  expect(await arch(page)).toMatch(/zones 2/);
  expect(await arch(page, OTHER)).toMatch(/serverless/);
});

test("the copy is deleted after a question, in every tab, and never a newer one", async ({ page, context }) => {
  await page.goto("./app");
  const { clash } = await otherTab(context);
  await topology(page, "Microservices").click();
  await clash(`${STYLE} serverless\n`);
  await question(page).getByRole("button", { name: "Keep mine" }).click();
  await expect(question(page)).toHaveCount(0);
  const two = await context.newPage();
  await two.goto("./app");
  const strip = (p: Page) => p.getByTestId("other-copy");
  await expect(strip(two)).toBeVisible();
  const ask = () => strip(page).getByRole("button", { name: "Delete the copy" }).click();

  await ask();
  await question(page).getByRole("button", { name: "Cancel" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(strip(page)).toBeVisible();
  expect(await arch(page, OTHER)).toMatch(/serverless/);

  // Another clash stores a newer copy while this tab asks: the question goes away and the newer copy stays.
  await ask();
  await expect(question(page)).toContainText("Delete the copy?");
  const newer = JSON.stringify(documentOf(`${STYLE} monolith\nzones 3\n`));
  await two.evaluate(([key, text]) => localStorage.setItem(key, text), [OTHER, newer]);
  await expect(question(page)).toHaveCount(0);
  expect(await stored(page, OTHER)).toBe(newer);

  // The same when the answer comes before this tab has heard of it.
  await ask();
  const newest = JSON.stringify(documentOf(`${STYLE} monolith\nzones 4\n`));
  await page.evaluate(([key, text]) => {
    localStorage.setItem(key, text); // the tab that writes gets no storage event
    [...document.querySelectorAll<HTMLElement>("[role=alertdialog] button")].find((b) => b.textContent === "Delete")!.click();
  }, [OTHER, newest]);
  await expect(question(page)).toHaveCount(0);
  expect(await stored(page, OTHER)).toBe(newest);
  await expect(strip(page)).toBeVisible();

  await ask();
  await question(page).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(strip(two)).toHaveCount(0);
  expect(await stored(page, OTHER)).toBeNull();
  await page.reload();
  await expect(topology(page, "Microservices")).toBeChecked();
  await expect(strip(page)).toHaveCount(0);
  expect(await arch(page)).toMatch(/microservices/);
});

test("a clash forced 40 times is asked 40 times, and both documents are stored each time", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto("./app");
  const { clash } = await otherTab(context);
  await page.getByRole("tab", { name: "Load", exact: true }).click();
  let asked = 0;
  for (let i = 1; i <= 40; i++) {
    const [mine, theirs] = [`zones ${2 + (i % 2)}`, `target ${90 + i / 10}%`];
    await zones(page, String(2 + (i % 2)));
    await expect.poll(() => arch(page)).toContain(mine);
    await clash(`${STYLE} microservices\n${theirs}\n`);
    await expect(question(page)).toBeVisible();
    asked++;
    const keep = i % 4 < 2;
    await question(page).getByRole("button", { name: keep ? "Keep mine" : "Load the other" }).click();
    await expect(question(page)).toHaveCount(0);
    const [now, copy] = [await arch(page), await arch(page, OTHER)];
    expect(keep ? now : copy).toContain(mine);
    expect(keep ? copy : now).toContain(theirs);
  }
  expect(asked).toBe(40);
});
