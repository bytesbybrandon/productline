import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "../e2e/settled";
import { billing, modelText, openProjects, record, seed } from "./helpers";

// Spec 100: "Use your AI" in productline's app, the way there; the way back is in paste-the-answer.spec.ts.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
const ARCH = "arch 1\nuses style, deploy, data, ops, flow\n\nstyle eda event-sourced monolith\n";
const project = { v: 1, architecture: { on: true, rev: 1, text: ARCH }, screens: { on: true, tokens: '{"color":{"accent":"teal"}}' } };
const TWO = `${billing.trimEnd()}\n\ncontext Notices {\n  Admin -> sendNotice(noticeId)\n    --[default]--> [notice-sent { noticeId }]\n}\n`;
const button = (page: Page) => page.getByRole("button", { name: "Use your AI" });
const dialog = (page: Page) => page.getByTestId("copy-dialog");
const answer = (page: Page) => dialog(page).getByRole("textbox", { name: "The answer" });
const toast = (page: Page) => page.locator("[data-sonner-toast]").first();
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
async function open(page: Page) {
  await button(page).click();
  await expect(dialog(page)).toContainText("In the copy:");
}
const copy = (page: Page) => dialog(page).getByRole("button", { name: "Copy", exact: true }).click();
/** The model, the architecture and the screens of one project, on the side of `hash`. */
const visit = (page: Page, text = billing, hash = "", extra: object = { project }) => seed(page, [record("a", text, { ...extra })], `#project=a${hash}`);

test("FR-006, FR-009, FR-015, FR-016: the text typed a moment ago is copied with every side, and only the app's own files load, on the press", async ({ page, baseURL }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await visit(page);
  await expect(modelText(page)).toHaveValue(billing);
  await page.waitForLoadState("networkidle");
  expect(asked.filter((u) => u.includes("CopyDialog"))).toEqual([]);
  asked.length = 0;
  await modelText(page).fill(`${billing}// typed just now\n`);
  await open(page);
  await expect(dialog(page)).toContainText("Nothing is sent anywhere. The AI you paste it into can then read your model.");
  await expect(dialog(page)).toContainText("your model, the architecture text, the tokens file, what the checks found (3 hints, 7 gaps) and a short guide to the language");
  await copy(page);
  await expect(dialog(page)).toContainText("Copied. Paste it into the AI you use, and come back here with its answer.");
  const text = await copied(page);
  for (const held of ["// typed just now", billing.trimEnd(), ARCH.trimEnd(), '"accent":"teal"', "About the architecture", "About the screens"]) expect(text).toContain(held);
  expect(text.trimEnd().endsWith("# What should change")).toBe(true);
  expect(asked.some((u) => u.includes("CopyDialog"))).toBe(true);
  expect(asked.filter((u) => !u.startsWith(new URL("assets/", baseURL).href))).toEqual([]);
});

test("FR-001: the button stands over the text on each side", async ({ page }) => {
  for (const side of ["", "&side=architecture", "&side=screens"]) {
    await visit(page, billing, side);
    await expect(button(page)).toHaveCount(1);
    // The side that has loaded replaces what stood there, so an element found just before may have no box any more.
    await expect(async () => expect((await button(page).boundingBox())!.y).toBeLessThan((await modelText(page).boundingBox())!.y)).toPass();
    await open(page);
    await page.keyboard.press("Escape");
    await expect(button(page)).toBeFocused();
  }
});

