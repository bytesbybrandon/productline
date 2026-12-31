import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { DEFAULT_ARCH, DOC_VERSION } from "archline-axi";
import { grab, phoneEditor, slide, title } from "../e2e/look-editor";
import { board, hideSide, modelText, openProjects, record, savedState, seed, projectId, stored, undoButton } from "./helpers";

// The tokens file written and edited on the Screens side (spec 086, issue 472): one undo list, and no text that waits is lost without asking.
const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
const accent = (hex: string) => JSON.stringify({ color: { accent: { $type: "color", $value: hex } } });
const WAITS = '{ "color": ';
const PLAIN = "#1c1c1c";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const redoButton = (page: Page) => page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" });
const side = (page: Page, name: string) => page.getByTestId("side-switch").getByRole("button", { name });
const file = (page: Page) => page.getByLabel("The whole file");
const styleOf = (page: Page, name: string) => page.locator(".board .one .gen").first().evaluate((el, name) => getComputedStyle(el).getPropertyValue(name).trim(), name);
const look = (page: Page) => styleOf(page, "--t-accent");
const tokensOf = async (page: Page) => (await stored(page, "a")).project.screens.tokens;

async function open(page: Page, tokens?: string, extra: object = {}) {
  await seed(page, [record("a", library, { project: { v: 1, screens: { on: true, ...(tokens && { tokens }) } }, ...extra }), record("b", "system Other {}\n")], "#project=a&side=screens&screen=ToolPage&level=design");
  await expect(page.locator(".board .one .view")).toBeVisible();
}
async function menu(page: Page, name: string) {
  await button(page, "Tokens file").click();
  await page.locator("#tokens-menu").getByRole("button", { name }).click();
}
/** Runs a press that asks, answers it, and gives back how often it asked. */
async function asked(page: Page, answer: boolean, press: () => Promise<unknown>) {
  let times = 0;
  const on = (d: import("@playwright/test").Dialog) => { times++; void (answer ? d.accept() : d.dismiss()); };
  page.on("dialog", on);
  await press();
  await expect.poll(() => times).toBeGreaterThan(0);
  page.off("dialog", on);
  return times;
}

