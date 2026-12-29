import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { keyToDrawing } from "./key-to-drawing";

// Spec 091 User Story 2: the diagram follows the model's text.
const SHOP = 'system Shop {}\nactor Customer { auth: session }\ncustomer -> placeOrder(orderId)\n  --[default]--> [order-placed { orderId }]\nreadmodel OrderStatus(orderId) = [order-placed(orderId)] => { orderId }\n';
const GUEST = "actor Guest { auth: session }\n";
const node = (page: Page, name: RegExp) => page.getByTestId("node-list").getByRole("button", { name });
const undo = (page: Page) => page.getByRole("button", { name: "Undo (Ctrl+Z)" });
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("archline.document") ?? "{}"));

async function open(page: Page) {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  return page.getByTestId("eventline-text");
}

test("FR-006, FR-007: the first model is drawn as it is typed, keeps the architecture text, and is one step", async ({ page }) => {
  const text = await open(page);
  await page.getByRole("tab", { name: "Arch" }).click();
  const arch = page.getByTestId("arch-text");
  const chosen = `${await arch.inputValue()}zones 3\n`;
  await arch.fill(chosen);
  await page.getByRole("tab", { name: "Model" }).click();
  await text.pressSequentially(SHOP, { delay: 5 });
  await expect(node(page, /^OrderStatus read/)).toBeVisible();
  await expect(page.getByTestId("source-name")).toHaveText("Shop");
  await expect(node(page, /^API Server ×3/)).toBeVisible();
  await expect(text).toBeFocused();
  await expect.poll(async () => (await saved(page)).source?.text).toBe(SHOP);
  expect((await saved(page)).arch).toBe(chosen);

  await undo(page).click();
  await expect(text).toHaveValue("");
  await expect(node(page, /^OrderStatus read/)).toHaveCount(0);
  await expect(node(page, /^API Server ×3/)).toBeVisible();
  await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
  await expect(text).toHaveValue(SHOP);
});

test("an edit is one step and one entry, keeps positions and choices, and the name follows the text", async ({ page }) => {
  const text = await open(page);
  await text.fill(SHOP);
  await node(page, /^OrderStatus read/).click();
  const part = page.locator('[data-node-id*="orderstatus"]').first();
  const key = (await part.getAttribute("data-node-id"))!;
  await part.focus();
  await part.press("ArrowRight");
  const { positions } = await saved(page);
  expect(positions[key]).toBeTruthy();

  await text.fill(SHOP.replace("Shop", "Store") + GUEST);
  await expect(node(page, /^Guest/)).toBeVisible();
  await expect(page.getByTestId("source-name")).toHaveText("Store");
  await expect.poll(async () => (await saved(page)).history.length).toBe(1);
  expect((await saved(page)).positions).toEqual(positions);
  await undo(page).click();
  await expect(text).toHaveValue(SHOP);
  await expect(node(page, /^Guest/)).toHaveCount(0);
});

