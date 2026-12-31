import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { addArchitecture, board, hideSide, modelText, nodes, projectId, record, seed, stored, undoButton } from "./helpers";

// Screens, the third side of a project (spec 086): its place, what it draws, its corrections and Play, and its look.
const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
const pages = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const side = (page: Page, name: string) => page.getByTestId("side-switch").getByRole("button", { name });
const cover = (page: Page) => page.locator("#cover");
const gap = (page: Page, title: string) => page.locator("li.gap").filter({ hasText: title });
const tab = (page: Page, name: string) => page.locator(".tabs").getByRole("button", { name });
const one = (page: Page) => page.locator(".board .one .view");
const project = (screens: object = { on: true }) => ({ project: { v: 1, screens } });
const pageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function open(page: Page, place = "", text = library, screens?: object) {
  await seed(page, [record("a", text, project(screens))], `#project=a&side=screens${place}`);
  await expect(page.locator("#stage")).toBeVisible();
}
async function write(page: Page) {
  await gap(page, "LOAN_LIMIT has no message").getByLabel("Message people see").fill("Bring one back first.");
  await gap(page, "LOAN_LIMIT has no message").getByRole("button", { name: "Save" }).click();
  await expect(gap(page, "LOAN_LIMIT has no message")).toHaveCount(0);
}
const LINE = 'LOAN_LIMIT="Bring one back first."';

test("Add Screens opens the side, the switch offers it from every side, one Undo takes it away, and hiding keeps it", async ({ page }) => {
  await seed(page, [record("a", library)], "#project=a");
  await expect(board(page)).toBeVisible();
  await button(page, "Add Screens").click();
  await expect(tab(page, "All screens")).toHaveAttribute("aria-pressed", "true");
  await expect(side(page, "Screens")).toBeFocused();
  await expect(page).toHaveURL(/&side=screens$/);
  expect((await stored(page, "a")).project).toEqual({ v: 1, screens: { on: true } });
  await undoButton(page).click();
  await expect(board(page)).toBeVisible();
  await expect(page.getByTestId("side-switch")).toHaveCount(0);
  await button(page, "Add Screens").click();
  await addArchitecture(page).click();
  await expect(nodes(page).first()).toBeVisible();
  await page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name: "Screens" }).click();
  await expect(cover(page)).toBeVisible();
  await hideSide(page, "Screens");
  await expect(board(page)).toBeVisible();
  expect((await stored(page, "a")).project.screens).toEqual({ on: false });
});

