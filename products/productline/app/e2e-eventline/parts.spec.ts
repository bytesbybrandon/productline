import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "../e2e/settled";
import { MODEL_KEY, billing, board, litLines, modelText, openProjects, projectId, savedState, stored, undoButton } from "../e2e-productline/helpers";
import { enc, keptByToday, root, visit } from "./helpers";

// Spec 099: that productline's parts are connected here, and what is true of this app alone.
const large = fs.readFileSync(new URL("../e2e-productline/fixtures/model-large.dsl", import.meta.url), "utf8");
const cards = (page: Page) => page.getByTestId("overview").getByRole("button");
const saved = (text: string) => keptByToday((s) => void s.create({ text }));
const idOf = (kept: Record<string, string>) => Object.keys(kept).find((k) => k.startsWith(MODEL_KEY))!.slice(MODEL_KEY.length);
/** The saved model with the parts that only productline shows. */
function withParts(text: string) {
  const kept = saved(text);
  const id = idOf(kept);
  const project = { v: 1, architecture: { on: true, rev: 1, text: "arch 1\n", positions: {} }, screens: { on: true } };
  return { id, kept: { ...kept, [MODEL_KEY + id]: JSON.stringify({ ...JSON.parse(kept[MODEL_KEY + id]), project }) } };
}
const pick = async (page: Page, item: RegExp | string) => (await openProjects(page)).getByRole("menuitem", { name: item }).click();
async function download(page: Page, item: RegExp | string) {
  const [file] = await Promise.all([page.waitForEvent("download"), pick(page, item)]);
  return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}

/** Words about what only productline shows. */
const OTHERS = /architecture|screens|productline|archline|frontline|\.arch\b|tokens|\bprojects?\b/i;
/** All that the page says, the names of its controls included; the model's own words are in a field, which innerText leaves out. */
const said = (page: Page) =>
  page.evaluate(() => {
    const names = [...document.querySelectorAll("[aria-label], [title], [placeholder]")].flatMap((e) => ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a) ?? ""));
    return `${document.body.innerText}\n${names.join("\n")}`;
  });

test("the text, the drawing, undo and the checks work on one model", async ({ page }) => {
  const kept = saved(billing);
  await visit(page, kept, `#m=${idOf(kept)}`);
  await board(page).locator(".nd[data-id^='cmd:']").first().click();
  expect((await litLines(page)).length).toBeGreaterThan(0);
  await modelText(page).fill(`${billing}\nnot a statement\n`);
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "error");
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(billing);
  await expect(page.getByTestId("findings").locator("summary")).toContainText("Checks:");
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
});