test("the drawing follows a key in the model's text within 300 ms, the pause of 140 ms included", async ({ page }) => {
  const text = await open(page);
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  await text.press("ControlOrMeta+End");
  await text.pressSequentially("\nactor Guest { auth: session ");
  await expect(page.getByTestId("model-refused")).toBeVisible();
  const drawn = keyToDrawing(page);
  await text.press("}");
  const ms = await drawn;
  await expect(node(page, /^Guest/)).toBeVisible();
  console.log(`model text to drawing: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(300);
});

test("FR-009: an emptied text is followed, and the architecture text stays", async ({ page }) => {
  const text = await open(page);
  await text.fill(SHOP);
  await page.getByRole("radio", { name: "Microservices" }).click();
  await text.fill("");
  await expect(node(page, /^OrderStatus read/)).toHaveCount(0);
  await expect(page.getByTestId("style-label")).toContainText("microservices");
  await expect(page.getByTestId("import-error")).toHaveCount(0);
});

test("FR-010: a text with an error keeps the last drawing, says so, can be downloaded, and is asked about", async ({ page }) => {
  const text = await open(page);
  await text.fill(SHOP);
  await expect(node(page, /^OrderStatus read/)).toBeVisible();
  const broken = `${SHOP}actor`;
  await text.fill(broken);
  await expect(page.getByTestId("import-error")).toContainText("line 6");
  await expect(page.getByTestId("model-refused")).toBeVisible();
  await expect(node(page, /^OrderStatus read/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the text" }).click()]);
  expect(file.suggestedFilename()).toBe("Shop.dsl");
  expect(fs.readFileSync(await file.path(), "utf8")).toBe(broken);

  // A control still works on the last good model, and the text stays.
  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(page.getByTestId("style-label")).toContainText("microservices");
  await expect(text).toHaveValue(broken);

  const asked: string[] = [];
  page.on("dialog", (d) => { asked.push(d.type()); void d.accept(); });
  await page.reload();
  expect(asked).toEqual(["beforeunload"]);
  await expect(text).toHaveValue(SHOP);
});

test("an error in one text outlives a run in the other, and Undo takes it away last", async ({ page }) => {
  const text = await open(page);
  await text.fill(SHOP);
  await page.getByRole("tab", { name: "Arch" }).click();
  const arch = page.getByTestId("arch-text");
  const good = await arch.inputValue();
  await arch.fill(`${good}zon`);
  await expect(page.getByTestId("arch-refused")).toBeVisible();
  await page.getByRole("tab", { name: "Model" }).click();
  await text.fill(SHOP + GUEST);
  await expect(node(page, /^Guest/)).toBeVisible();
  await expect(page.getByTestId("arch-refused")).toBeVisible();

  // The error is out of sight, so the steps of the model go first.
  for (const before of [SHOP, ""]) {
    await undo(page).click();
    await expect(text).toHaveValue(before);
    await expect(page.getByTestId("arch-refused")).toBeVisible();
  }
  await undo(page).click();
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);
  await expect(undo(page)).toBeDisabled();
});

test("FR-008: an example is loaded at once without a model; with one, archline asks", async ({ page }) => {
  const text = await open(page);
  const load = page.getByRole("button", { name: "Load", exact: true });
  await load.click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  await page.getByRole("radio", { name: "Microservices" }).click();
  const mine = `${await text.inputValue()}\n${GUEST}`;
  await text.fill(mine);
  await expect(node(page, /^Guest/)).toBeVisible();

  const ask = page.getByRole("alertdialog");
  await load.click();
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(text).toHaveValue(mine);

  await load.click();
  await ask.getByRole("button", { name: "Keep the architecture" }).click();
  await expect(node(page, /^Guest/)).toHaveCount(0);
  await expect(page.getByTestId("style-label")).toContainText("microservices");

  // "Start again" clears the choices about a model's parts, as an import always did.
  await page.getByRole("tab", { name: "Arch" }).click();
  await page.getByTestId("arch-text").fill(`${await page.getByTestId("arch-text").inputValue()}scale TweetFeed fixed 3\n`);
  await page.getByRole("tab", { name: "Model" }).click();
  await load.click();
  await ask.getByRole("button", { name: "Start again" }).click();
  await expect.poll(async () => (await saved(page)).arch).not.toContain("scale TweetFeed");
  expect((await saved(page)).history).toEqual([]);

  // A file with an error goes in the box, and the diagram stays.
  await page.locator('input[type=file][accept^=".dsl"]').setInputFiles({ name: "bad.dsl", mimeType: "text/plain", buffer: Buffer.from("actor") });
  await ask.getByRole("button", { name: "Keep the architecture" }).click();
  await expect(text).toHaveValue("actor");
  await expect(page.getByTestId("import-error")).toBeVisible();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
});

test("over the drawing the model's error is only what is wrong and its line", async ({ page }) => {
  const text = await open(page);
  await text.fill(`${SHOP}\nactor`);
  await expect(page.getByTestId("import-error")).toContainText("Write it as in actor Customer");
  await expect(page.getByTestId("model-refused")).toContainText(/"actor" needs more after it \(line \d+\)$/);
});

test("a press on the error's line selects it in the text and brings it into view, in both tabs", async ({ page }) => {
  const text = await open(page);
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  const selected = (id: string) => page.getByTestId(id).evaluate((e) => {
    const box = e as HTMLTextAreaElement;
    return { text: box.value.slice(box.selectionStart, box.selectionEnd), scrolled: box.scrollTop > 0 && box.scrollTop < box.scrollHeight - box.clientHeight, focused: document.activeElement === box };
  });
  const last = { scrolled: true, focused: true };
  // In the middle of a text whose long lines wrap, so neither end of the scrolling is right.
  await text.fill(`${await text.inputValue()}\nactor\n${"// a note\n".repeat(80)}`);
  await text.evaluate((e) => (e.scrollTop = 0));
  await page.getByRole("button", { name: /^Show line \d+/ }).click();
  expect(await selected("eventline-text")).toEqual({ ...last, text: "actor" });

  await page.getByRole("tab", { name: "Arch" }).click();
  const arch = page.getByTestId("arch-text");
  await arch.fill(`${await arch.inputValue()}${"\n".repeat(60)}zon\n${"\n".repeat(60)}`);
  await arch.evaluate((e) => (e.scrollTop = 0));
  await page.getByTestId("arch-diagnostic").click();
  expect(await selected("arch-text")).toEqual({ ...last, text: "zon" });
});