test("a reload, Back and Forward keep the side, screen, state, level and size", async ({ page }) => {
  await open(page);
  await tab(page, "ToolPage").click();
  await page.getByText("Full design").click();
  await page.getByText("Phone", { exact: true }).click();
  await button(page, "LOAN_LIMIT").click();
  const there = async () => {
    await expect(page.locator(".cap b")).toHaveText("ToolPage");
    await expect(button(page, "LOAN_LIMIT")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("radio", { name: "Full design" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Phone" })).toBeChecked();
  };
  await there();
  await page.reload();
  await there();
  await side(page, "Model").click();
  await expect(board(page)).toBeVisible();
  await page.goBack();
  await there();
  await page.goForward();
  await expect(board(page)).toBeVisible();
});

test("typing redraws the screens, a link opens its screen, and a part and its lines find each other", async ({ page }) => {
  await open(page, "&screen=ToolPage&level=design");
  await one(page).getByRole("link", { name: "My loans" }).first().click();
  await expect(page.locator(".cap b")).toHaveText("MyLoansPage");
  await tab(page, "ToolPage").click();
  await one(page).locator(".g-part").first().hover();
  await expect(page.getByTestId("lit-line").first()).toBeVisible();
  const at = library.indexOf("suggestTool");
  await modelText(page).evaluate((el: HTMLTextAreaElement, i) => { el.focus(); el.setSelectionRange(i, i); }, at);
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Show CataloguePage" }).click();
  await expect(page.locator(".cap b")).toHaveText("CataloguePage");
  await modelText(page).fill(library.replaceAll("CataloguePage", "ShelfPage"));
  await expect(tab(page, "ShelfPage")).toBeVisible();
});

test("a correction is one step of the project's own undo, and what was typed just before it stays", async ({ page }) => {
  await open(page);
  await modelText(page).press("ControlOrMeta+End");
  await page.keyboard.type("\n// typed");
  await write(page);
  await expect(modelText(page)).toHaveValue(new RegExp(LINE));
  await expect.poll(async () => (await stored(page, "a")).text).toContain(LINE);
  await expect(page.locator(".lines b")).not.toHaveCount(0);
  await cover(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(gap(page, "LOAN_LIMIT has no message")).toBeVisible();
  await expect(modelText(page)).toHaveValue(/\/\/ typed$/);
  await expect(cover(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await write(page);
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(/\/\/ typed$/);
  await expect(modelText(page)).not.toHaveValue(new RegExp(LINE));
  await expect(cover(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(library);
});

test("typing after a correction ends the panel's Undo, and the correction shows on the Model side", async ({ page }) => {
  await open(page);
  await write(page);
  await side(page, "Model").click();
  await expect(modelText(page)).toHaveValue(new RegExp(LINE));
  await side(page, "Screens").click();
  await expect(cover(page).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await modelText(page).press("ControlOrMeta+End");
  await page.keyboard.type("\n// more");
  await expect(cover(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
});

test("a correction while the text is hidden is made, and the text stays hidden", async ({ page }) => {
  await open(page);
  await button(page, "Hide text").click();
  await expect(modelText(page)).toBeHidden();
  await write(page);
  await expect.poll(async () => (await stored(page, "a")).text).toContain(LINE);
  await expect(modelText(page)).toBeHidden();
  await button(page, "Show text").click();
  await expect(modelText(page)).toHaveValue(new RegExp(LINE));
});

test("a text that does not parse keeps the last screens and turns the controls off; after a reload the side gives the reason and the line", async ({ page }) => {
  await open(page);
  const broken = library.replace("context Lending {", "context {");
  await modelText(page).fill(broken);
  await expect(page.locator(".is-stale")).toBeVisible();
  await expect(page.locator(".say")).toContainText("The screens are from the last version that parsed.");
  await expect(page.locator("#play")).toHaveAttribute("aria-disabled", "true");
  await expect.poll(async () => (await stored(page, "a")).text).toBe(broken);
  await page.reload();
  await expect(page.locator(".blank")).toContainText("There are no screens to show.");
  await page.getByRole("button", { name: /^Go to line/ }).click();
  await expect(modelText(page)).toBeFocused();
  await modelText(page).fill(library);
  await expect(tab(page, "ToolPage")).toBeVisible();
});

test("an empty model, and one with nothing for people to see, say what to write and show no tabs", async ({ page }) => {
  await open(page, "", "");
  await expect(page.locator(".blank")).toHaveText(/^This model is empty\./);
  await expect(page.locator(".tabs")).toHaveCount(0);
  await modelText(page).fill("system S {}\n");
  await expect(page.locator(".blank")).toHaveText(/^The model names nothing for people to see yet\./);
  await expect(page.locator(".tabs")).toHaveCount(0);
});

test("a practice attempt can be looked at and played, and not corrected", async ({ page }) => {
  await seed(page, [record("a", library, { ...project(), practice: { status: "finished" } })], "#project=a&side=screens");
  await expect(tab(page, "ToolPage")).toBeVisible();
  await expect(gap(page, "LOAN_LIMIT has no message").getByRole("button", { name: "Save" })).toHaveAttribute("aria-disabled", "true");
  await page.locator("#play").click();
  await expect(page.locator(".cue")).toContainText("on ToolPage");
});

test("the side's code is asked for only when it opens, and again after a failure; typing goes on when it arrives", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/ScreensSide.*\.js/.test(r.url())) asked.push(r.url()); });
  await seed(page, [record("a", library, project())], "#project=a");
  await expect(board(page)).toBeVisible();
  expect(asked).toEqual([]);
  await page.route(/ScreensSide.*\.js/, (r) => r.abort());
  await side(page, "Screens").click();
  await expect(page.getByTestId("screens-failed")).toBeVisible();
  await expect(side(page, "Screens")).toBeFocused();
  await expect(modelText(page)).toBeEditable();
  await page.unroute(/ScreensSide.*\.js/);
  await button(page, "Try again").click();
  await expect(cover(page)).toBeVisible();
  // Who types while the code is on its way types on when it arrives.
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  await page.route(/ScreensSide.*\.js/, async (r) => { await held; await r.continue(); });
  await page.reload();
  await expect(page.getByText("Loading the screens.")).toBeVisible();
  await modelText(page).press("ControlOrMeta+End");
  await page.keyboard.type("\n// one");
  arrive();
  await expect(cover(page)).toBeVisible();
  await page.keyboard.type(" two");
  await expect(modelText(page)).toHaveValue(/\/\/ one two$/);
});

test("a flow plays to its end with the keyboard, the header stays, and an undo key takes nothing back", async ({ page }) => {
  await open(page);
  await write(page);
  const home = page.getByRole("banner").getByRole("link").first();
  const place = await home.boundingBox();
  await page.locator("#play").focus();
  await page.keyboard.press("Enter");
  const cue = page.locator(".cue");
  await expect(cue).toHaveText("You are the Member on ToolPage. Press Reserve tool.");
  await expect(cue).toBeFocused();
  await expect(modelText(page)).toBeHidden();
  await expect(cover(page)).toBeHidden();
  await expect(button(page, "Hide text")).toHaveCount(0);
  expect(await home.boundingBox()).toEqual(place); // the button is away, its place is not
  await expect(page.getByRole("banner")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cue).toBeVisible();
  await page.locator(".one .is-next").press("Enter");
  await expect(cue).toHaveText("You are the Member on MyLoansPage. The screen shows My loans.");
  await button(page, "Finish").press("Enter");
  await expect(cue).toContainText("BorrowTool is complete");
  await button(page, "Exit").press("Enter");
  await expect(page.locator("#play")).toBeFocused();
  await expect(modelText(page)).toHaveValue(new RegExp(LINE));
});

test("full screen covers the page, and Escape brings everything back", async ({ page }) => {
  await open(page, "&screen=ToolPage");
  await button(page, "Full screen").click();
  await expect.poll(() => page.locator(".one").evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })).toEqual([0, 0, 1280, 720]);
  await expect(page.locator("header[inert]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".is-full")).toHaveCount(0);
  await expect(page.locator("header[inert]")).toHaveCount(0);
});

test("a link carries the side and its screen to a browser that has nothing saved", async ({ page, browser }) => {
  await open(page, "&screen=ToolPage&level=design");
  const hash = await page.evaluate(() => {
    const m = JSON.parse(localStorage.getItem("eventline.app.v1.model.a")!);
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, name: m.name, text: m.text, screens: {} }));
    return `#share=${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}&side=screens&screen=ToolPage`;
  });
  const other = await browser.newPage();
  await other.goto(page.url().split("#")[0] + hash);
  await expect(other.locator(".cap b")).toHaveText("ToolPage");
  await tab(other, "LoanPage").click();
  await expect(other).toHaveURL(/#share=.*&side=screens&screen=LoanPage/);
  await other.close();
});

const brand = (color: string) => JSON.stringify({ color: { accent: { $value: color } }, brand: { ink: { $value: "#123456" } } });
const accent = (page: Page) => page.locator(".gen").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--t-accent"));
const tokensMenu = (page: Page) => page.locator("#tokens-menu");
async function choose(page: Page, name: string, text: string) {
  await button(page, "Tokens file").click();
  const chooser = page.waitForEvent("filechooser");
  await tokensMenu(page).getByRole("button", { name: /^Open/ }).click();
  await (await chooser).setFiles([{ name, mimeType: "application/json", buffer: Buffer.from(text) }]);
}

test("a tokens file changes only the drawn screens, is there after a reload, and goes and comes back with one Undo", async ({ page }) => {
  await open(page, "&level=design");
  await expect(page.locator(".bar")).toContainText("This is frontline's plain theme.");
  await tab(page, "ToolPage").click();
  const around = () => page.evaluate(() => [document.body, ...document.querySelectorAll("header, .sc-head .btn, .stage, .tabs button, .cover, #model")].map((el) => { const s = getComputedStyle(el); return [s.color, s.backgroundColor, s.fontFamily, s.fontSize, s.getPropertyValue("--t-accent")].join(); }));
  const before = await around();
  await choose(page, "brand.json", brand("#123456"));
  await expect.poll(() => accent(page)).toBe("#123456");
  await expect(page.locator(".say")).toContainText("tokens.json sets 1 of 29 names, 1 not used");
  await page.mouse.move(0, 0);
  await expect.poll(around).toEqual(before);
  await page.reload();
  await expect.poll(() => accent(page)).toBe("#123456");
  await choose(page, "other.json", brand("#654321"));
  await expect.poll(() => accent(page)).toBe("#654321");
  await undoButton(page).click();
  await expect.poll(() => accent(page)).toBe("#123456");
  await expect(page.locator(".say")).toBeEmpty();
  await button(page, "Tokens file").click();
  const saved = page.waitForEvent("download");
  await tokensMenu(page).getByRole("button", { name: "Download" }).click();
  expect((await saved).suggestedFilename()).toBe(`${(await stored(page, "a")).name}.tokens.json`);
  await tokensMenu(page).getByRole("button", { name: "Remove" }).click();
  await expect(button(page, "Tokens file")).toBeFocused();
  await expect(page.locator(".say")).toContainText("Removed the tokens file.");
  expect((await stored(page, "a")).project.screens).toEqual({ on: true, rev: expect.any(Number) });
  await undoButton(page).click();
  await expect.poll(() => accent(page)).toBe("#123456");
});

test("a project with a tokens file opens on the full design, and a file that is not one gives its reasons and changes nothing", async ({ page }) => {
  await open(page, "", library, { on: true, tokens: brand("#123456") });
  await expect(page.getByRole("radio", { name: "Full design" })).toBeChecked();
  const kept = (await stored(page, "a")).project.screens;
  await choose(page, "wrong.json", '{ "color": { "accent": { "$value": "red" }, "text": { "$value": 3 } } }');
  await expect(page.locator(".kept")).toContainText("wrong.json was not opened, and nothing has changed.");
  await expect(page.locator(".kept li")).toHaveCount(2);
  await button(page, "Close").click();
  await expect(page.locator(".kept")).toBeHidden();
  await choose(page, "big.json", `${brand("#654321")}${" ".repeat(400_000)}`);
  await expect(page.locator(".kept li")).toHaveText("The file is larger than 400 kB.");
  expect((await stored(page, "a")).project.screens).toEqual(kept);
  expect(await accent(page)).toBe("#123456");
});

test("another tab's tokens file shows here at once, and no Undo here takes it away", async ({ page, context }) => {
  await open(page, "&level=design");
  const other = await context.newPage();
  await other.goto(page.url());
  await choose(page, "mine.json", brand("#654321"));
  await expect.poll(() => accent(other)).toBe("#654321");
  await expect(undoButton(page)).toBeEnabled();
  await choose(other, "brand.json", brand("#123456"));
  await expect.poll(() => accent(page)).toBe("#123456");
  await expect(undoButton(page)).toBeDisabled();
});

test("two tabs that both changed the tokens file: a notice names it, and keeping this one saves the other as a project", async ({ page }) => {
  await open(page, "&level=design");
  // Another tab's save that this one has not heard of yet.
  await page.evaluate((tokens) => {
    const key = "eventline.app.v1.model.a", r = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...r, project: { ...r.project, screens: { on: true, tokens } } }));
  }, brand("#654321"));
  await choose(page, "mine.json", brand("#123456"));
  const notice = page.getByTestId("conflict-dialog");
  await expect(notice).toContainText("both changed the tokens file.");
  await notice.getByRole("button", { name: "Keep this tab's version" }).click();
  await expect.poll(() => accent(page)).toBe("#123456");
  expect((await stored(page, "a")).project.screens.tokens).toBe(brand("#123456"));
  const all = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("eventline.app.v1.model.")).map((k) => JSON.parse(localStorage.getItem(k)!)));
  expect(all.map((m) => m.project?.screens?.tokens).sort()).toEqual([brand("#123456"), brand("#654321")].sort());
});

