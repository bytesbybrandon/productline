import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_ARCH, encodeShare, importEventlineDsl, decodeDocument, DOC_VERSION } from "archline-axi";
import eventline from "eventline-axi/parser";
import { MODEL_KEY, billing, board, box, modelText, nodeNamed, nodes, openProjects, projectId, record, savedState, seed, selected, storage, stored, withArchitecture, pressOption, expectOption } from "./helpers";

// Spec 084 User Stories 1 and 2: a project's link, out and in.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
const { parse } = eventline;
const enc = (text: string) => Buffer.from(text).toString("base64url");
const play = (text: string, view = "") => `#play=${enc(text)}${view}`;
const share = (p: object) => `#share=${enc(JSON.stringify({ v: 1, ...p }))}`;
const message = (page: Page) => page.locator("[data-sonner-toast]").first();
// On a phone Architecture has the line twice: in its panel, and over the drawing that the panel hides.
const fromLink = (page: Page) => page.getByTestId("from-link").filter({ visible: true }).first();
const press = async (page: Page) => (await openProjects(page)).getByRole("menuitem", { name: /^Copy link/ }).click();
async function copied(page: Page) {
  await press(page);
  await expect(message(page)).toContainText("Link copied.");
  return new URL(await page.evaluate(() => navigator.clipboard.readText()));
}
/** A visit on a new page: a hash alone would only change the address of the one that is open. */
async function visit(page: Page, hash: string) {
  await page.goto("about:blank");
  await page.goto(`./${hash}`);
}
const ARCH = { on: true, rev: 3, text: `${DEFAULT_ARCH}cache OverdueInvoices redis ttl 5m\n`, positions: { "el:read-model:billing.overdueinvoices": { x: 640, y: 220 } } };
/** Every stored record and the index. */
const records = async (page: Page) => Object.entries(await storage(page)).filter(([k]) => k.startsWith("eventline.app.v1.")).sort();

test("1.1 and 1.8: a Model-only link holds the last key, and opens in another browser as a draft", async ({ page, browser, baseURL }) => {
  await seed(page, [record("a", billing, { name: "BillingPlatform" })], "#project=a");
  await modelText(page).fill(`${billing}// typed now\n`);
  const link = await copied(page);
  expect(link.hash).toMatch(/^#play=[\w-]+$/);
  await expect(message(page)).toContainText("Anyone with the link can read this project.");
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto(link.href);
  await expect(modelText(other)).toHaveValue(`${billing}// typed now\n`);
  await expect(savedState(other)).toHaveAttribute("data-state", "Draft");
  await expect(fromLink(other)).toContainText("came from a link and is not saved");
  await expect(fromLink(other)).not.toContainText("already here");
  expect(await records(other)).toEqual([["eventline.app.v1.index", "[]"]]);
  expect(await storage(other)).not.toHaveProperty("productline.v1.meta");
  await other.context().close();
});

test("1.2: name, .arch text and moved boxes come along, with the side that was on screen", async ({ page, browser, baseURL }) => {
  await seed(page, [record("a", billing, { name: "Our bills", project: { v: 1, architecture: ARCH } })], "#project=a&side=architecture");
  await expect(nodes(page).first()).toBeVisible();
  const link = await copied(page);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto(link.href);
  await expect(nodes(other).first()).toBeVisible();
  await expect(fromLink(other)).toBeVisible();
  await expect(other.getByTestId("project-name")).toHaveText("Our bills");
  // The sides change without saving, by the switch and by Back, and a reload keeps both the draft and the side.
  await other.getByTestId("side-switch").getByRole("button", { name: "Model" }).click();
  await expect(modelText(other)).toHaveValue(billing);
  expect(await records(other)).toEqual([["eventline.app.v1.index", "[]"]]);
  expect(await storage(other)).not.toHaveProperty("productline.v1.meta");
  await other.goBack();
  await expect(nodes(other).first()).toBeVisible();
  await other.reload();
  await expect(nodes(other).first()).toBeVisible();
  await fromLink(other).getByRole("button", { name: "Save" }).click();
  await expect(other).toHaveURL(/#project=[\w-]+&side=architecture$/);
  await expect(fromLink(other)).toHaveCount(0);
  const kept = await stored(other, await projectId(other));
  expect(kept).toMatchObject({ name: "Our bills", text: billing, project: { architecture: { on: true, text: ARCH.text, positions: ARCH.positions } } });
  await other.context().close();
});

test("the link opens on the side it was copied on, and for Screens on the same screen, state and level", async ({ page, browser, baseURL }) => {
  const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
  const side = (at: Page, name: string) => at.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name });
  await seed(page, [record("a", library, { project: { v: 1, architecture: { ...ARCH, text: DEFAULT_ARCH, positions: {} }, screens: { on: true } } })], "#project=a&side=screens");
  await page.locator(".tabs").getByRole("button", { name: "ToolPage" }).click();
  await page.getByText("Full design").click();
  await page.getByRole("button", { name: "LOAN_LIMIT", exact: true }).click();
  const place = "&side=screens&level=design&screen=ToolPage&state=";
  await expect.poll(() => new URL(page.url()).hash).toContain(place);
  const said = new URL(page.url()).hash.replace("#project=a", "");
  const opened = async () => {
    const link = await copied(page);
    const other = await (await browser.newContext({ baseURL })).newPage();
    await other.goto(link.href);
    return { hash: link.hash, other };
  };
  const screens = await opened();
  expect(screens.hash.endsWith(said)).toBe(true);
  await expect(screens.other.locator(".cap b")).toHaveText("ToolPage");
  await expect(screens.other.getByRole("button", { name: "LOAN_LIMIT", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(screens.other.getByRole("radio", { name: "Full design" })).toBeChecked();
  await screens.other.context().close();
  // The other sides leave the place in Screens out.
  await side(page, "Architecture").click();
  await expect(nodes(page).first()).toBeVisible();
  const architecture = await opened();
  expect(architecture.hash).toMatch(/^#share=[\w-]+&side=architecture$/);
  await expect(nodes(architecture.other).first()).toBeVisible();
  await architecture.other.context().close();
  await side(page, "Model").click();
  await expect(board(page)).toBeVisible();
  const model = await opened();
  expect(model.hash).toMatch(/^#share=[\w-]+$/);
  await expect(board(model.other)).toBeVisible();
  await model.other.context().close();
});

test("1.3: a hidden Architecture stays out, and the message says so", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "BillingPlatform", project: { v: 1, architecture: { ...ARCH, on: false } } })], "#project=a");
  const link = await copied(page);
  expect(link.hash).toBe(play(billing));
  await expect(message(page)).toContainText("Architecture is hidden, so the link leaves it out.");
});