test("the tokens file is written here: the screens follow, a mistake waits, and a reload keeps what was applied", async ({ page }) => {
  await open(page);
  await menu(page, "Write one here");
  await expect(title(page)).toBeFocused();
  await expect(modelText(page)).toBeHidden();
  await expect(page.locator("#tokens-note")).toContainText("Changes are kept in this browser with the project.");
  await expect(undoButton(page)).toBeDisabled(); // looking changes nothing
  await expect(page.getByRole("link", { name: "What it can set, in a new tab" })).toHaveAttribute("href", /\/frontline\/docs\/#tokens-file$/);
  await file(page).fill(accent("#123456"));
  await expect.poll(() => look(page)).toBe("#123456");
  await page.getByLabel("accent", { exact: true }).fill("#654321");
  await expect.poll(() => look(page)).toBe("#654321");
  await expect(file(page)).toHaveValue(/"#654321"/);
  await file(page).fill(WAITS);
  await expect(page.locator("#tokens-state")).toContainText("Not applied yet.");
  expect(await look(page)).toBe("#654321");
  await button(page, "Undo changes").click();
  await expect.poll(() => look(page)).toBe(PLAIN);
  await file(page).fill(accent("#123456"));
  await button(page, "Done").click();
  await expect(file(page)).toHaveCount(0);
  await expect(modelText(page)).toBeVisible();
  await expect(button(page, "Tokens file")).toBeFocused();
  await page.reload();
  await expect.poll(() => look(page)).toBe("#123456");
});

for (const [width, example] of [[1280, "billing"], [1366, "tool-library"]] as const)
  test(`at ${width} px the full design's controls stay on one row with ${example}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const text = fs.readFileSync(new URL(`../src/examples/frontline/${example}.dsl`, import.meta.url), "utf8");
    await seed(page, [record("a", text, { project: { v: 1, screens: { on: true } } })], "#project=a&side=screens&level=design");
    await expect(page.locator("#play")).toHaveText(/^(No flow to play|Play \S+)$/); // it is as wide as it gets
    const middle = (what: string) => page.locator(what).evaluate((el) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
    expect(Math.abs((await middle("#play")) - (await middle("#edit-look")))).toBeLessThan(4);
  });

test("Edit look opens the look editor with one press from the wireframe, and brings it back into sight", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Wireframe" }).check();
  await expect(page.locator(".board .gen--wire").first()).toBeVisible();
  await button(page, "Edit look").click();
  await expect(page.locator(".board .gen--design").first()).toBeVisible();
  await expect(title(page)).toBeFocused();
  await button(page, "Edit look").click(); // the editor is open already
  await expect(title(page)).toBeFocused();
  await expect(undoButton(page)).toBeDisabled(); // looking changes nothing
  await button(page, "Done").click();
  await expect(button(page, "Edit look")).toBeFocused();
});

test("one drag of a slider is one step of the project's undo, however long it is held and however soon the next one starts", async ({ page }) => {
  await open(page);
  await menu(page, "Write one here");
  const radius = () => styleOf(page, "--t-card");
  const card = page.getByRole("slider", { name: "Corners, card", exact: true });
  await expect.poll(radius).toBe("8px");
  await grab(page, card, 16);
  await expect.poll(radius).toBe("16px"); // the screens follow while it is held
  await page.waitForTimeout(2300); // longer than the pause that ends a run of typing
  await slide(page, card, 24);
  await page.mouse.up();
  await grab(page, card, 8);
  await page.mouse.up();
  await expect(card).toBeFocused();
  await expect(file(page)).toHaveValue(/"card": \{[^}]*"\$value": "8px"/);
  await undoButton(page).click();
  await expect.poll(radius).toBe("24px");
  await undoButton(page).click();
  await expect.poll(radius).toBe("8px");
  await expect(undoButton(page)).toBeDisabled();
});

test("Ctrl+Z with the focus on a picked color takes it back", async ({ page }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  const color = page.getByLabel("accent", { exact: true });
  await color.fill("#654321");
  await expect.poll(() => look(page)).toBe("#654321");
  await expect(file(page)).toHaveValue(/#654321/);
  await color.focus();
  await page.keyboard.press("Control+z");
  await expect.poll(() => look(page)).toBe("#123456");
  await expect(file(page)).toHaveValue(accent("#123456"));
});

phoneEditor((page) => open(page), "Edit look");

test("typing in the tokens file is one step of the project's undo, and each Undo and Redo shows what it changed", async ({ page }) => {
  await open(page);
  await modelText(page).press("Control+End");
  await page.keyboard.type("// kept");
  await menu(page, "Write one here");
  await file(page).fill(accent("#123456"));
  await file(page).press("Control+End");
  await page.keyboard.type("  ");
  await expect(file(page)).toHaveValue(`${accent("#123456")}  `);
  await undoButton(page).click();
  await expect.poll(() => look(page)).toBe(PLAIN);
  await expect(file(page)).toHaveValue(/#1c1c1c/);
  // The next one is the model's text, which the editor covers.
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(library);
  await expect(modelText(page)).toBeVisible();
  await redoButton(page).click();
  await expect(modelText(page)).toHaveValue(`${library}// kept`);
  await side(page, "Model").click();
  await expect(board(page)).toBeVisible();
  await redoButton(page).click();
  await expect.poll(() => look(page)).toBe("#123456");
  await page.getByText("Wireframe", { exact: true }).click();
  await undoButton(page).click();
  await expect(page.getByRole("radio", { name: "Full design" })).toBeChecked();
  await expect.poll(() => look(page)).toBe(PLAIN);
  // The editor opens again after an Undo that closed it, and stays.
  await menu(page, "Write one here");
  await file(page).fill(accent("#222222"));
  await expect.poll(() => look(page)).toBe("#222222");
  await expect(file(page)).toBeVisible();
});

test("Ctrl+Z in the tokens file takes back a picked color and Undo changes, and never reaches the hidden model", async ({ page }) => {
  await open(page, accent("#123456"));
  await modelText(page).press("Control+End");
  await page.keyboard.type("// kept");
  const mine = `${library}// kept`;
  await menu(page, "Edit here");
  await page.getByLabel("accent", { exact: true }).fill("#654321");
  await expect(file(page)).toHaveValue(/"#654321"/);
  const picked = await file(page).inputValue();
  await button(page, "Undo changes").click();
  await expect(file(page)).toHaveValue(accent("#123456"));
  await page.keyboard.press("Control+z");
  await expect(file(page)).toHaveValue(picked);
  await expect.poll(() => look(page)).toBe("#654321");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await expect(file(page)).toHaveValue(accent("#123456"));
  await expect(modelText(page)).toHaveValue(mine);
  await button(page, "Done").click();
  // Outside a text box the key is the project's undo: nothing is left of the tokens file's run, so it takes back the typing.
  await page.keyboard.press("Control+z");
  await expect(modelText(page)).toHaveValue(library);
});