test("a practice attempt's tokens file can be downloaded, and not changed", async ({ page }) => {
  await seed(page, [record("a", library, { ...project({ on: true, tokens: brand("#123456") }), practice: { status: "finished" } })], "#project=a&side=screens");
  await button(page, "Tokens file").click();
  await expect(tokensMenu(page).getByRole("button", { name: "Open another" })).toBeDisabled();
  await expect(tokensMenu(page).getByRole("button", { name: "Remove" })).toBeDisabled();
  await expect(tokensMenu(page).getByRole("button", { name: "Download" })).toBeEnabled();
});

const drop = (page: Page, files: [string, string][]) =>
  page.evaluate((list) => {
    const data = new DataTransfer();
    for (const [name, text] of list) data.items.add(new File([text], name));
    for (const name of ["dragover", "drop"]) document.body.dispatchEvent(new DragEvent(name, { dataTransfer: data, bubbles: true, cancelable: true }));
  }, files);

test("a dropped tokens file goes to the Screens side in sight, as it is on the disk, and nowhere else", async ({ page }) => {
  const text = `${brand("#123456")}\r\n`;
  const report = page.getByTestId("file-report");
  await open(page, "&screen=ToolPage");
  await drop(page, [["brand.json", text]]);
  await expect.poll(() => accent(page)).toBe("#123456");
  await expect(page.locator(".say")).toContainText("tokens.json sets 1 of 29 names");
  expect((await stored(page, "a")).project.screens).toEqual({ on: true, tokens: text, rev: 1 });
  await drop(page, [["wrong.json", '{ "color": { "accent": { "$value": "red" } } }']]);
  await expect(page.locator(".kept")).toContainText("wrong.json was not opened, and nothing has changed.");
  await drop(page, [["a.json", brand("#654321")], ["b.json", brand("#654321")]]);
  await expect(report).toContainText("a.json: a project has one tokens file. Drop one of them alone");
  await button(page, "OK").click();
  await side(page, "Model").click();
  await expect(board(page)).toBeVisible();
  await drop(page, [["brand.json", brand("#654321")]]);
  await expect(report).toContainText("brand.json: it is a design tokens file. Open Screens in a project you can change, and drop it there");
  expect((await stored(page, "a")).project.screens.tokens).toBe(text);
});