test("a project whose Architecture cannot be read is shared as its Model", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "BillingPlatform", project: { v: 2, architecture: { on: true } } })], "#project=a");
  expect((await copied(page)).hash).toBe(play(billing));
  await expect(message(page)).toContainText("Architecture cannot be read, so the link leaves it out.");
});

test("1.4: a long link is copied with its length, and the project file is offered", async ({ page }) => {
  const long = `${billing}// ${"x".repeat(6000)}\n`;
  await seed(page, [record("a", long, { name: "Über Straße" })], "#project=a");
  const link = await copied(page);
  await expect(message(page)).toContainText(`${link.href.length.toLocaleString("en")} characters long`);
  const [file] = await Promise.all([page.waitForEvent("download"), message(page).getByRole("button", { name: "Project file" }).click()]);
  expect(file.suggestedFilename()).toBe("Über Straße.productline.json");
  expect(JSON.parse(fs.readFileSync(await file.path(), "utf8"))).toEqual({ productline: 1, name: "Über Straße", text: long });
});

test("1.5: a project too big for a link is not copied, and its file is offered", async ({ page }) => {
  await seed(page, [record("a", `${billing}// ${"x".repeat(800_000)}\n`)], "#project=a");
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  await press(page);
  const dialog = page.getByTestId("link-dialog");
  await expect(dialog).toContainText("too big for a link");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("before");
  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Project file" }).click()]);
  expect(file.suggestedFilename()).toBe("a.productline.json");
  await expect(dialog).toHaveCount(0);
});

test("1.6: an empty model has no link, and the menu says why", async ({ page }) => {
  await seed(page, [record("a", "// nothing\n")], "#project=a");
  const item = (await openProjects(page)).getByRole("menuitem", { name: "Copy link: write a model first" });
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  await item.click({ force: true });
  await expect(item).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("before");
});