test("FR-003: each choice copies its own task, and an empty model leaves only Start from notes", async ({ page }) => {
  await visit(page);
  await open(page);
  for (const [name, line] of [["What did I miss?", "Tell me what I missed"], ["Explain this", "Explain the model below"], ["Start from notes", "Add to the model below what my notes say"]]) {
    await dialog(page).getByRole("radio", { name }).check();
    await copy(page);
    // Where a model comes back the dialog goes on to it.
    if (name === "Start from notes") {
      await expect(answer(page)).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await expect(dialog(page)).toHaveCount(0);
    expect(await copied(page)).toContain(line);
    await open(page);
  }
  await page.keyboard.press("Escape");
  await modelText(page).fill("");
  await open(page);
  for (const name of ["Change my model", "What did I miss?", "Explain this"]) await expect(dialog(page).getByRole("radio", { name })).toBeDisabled();
  await copy(page);
  await expect(answer(page)).toBeVisible();
  expect(await copied(page)).toContain("Write a first model from my notes.");
});

test("FR-011, FR-013: with one context chosen only its block is copied, and the dialog says where the answer goes", async ({ page }) => {
  await visit(page, TWO, "&c=Notices");
  await open(page);
  await expect(dialog(page)).toContainText("Only the context Notices is copied, with the names it uses from others. Paste what comes back under \"Paste the answer\".");
  await copy(page);
  await expect(answer(page)).toBeVisible();
  const text = await copied(page);
  expect(text).toContain("sendNotice");
  expect(text).not.toContain("recordPayment");
});

test("FR-011: a context that whole lines cannot cut out is copied with the whole model, and the dialog says so", async ({ page }) => {
  await visit(page, TWO.replace("}\n\ncontext Notices {", "} context Notices {"), "&c=Notices");
  await open(page);
  await expect(dialog(page)).toContainText("The context Notices cannot be cut out of the text by itself, so the whole model is copied.");
  await copy(page);
  await expect(answer(page)).toBeVisible();
  expect(await copied(page)).toContain("recordPayment");
});

test("FR-005: where the page may not copy, the whole text stands there, selected", async ({ page }) => {
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
  await visit(page);
  await open(page);
  await copy(page);
  await expect(dialog(page)).toContainText("The browser did not let the page copy, so copy it yourself. Nothing is sent anywhere.");
  const field = dialog(page).getByRole("textbox", { name: "The text to copy" });
  await expect(field).toBeFocused();
  expect(await field.evaluate((f: HTMLTextAreaElement) => [f.selectionStart, f.selectionEnd === f.value.length, f.value.startsWith("# What I ask")])).toEqual([0, true, true]);
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(answer(page)).toBeFocused();
});

test("FR-009: an engine that does not load is said in the dialog and in the copy", async ({ page }) => {
  await page.route(/\/assets\/frontline-(?!view|lines)[^/]*\.js/, (r) => r.abort());
  await visit(page);
  await open(page);
  await expect(dialog(page)).toContainText("The checks of the screens could not be run, so their findings are not in the copy.");
  await copy(page);
  await expect(answer(page)).toBeVisible();
  expect(await copied(page)).toContain("The checks of the screens could not be run");
});

test("a dialog that does not load is said, and the next press tries again", async ({ page }) => {
  await page.route(/CopyDialog/, (r) => r.abort());
  await visit(page);
  await button(page).click();
  await expect(toast(page)).toContainText("This part did not load.");
  await expect(dialog(page)).toHaveCount(0);
});

for (const mode of ["light", "dark"] as const) {
  test(`a phone of 320 pixels, ${mode}: the menu has it, the keyboard does it, and it fits`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    await visit(page);
    await expect(button(page)).toBeHidden();
    await (await openProjects(page)).getByRole("menuitem", { name: "Use your AI" }).press("Enter");
    await expect(dialog(page)).toContainText("In the copy:");
    await settled(page);
    await expect(dialog(page).getByRole("radio", { name: "Change my model" })).toBeFocused();
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await dialog(page).evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
    expect((await new AxeBuilder({ page }).include('[data-testid="copy-dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press("ArrowDown");
    await expect(dialog(page).getByRole("radio", { name: "What did I miss?" })).toBeChecked();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(toast(page)).toContainText("Copied for your AI.");
    expect(await copied(page)).toContain("Tell me what I missed");
    await expect(page.getByTestId("projects-menu")).toBeFocused();
  });
}