test("a tokens text that is not applied is not lost without asking, whatever is pressed", async ({ page }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  await file(page).fill(accent("#222222"));
  await file(page).fill(WAITS);
  const presses: Record<string, () => Promise<unknown>> = {
    "another side": () => side(page, "Model").click(),
    "Undo": () => undoButton(page).click(),
    "Add Architecture": () => button(page, "Add Architecture").click(),
    "Hide from project": () => hideSide(page, "Screens"),
    "Remove": () => menu(page, "Remove"),
    "another project": async () => (await openProjects(page)).getByTestId("project-row").filter({ hasText: "b" }).last().click(),
    "a new project": async () => (await openProjects(page)).getByRole("menuitem", { name: "New project" }).click(),
    "files": () => page.getByTestId("open-files").setInputFiles({ name: "two.dsl", mimeType: "text/plain", buffer: Buffer.from("system Two {}\n") }),
    "a tokens file": () => page.locator('.models input[type="file"]').setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(accent("#333333")) }),
    "another address": () => page.evaluate(() => { location.hash = "#project=b"; }),
    "deleting it": async () => {
      await (await openProjects(page)).getByRole("menuitem", { name: "Delete a", exact: true }).click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
    },
  };
  for (const [name, press] of Object.entries(presses)) {
    await test.step(name, async () => {
      expect(await asked(page, false, press)).toBe(1);
      await expect(file(page)).toHaveValue(WAITS);
      expect(await look(page)).toBe("#222222");
      await expect(page).toHaveURL(/#project=a&side=screens/);
      if (await page.getByTestId("projects-list").count()) await page.keyboard.press("Escape");
    });
  }
  expect(await asked(page, true, () => undoButton(page).click())).toBe(1);
  await expect(file(page)).toHaveValue(accent("#123456"));
  await file(page).fill(WAITS);
  expect(await asked(page, true, presses["another side"])).toBe(1);
  await expect(board(page)).toBeVisible();
  expect(await tokensOf(page)).toBe(accent("#123456"));
});

test("after a No to hiding a side, the text that is typed on keeps the focus", async ({ page }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  await file(page).fill(WAITS);
  expect(await asked(page, false, () => hideSide(page, "Screens"))).toBe(1);
  await file(page).click();
  await page.keyboard.press("Control+End");
  // The text is right again before the last keys, so it is applied and the page is drawn anew under the typing.
  const rest = '{ "accent": { "$type": "color", "$value": "#333333" } } }          ';
  await page.keyboard.type(rest, { delay: 80 });
  await expect(file(page)).toBeFocused();
  await expect(file(page)).toHaveValue(WAITS + rest);
  await expect.poll(() => tokensOf(page)).toBe(WAITS + rest);
  await expect(file(page)).toBeFocused();
});

test("a text that is not applied: Back and a reload ask, and opening files with a Yes opens them", async ({ page }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  // Pressed for real: a browser asks only about a page that was used.
  await file(page).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("x");
  await expect(page.locator("#tokens-state")).toContainText("Not applied yet.");
  // From a timer, since a page that is held back by the question would hold the test's own call too.
  for (const leave of [() => history.back(), () => location.reload()]) {
    const kinds: string[] = [];
    page.once("dialog", (d) => { kinds.push(d.type()); void d.dismiss(); });
    await page.evaluate(`setTimeout(${leave})`);
    await expect.poll(() => kinds).toEqual(["beforeunload"]);
    await expect(file(page)).toHaveValue(`${accent("#123456")}x`);
  }
  await asked(page, true, () => page.getByTestId("open-files").setInputFiles({ name: "two.dsl", mimeType: "text/plain", buffer: Buffer.from("system Two {}\n") }));
  await expect(modelText(page)).toHaveValue("system Two {}\n");
  await expect(file(page)).toHaveCount(0);
});

test("a design from archline is not brought in over a text that is not applied without asking once", async ({ page }) => {
  await open(page, accent("#123456"));
  await page.evaluate(([v, arch]) => localStorage.setItem("archline.document", JSON.stringify({ version: v, arch: `${arch}cache X redis ttl 5m\n`, source: { text: "system Mine {}\n", name: "mine.dsl" }, positions: {}, history: [] })), [DOC_VERSION, DEFAULT_ARCH] as const);
  await menu(page, "Edit here");
  await file(page).fill(WAITS);
  const bring = async () => (await openProjects(page)).getByRole("menuitem", { name: /^Bring in .* from archline$/ }).click();
  expect(await asked(page, false, bring)).toBe(1);
  await expect(file(page)).toHaveValue(WAITS);
  expect(await asked(page, true, bring)).toBe(1);
  await expect(file(page)).toHaveCount(0);
});