test("#372: a large model opens on the list of its contexts, one opens from there, and a link leads to it", async ({ page }) => {
  const kept = saved(large);
  await visit(page, kept, `#m=${idOf(kept)}`);
  await expect(cards(page)).toHaveCount(20);
  // No diagram is chosen on the overview, for the eye and for a screen reader; the Context field says where one is.
  await expect(page.getByRole("tab", { selected: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Context" })).toHaveValue("overview");
  await page.getByTestId("overview").getByRole("button", { name: /^Payments\b/ }).click();
  await expect(page.getByTestId("context")).toHaveValue(/payments/i);
  await expect(board(page)).toBeVisible();
  await expect(page).toHaveURL(/&c=Payments/);
  const address = new URL(page.url()).hash;
  await visit(page, kept, address);
  await expect(page.getByTestId("context")).toHaveValue(/payments/i);
  await visit(page, {}, `#play=${enc(large)}&c=Payments`);
  await expect(page.getByTestId("context")).toHaveValue(/payments/i);
});

test("no word of the page is about the other two sides, and nothing adds one", async ({ page }) => {
  const { id, kept } = withParts(billing);
  await visit(page, kept, `#project=${id}`);
  await expect(board(page)).toBeVisible();
  await openProjects(page);
  await expect(page.getByRole("menuitem")).toHaveText([
    "New model", "Open files", "Practice", "Copy link", "Download model", /^Export all/, "Docs", "Privacy", /^Open BillingPlatform/, "", "", "",
  ]);
  expect(await said(page)).not.toMatch(OTHERS);
});

// archline's engine checks a kept Architecture and writes its history; what it says is for the page that shows one.
for (const [name, architecture] of Object.entries({
  "has a line with an error": { on: true, rev: 1, text: "arch 1\nnonsense here\n", positions: { "el:gone": { x: 1, y: 2 } } },
  "is damaged": { on: "yes", rev: 0, text: 5 },
  "is of a newer version": null,
}))
  test(`a kept Architecture that ${name} shows no word of itself, and an edit of the model leaves it as it was`, async ({ page }) => {
    const { id, kept } = withParts(billing);
    const record = JSON.parse(kept[MODEL_KEY + id]);
    record.project = architecture ? { v: 1, architecture } : { v: 2, more: "of it" };
    await visit(page, { ...kept, [MODEL_KEY + id]: JSON.stringify(record) }, `#m=${id}`);
    await expect(board(page)).toBeVisible();
    expect(await said(page)).not.toMatch(OTHERS);
    await modelText(page).fill(`${billing}\nnot a statement\n`);
    await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "error");
    expect(await said(page)).not.toMatch(OTHERS);
    await modelText(page).fill(`// more\n${billing}`);
    await expect.poll(async () => (await stored(page, id)).text).toBe(`// more\n${billing}`);
    expect(await said(page)).not.toMatch(OTHERS);
    const { project } = await stored(page, id);
    // Its history may gain the edit of the model, as in productline; nothing else changes.
    if (project.architecture) delete project.architecture.timeline;
    expect(project).toEqual(record.project);
  });

test("FR-007: Copy link holds the model alone", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard; the next test covers the others");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { id, kept } = withParts(billing);
  await visit(page, kept, `#project=${id}`);
  await pick(page, "Copy link");
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("Anyone with the link can read this model.");
  expect(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash).toBe(`#play=${enc(billing)}`);
});

test("FR-007: where the page may not copy, the same link stands there to copy by hand, and Download model holds the model alone", async ({ page }) => {
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
  const { id, kept } = withParts(billing);
  await visit(page, kept, `#project=${id}`);
  await pick(page, "Copy link");
  const dialog = page.getByTestId("link-dialog");
  await expect(dialog).toContainText("Anyone with the link can read this model.");
  const field = dialog.getByRole("textbox", { name: "Link" });
  expect(new URL(await field.inputValue()).hash).toBe(`#play=${enc(billing)}`);
  await expect(field).toBeFocused();
  expect(await field.evaluate((f: HTMLInputElement) => f.selectionEnd! - f.selectionStart!)).toBe((await field.inputValue()).length);
  await dialog.getByRole("button", { name: "Close" }).first().click();
  const file = await download(page, "Download model");
  expect([file.name, file.bytes.toString()]).toEqual(["BillingPlatform.dsl", billing]);
});

test("FR-009: Export all holds every part, and its files bring the model back with them", async ({ page }) => {
  const { id, kept } = withParts(billing);
  await visit(page, kept, `#project=${id}`);
  const zip = await download(page, /^Export all/);
  expect(zip.name).toBe("eventline-models.zip");
  const text = zip.bytes.toString();
  expect(text).toContain("models/BillingPlatform.productline.json");
  const json = /\{"productline":1.*?\}(?=PK)/s.exec(text)![0];
  await visit(page, {});
  await page.getByTestId("open-files").setInputFiles({ name: "BillingPlatform.productline.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(modelText(page)).toHaveValue(billing);
  const { project } = await stored(page, await projectId(page));
  expect(project.architecture.text).toBe("arch 1\n");
  expect(project.screens.on).toBe(true);
});

test("FR-003: a .dsl opens; a .arch file and a tokens file do not, and the reason names what does", async ({ page }) => {
  await visit(page, {});
  const file = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await page.getByTestId("open-files").setInputFiles([file("bills.dsl", billing), file("bills.arch", "arch 1\n"), file("look.tokens.json", '{"a":{"$value":"#fff"}}'), file("other.json", '{"a":1}')]);
  await expect(page.getByTestId("file-report").getByRole("listitem")).toHaveText([
    "bills.arch: this app opens .dsl files and model files",
    "other.json: this app opens .dsl files and model files",
    "look.tokens.json: this app opens .dsl files and model files",
  ]);
  expect((await stored(page, await projectId(page))).project).toBeUndefined();
});

test("the logo and Docs lead to eventline's pages", async ({ page }) => {
  await visit(page, {});
  await expect(page.getByRole("link", { name: "eventline home" })).toHaveAttribute("href", root);
  await expect((await openProjects(page)).getByRole("menuitem", { name: "Docs" })).toHaveAttribute("href", `${root}docs/`);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /eventline.*\.svg|^data:image\/svg/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "eventline");
});

test("the width of the text is the one that today's app kept, and the chosen mode stays", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await visit(page, { "eventline.app.split": "55" });
  await expect(page.getByRole("separator")).toHaveAttribute("aria-valuenow", "55");
  await page.getByRole("button", { name: /light mode/i }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("productline.v1.ui")))).toEqual([]);
});

for (const mode of ["dark", "light"]) {
  test(`in ${mode} the name of a diagram that is off can be read, and is fainter than one that is on`, async ({ page }) => {
    await visit(page, { "eventline.app.mode": mode });
    await expect(board(page)).toBeVisible();
    await settled(page);
    const ratio = (name: string) => page.getByRole("tab", { name, exact: true }).evaluate((tab) => {
      const numbers = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const paper = numbers(getComputedStyle(document.body).backgroundColor);
      const { color, opacity } = getComputedStyle(tab);
      const light = (c: number[]) => c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
      const [a, b] = [light(numbers(color).map((x, i) => x * +opacity + paper[i] * (1 - +opacity))), light(paper)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    const [off, on] = [await ratio("Flows"), await ratio("Context")];
    expect(off).toBeGreaterThanOrEqual(3);
    expect(on / off).toBeGreaterThan(1.4);
  });

  test(`in ${mode} axe finds nothing and nothing runs off the side at 320, 390 and 1280 px`, async ({ page }) => {
    const kept = saved(large);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await visit(page, { ...kept, "eventline.app.mode": mode }, `#m=${idOf(kept)}`);
      await expect(cards(page)).toHaveCount(20);
      const clean = async (where: string) => {
        await settled(page);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.flatMap((v) => v.nodes.map((n) => `${where} at ${width}: ${v.id} at ${n.target.join(" ")}: ${n.any[0]?.message ?? v.help}`))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where} at ${width}`).toBeLessThanOrEqual(0);
      };
      await clean("the overview");
      await openProjects(page);
      await clean("the menu");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("projects-list")).toHaveCount(0);
      await cards(page).first().click();
      await expect(board(page)).toBeVisible();
      await clean("a context");
      const line = await page.getByRole("banner").evaluate((h) => [getComputedStyle(h).borderBottomWidth, getComputedStyle(h).borderBottomColor]);
      expect(line, "FR-035").toEqual(["3px", "rgb(255, 212, 0)"]);
    }
  });
}