test("a tokens file dropped with a project is refused by name, and the project still opens", async ({ page }) => {
  await open(page, "&screen=ToolPage");
  await drop(page, [["other.dsl", library], ["brand.json", brand("#123456")]]);
  await expect(page.getByTestId("file-report")).toContainText("brand.json: it is a design tokens file. Drop it alone, once the project it is for is open");
  expect((await stored(page, "a")).project.screens).toEqual({ on: true });
  await button(page, "OK").click();
  await expect(modelText(page)).toHaveValue(library);
  await expect(page).not.toHaveURL(/#project=a(&|$)/);
  expect((await stored(page, await projectId(page))).project?.screens?.tokens).toBeUndefined();
});

for (const width of [1280, 900, 390]) {
  test(`at ${width} px the tokens menu is whole and nothing runs off the side`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "&level=design");
    await button(page, "Tokens file").click();
    const box = (await tokensMenu(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await pageScroll(page)).toBe(0);
    // Nothing of the page lies over it.
    expect(await tokensMenu(page).evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 20)); })).toBe(true);
  });
}

// Every property of every element, its ::before and ::after included, once nothing moves.
const looks = (page: Page, root: string) => page.locator(root).first().evaluate((el) => {
  for (const a of document.getAnimations()) try { a.finish(); } catch { a.cancel(); /* it has no end */ }
  // Without the button in a read model's heading, which only productline has (spec 091 FR-017); one-name.spec.ts compares its picture.
  return [el, ...el.querySelectorAll("*:not(h3 > button)")].flatMap((e) => ["", "::before", "::after"].map((p) => {
    const s = getComputedStyle(e, p || null);
    return p && s.content === "none" ? "" : `${e.tagName}.${e.getAttribute("class")}${p} ${[...s].filter((n) => !n.startsWith("--") && !/^(perspective|transform)-origin$/.test(n)).map((n) => `${n}:${s.getPropertyValue(n)}`).join(";").replace(/#\w+-arr/g, "#arr")}`; // an arrow's id is new on each visit
  }));
});