test("a correction's Undo in the panel asks too, and shows the text it changed", async ({ page }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  const gap = page.locator("li.gap").filter({ hasText: "LOAN_LIMIT has no message" });
  await gap.getByLabel("Message people see").fill("Bring one back first.");
  await gap.getByRole("button", { name: "Save" }).click();
  await expect(gap).toHaveCount(0);
  await expect(file(page)).toBeVisible();
  await file(page).fill(WAITS);
  const undo = page.locator("#cover").getByRole("button", { name: "Undo", exact: true });
  expect(await asked(page, false, () => undo.click())).toBe(1);
  await expect(gap).toHaveCount(0);
  await expect(file(page)).toHaveValue(WAITS);
  expect(await asked(page, true, () => undo.click())).toBe(1);
  await expect(gap).toHaveCount(1);
  await expect(modelText(page)).toBeVisible();
  await expect(modelText(page)).toHaveValue(library);
});

test("Save as a new project asks before a text that is not applied is lost, and No keeps it", async ({ page, context }) => {
  await open(page, accent("#123456"));
  await menu(page, "Edit here");
  await file(page).fill(accent("#222222"));
  await file(page).fill(WAITS);
  await expect.poll(() => tokensOf(page)).toBe(accent("#222222"));
  const other = await context.newPage();
  await other.goto(page.url());
  await (await openProjects(other)).getByRole("menuitem", { name: "Delete a", exact: true }).click();
  await other.getByRole("button", { name: "Delete", exact: true }).click();
  const save = button(page, "Save as a new project");
  await expect(save).toBeVisible();
  await expect(file(page)).toHaveValue(WAITS);
  expect(await asked(page, false, () => save.click())).toBe(1);
  await expect(file(page)).toHaveValue(WAITS);
  await expect(save).toBeVisible();
  expect(await asked(page, true, () => save.click())).toBe(1);
  await expect(save).toHaveCount(0);
  await expect(file(page)).toHaveCount(0);
  const fresh = await projectId(page);
  expect(fresh).not.toBe("a");
  expect((await stored(page, fresh)).project.screens.tokens).toBe(accent("#222222"));
});

test("another tab's file shows in the open editor, and a text that waits here stays", async ({ page, context }) => {
  await open(page, accent("#111111"));
  await menu(page, "Edit here");
  const other = await context.newPage();
  await other.goto(page.url());
  await menu(other, "Edit here");
  await file(other).fill(accent("#222222"));
  await expect.poll(() => look(page)).toBe("#222222");
  await expect(file(page)).toHaveValue(accent("#222222"));
  await expect(undoButton(page)).toBeDisabled();
  await file(page).fill(WAITS);
  await file(other).fill(accent("#333333"));
  await expect.poll(() => look(page)).toBe("#333333");
  await expect(file(page)).toHaveValue(WAITS);
  await button(page, "Undo changes").click();
  await expect(file(page)).toHaveValue(accent("#333333"));
});

test("with full storage the change stays on the page and says Not saved, and it is saved once there is room", async ({ page }) => {
  await open(page, accent("#111111"));
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    w.full = true;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (w.full) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await menu(page, "Edit here");
  await file(page).fill(accent("#222222"));
  await expect(savedState(page)).toHaveAttribute("data-state", "Not saved: storage full or blocked");
  await undoButton(page).click();
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("Nothing was undone");
  expect(await look(page)).toBe("#222222");
  await expect(file(page)).toHaveValue(accent("#222222"));
  await page.evaluate(() => { (window as unknown as { full: boolean }).full = false; });
  await file(page).fill(accent("#333333"));
  await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
  expect(await tokensOf(page)).toBe(accent("#333333"));
  await undoButton(page).click();
  await expect.poll(() => look(page)).toBe("#111111");
});

for (const tokens of [undefined, accent("#123456")])
  test(`a practice attempt ${tokens ? "with" : "without"} a tokens file offers no editor`, async ({ page }) => {
    await open(page, tokens, { practice: { status: "finished" } });
    await expect(button(page, "Tokens file")).toBeVisible();
    await expect(button(page, "Edit look")).toHaveCount(0);
    await button(page, "Tokens file").click();
    await expect(page.locator("#tokens-menu").getByRole("button")).toHaveText(tokens ? ["Open another", "Download", "Remove"] : ["Open a tokens file", "Download a starter"]);
  });

for (const mode of ["light", "dark"])
  for (const width of [320, 390, 1280])
    test(`at ${width} px in ${mode} nothing runs off the side, and axe finds nothing, also with a problem`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      await page.evaluate((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
      await page.reload();
      await expect(page.locator('html[data-mode="dark"]')).toHaveCount(mode === "dark" ? 1 : 0);
      await menu(page, "Write one here");
      for (const text of [accent("#123456"), WAITS]) {
        await file(page).fill(text);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        expect((await new AxeBuilder({ page }).include(".tokens-pane").analyze()).violations).toEqual([]);
      }
    });