test("1.7: a blocked clipboard shows the link to copy by hand", async ({ page }) => {
  await page.addInitScript(() => (navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError"))));
  await seed(page, [record("a", billing, { name: "BillingPlatform" })], "#project=a");
  await press(page);
  const field = page.getByRole("textbox", { name: "Link", exact: true });
  await expect(field).toBeFocused();
  expect(new URL(await field.inputValue()).hash).toBe(play(billing));
  await expect(page.getByTestId("link-dialog")).toContainText("Anyone with the link can read this project.");
});

test("decision 6: a renamed Model-only project keeps its name, and its link finds it on the sender's own browser", async ({ page, browser, baseURL }) => {
  await seed(page, [record("a", billing, { name: "Our bills" })], "#project=a");
  const link = await copied(page);
  const before = await records(page);
  await visit(page, link.hash);
  await expect(page).toHaveURL(/#project=a$/);
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
  expect(await records(page)).toEqual(before);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto(link.href);
  await expect(other.getByTestId("project-name")).toHaveText("Our bills");
  await other.context().close();
});

test("FR-005: a link shows the same diagram, box and checks", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "Bills" })], "#project=a");
  await box(page, "cmd:refundInvoice").click();
  await pressOption(page, "Links");
  const link = await copied(page);
  expect(link.hash).toMatch(/&n=cmd%3ArefundInvoice&links=1$/);
  await page.evaluate(() => localStorage.clear());
  await visit(page, link.hash);
  await expect.poll(() => selected(page)).toEqual(["cmd:refundInvoice"]);
  await expectOption(page, "Links", true);
  // The box belongs to the diagram that the link named.
  await expect(page).toHaveURL(/&n=cmd%3ArefundInvoice/);
  await page.getByRole("tab", { name: "Context", exact: true }).click();
  await expect(page).toHaveURL(/&d=context&links=1/);
  await expect(page).not.toHaveURL(/&n=/);
  await visit(page, play(billing, "&d=contextmap&p=opinionated"));
  await expect(page.getByRole("tab", { name: "Context map" })).toHaveAttribute("aria-selected", "true");
});

test("FR-005: a box named by a link to a large model is drawn, not hidden behind the overview", async ({ page }) => {
  const large = fs.readFileSync(new URL("./fixtures/model-large.dsl", import.meta.url), "utf8");
  await page.goto(`./${play(large, "&n=cmd%3AaddStockItem")}`);
  await expect.poll(() => selected(page)).toEqual(["cmd:addStockItem"]);
});

for (const mode of ["light", "dark"]) {
  test(`a link never changes the reader's own choices, in ${mode} mode`, async ({ page }) => {
    const mine = { mode, looseEnds: "on", split: "50", lightBoard: mode === "light" ? "off" : "on" };
    await page.goto("./");
    await page.evaluate((c) => Object.entries(c).forEach(([k, v]) => localStorage.setItem(`productline.v1.ui.${k}`, v)), mine);
    const [before, paper] = [await storage(page), mode === "dark" ? "rgb(13, 20, 48)" : "rgb(249, 249, 246)"];
    for (const view of ["", "&d=flow&links=1&p=slicerm&side=architecture", "&d=nothing&n=nothing&p=nothing&side=nothing&mode=other&links=2"]) {
      await visit(page, play(billing, view));
      await expect(board(page).locator("svg")).toBeVisible();
      await expect(page.locator("body")).toHaveCSS("background-color", paper);
      await expectOption(page, "Light drawing", mine.lightBoard === "on");
      expect(await storage(page)).toEqual(before);
    }
  });
}

test("2.1, 2.2, 2.3 and 2.5: a link changes no stored project; the first change saves a new one beside it", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "BillingPlatform" }), record("b", "system Other {}\n")]);
  const before = await records(page);
  const edited = `${billing}// theirs\n`;
  await visit(page, play(edited));
  await expect(modelText(page)).toHaveValue(edited);
  await expect(fromLink(page)).toContainText("A project named BillingPlatform is already here; saving keeps both.");
  await page.reload();
  await expect(modelText(page)).toHaveValue(edited);
  await expect(page).toHaveURL(new RegExp(play(edited)));
  expect(await records(page)).toEqual(before);
  await modelText(page).fill(`${edited}// mine\n`);
  const id = await projectId(page);
  await expect(fromLink(page)).toHaveCount(0);
  await expect.poll(async () => (await stored(page, id)).text).toBe(`${edited}// mine\n`);
  const after = new Map(await records(page));
  for (const [key, value] of before.filter(([k]) => k.startsWith(MODEL_KEY))) expect(after.get(key)).toBe(value);
});

test("2.6: a link followed in an open tab saves the text first, and waits when that fails", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "Bills" })], "#project=a");
  await modelText(page).fill(`${billing}// kept\n`);
  await page.evaluate((h) => (location.hash = h), play("system Theirs {}\nA -> go(id)\n  --[default]--> [went { id }]\n"));
  await expect(page.getByTestId("project-name")).toHaveText("Theirs");
  expect((await stored(page, "a")).text).toBe(`${billing}// kept\n`);

  await page.evaluate(() => (location.hash = "#project=a"));
  await expect(modelText(page)).toHaveValue(`${billing}// kept\n`);
  await page.evaluate(() => (Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }));
  await modelText(page).fill(`${billing}// held\n`);
  for (const again of [1, 2]) {
    await page.evaluate((h) => (location.hash = h), play(`system Theirs${again} {}\n`));
    await expect(page.getByTestId("link-refused")).toContainText("what is on screen is not saved");
    await expect(modelText(page)).toHaveValue(`${billing}// held\n`);
    await expect(page).toHaveURL(/#project=a$/);
    await page.getByRole("button", { name: "OK" }).click();
    await expect(page.getByTestId("link-refused")).toHaveCount(0);
  }
});