for (const level of ["wire", "design"]) {
  test(`a drawn screen looks in productline, light and dark, as in frontline's own app: ${level}`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    const place = `&level=${level}&screen=ToolPage&size=phone&state=reject%3ALOAN_LIMIT`;
    await page.goto(`${pages.frontline}app/?model=tool-library${place}`);
    if (level === "design") await page.getByLabel("Identity").selectOption("plain");
    await expect(page.locator(".one .gen")).toBeVisible();
    const own = await looks(page, ".one .gen");
    expect(own.length).toBeGreaterThan(50);
    await open(page, place);
    for (const mode of ["light", "dark"]) {
      await page.evaluate((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
      await page.reload();
      await expect(page.locator(".one .gen")).toBeVisible();
      const here = await looks(page, ".one .gen");
      expect(here.length).toBe(own.length);
      const differ = here.flatMap((line, i) => {
        const was = own[i].split(";");
        const now = line.split(";").filter((x, n) => x !== was[n]);
        return now.length ? [`${line.split(" ")[0]} ${now.join("; ")}`] : [];
      });
      expect(differ).toEqual([]);
    }
  });
}

test("a visit to Screens leaves the Model side and Architecture as they were", async ({ page }) => {
  await seed(page, [record("a", library, project())], "#project=a");
  await addArchitecture(page).click();
  const sides = async () => {
    await expect(nodes(page).first()).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    const architecture = await looks(page, "#root");
    await page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name: "Model" }).click();
    await expect(board(page)).toBeVisible();
    await page.getByRole("banner").click({ position: { x: 600, y: 5 } });
    await page.waitForTimeout(500);
    return [...architecture, ...(await looks(page, "#root"))];
  };
  const before = await sides();
  await side(page, "Screens").click();
  await expect(cover(page)).toBeVisible();
  await side(page, "Architecture").click();
  const after = await sides();
  expect(after.filter((line, i) => line !== before[i]).map((l) => l.slice(0, 80))).toEqual([]);
});