for (const [why, hash, words] of [
  ["damaged", "#play=!!", "damaged"],
  ["cut", "#share=eyJ2Ijox", "damaged"],
  ["too big", `#play=${"A".repeat(1024 * 1024 + 1)}`, "over 1 MB"],
]) {
  test(`2.7: a ${why} link is explained, and the last project opens`, async ({ page }) => {
    await seed(page, [record("a", billing), record("b", "system Other {}\n")], "#project=b");
    await expect(modelText(page)).toHaveValue("system Other {}\n");
    const before = await records(page);
    await visit(page, hash);
    await expect(page.getByTestId("link-refused")).toContainText(words);
    await expect(modelText(page)).toHaveValue("system Other {}\n");
    await expect(page).toHaveURL(/#project=b$/);
    // The same in the open tab.
    await page.getByRole("button", { name: "OK" }).click();
    await page.evaluate((h) => (location.hash = h), hash);
    await expect(page.getByTestId("link-refused")).toContainText(words);
    await expect(page).toHaveURL(/#project=b$/);
    expect(await records(page)).toEqual(before);
  });
}

test("2.8: archline's link opens with its timeline, and eventline's address of a saved model opens that model", async ({ page }) => {
  const source = importEventlineDsl(billing, { parse, name: "billing.dsl" }).value!.source;
  const changes = { nodesAdded: [], nodesRemoved: [], nodesChanged: [], groupsAdded: [], groupsRemoved: [], edgesAdded: 0, edgesRemoved: 0, edgesChanged: 0 };
  const entry = { id: "e1", at: "2026-12-01T10:00:00.000Z", name: "First", summary: null, lines: { added: [], removed: [] }, changes };
  const read = decodeDocument(JSON.stringify({ version: DOC_VERSION, arch: ARCH.text, source, positions: ARCH.positions, history: [entry] }), { parse });
  await page.goto(`./#m=${encodeShare(read.value!)}`);
  await expect(fromLink(page)).toBeVisible();
  await fromLink(page).getByRole("button", { name: "Save" }).click();
  expect((await stored(page, await projectId(page))).project.architecture).toMatchObject({ text: ARCH.text, positions: ARCH.positions, timeline: [entry] });
  const id = "01900000-0000-4000-8000-000000000001";
  await seed(page, [record(id, "system Old {}\n")], `#m=${id}&d=context`);
  await expect(modelText(page)).toHaveValue("system Old {}\n");
  await expect(page).toHaveURL(new RegExp(`#project=${id}&d=context$`));
  await expect(page.getByRole("tab", { selected: true })).toHaveText("Context");
});

test("2.9 and FR-012: an error in the text or the .arch is shown, and markup in a link is text", async ({ page }) => {
  await page.goto(`./${play("User -> \n")}`);
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "error");
  const name = "<img src=x onerror=window.hit=1>";
  await visit(page, `${share({ name, text: billing, architecture: { text: "nonsense here\n", positions: {} } })}&side=architecture`);
  await expect(page.getByTestId("arch-refused")).toBeVisible();
  await expect(page.getByTestId("project-name")).toHaveText(name);
  expect(await page.evaluate(() => (window as unknown as { hit?: number }).hit)).toBeUndefined();
});

test("undo after the first change goes back to what the link held, and a skip link leaves the draft's address", async ({ page }) => {
  const link = share({ name: "Bills", text: billing, architecture: { text: ARCH.text, positions: {} } });
  await page.goto(`./${link}&side=architecture`);
  await expect(nodeNamed(page, "InvoiceStatus")).toBeVisible();
  await page.evaluate(() => (location.hash = "#diagram-region"));
  await expect(page).toHaveURL(new RegExp(`${link}&side=architecture$`));
  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(page).toHaveURL(/#project=/);
  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).first().click();
  await expect.poll(async () => (await stored(page, await projectId(page))).project.architecture.text).toBe(ARCH.text);
});

for (const width of [320, 390, 1280, 1440]) {
  test(`the line, the menu and the dialog fit at ${width} px, on both sides`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => (navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError"))));
    const name = "W".repeat(120);
    for (const side of ["model", "architecture"]) {
      await visit(page, `${share({ name, text: billing, architecture: { text: ARCH.text, positions: {} } })}&side=${side}`);
      await expect(fromLink(page)).toBeInViewport();
      await fromLink(page).getByRole("button", { name: "Save" }).click({ trial: true }); // nothing lies over it
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await press(page);
      const at = (await page.getByTestId("link-dialog").boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(width);
    }
  });
}