test("at 390 px the panes stack, screens, text, panel, at the Phone size and with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByRole("radio", { name: "Phone" })).toBeChecked();
  const top = (what: string) => page.locator(what).evaluate((el) => el.getBoundingClientRect().top);
  expect(await top("#stage")).toBeLessThan(await top("#model"));
  expect(await top("#model")).toBeLessThan(await top("#cover"));
  expect(await pageScroll(page)).toBe(0);
  await tab(page, "ToolPage").click();
  expect(await pageScroll(page)).toBe(0);
});

test("at 1150 px the sizes share the row of the states", async ({ page }) => {
  await page.setViewportSize({ width: 1150, height: 850 });
  await open(page, "&screen=ToolPage");
  const sizes = (await page.locator(".sizes").boundingBox())!;
  const first = (await button(page, "Normal").boundingBox())!;
  expect(first.x).toBeGreaterThan(sizes.x + sizes.width);
  expect(Math.abs(first.y - sizes.y)).toBeLessThan(8);
});

test("the text's width is Screens' own, and the edge moves by key", async ({ page }) => {
  await open(page);
  const edge = page.getByRole("separator", { name: "Width of the text" });
  await expect(edge).toHaveAttribute("aria-valuenow", "24");
  await edge.press("End");
  await expect(edge).toHaveAttribute("aria-valuenow", "45");
  await side(page, "Model").click();
  await expect(edge).toHaveAttribute("aria-valuenow", "38");
});

for (const mode of ["light", "dark"]) {
  test(`axe finds nothing in ${mode}: the board, a screen, playing, and 390 px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
    const check = async (where: string) => {
      // The drawn screens follow the model and the tokens file; frontline's own suite checks them.
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).exclude(".gen").analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${where}: ${v.id} at ${n.target.join(" ")}: ${n.any[0]?.message ?? v.help}`))).toEqual([]);
    };
    // A drawing taller than its thumbnail is cut off there, and axe takes the part nobody sees for what is behind the next caption. So the
    // drawings are hidden for axe, and the captions are held to lie clear of the thumbnails.
    const checkBoard = async (where: string) => {
      const [caps, sheets] = await Promise.all([".thumb .cap", ".thumb .sheet"].map((s) => page.locator(s).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))));
      expect(caps.length).toBeGreaterThan(5);
      expect(caps.filter((c) => sheets.some((b) => c.left < b.right && b.left < c.right && c.top < b.bottom && b.top < c.bottom)), where).toEqual([]);
      const hidden = await page.addStyleTag({ content: ".thumb .gen, .thumb .gen * { visibility: hidden !important; }" });
      await check(where);
      await hidden.evaluate((e) => (e as Element).remove());
    };
    await open(page);
    await expect(cover(page)).toBeVisible();
    await checkBoard("board");
    await page.setViewportSize({ width: 390, height: 844 });
    await checkBoard("390 px");
    await page.setViewportSize({ width: 1280, height: 800 });
    await write(page);
    await tab(page, "ToolPage").click();
    await one(page).locator(".g-part").first().hover();
    await check("screen");
    await page.getByText("Full design").click();
    await button(page, "Tokens file").click();
    await check("tokens menu");
    await page.keyboard.press("Escape");
    await page.locator("#play").click();
    await expect(page.locator(".cue")).toBeVisible();
    await check("playing");
  });
}
