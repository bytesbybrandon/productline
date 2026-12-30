import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { billing, board, box, litLines, modelText, nodeNamed, record, seed, selected, withArchitecture } from "./helpers";

// Spec 091 User Story 3: one chosen name on the Model's side, Architecture and Screens, and billing.dsl beside billing.arch, by the project's name.

const side = (page: Page, name: string) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name }).click();
const traced = (page: Page) => page.getByTestId("ref-status").locator("span").first();
const arch = (page: Page) => page.getByTestId("arch-text");
const archLit = (page: Page) => page.getByTestId("arch-lit").evaluateAll((els) => els.map((e) => e.textContent));
const chosenPart = (page: Page) => page.locator(".board .one [data-chosen]");
const file = (page: Page, name: string | RegExp) => page.getByRole("group", { name: "Text", exact: true }).getByRole("button", { name });
const lineOf = (text: string, part: string) => text.split("\n").findIndex((l) => l.includes(part)) + 1;
/** The billing example's drawing has this read model twice, and a box drawn twice is chosen as one. */
const OVERDUE = ["view:OverdueInvoices", "rep:0:view:OverdueInvoices"];
/** The caret goes to a word of a text box by a click, as a reader's would. */
async function clickWord(page: Page, text: ReturnType<typeof modelText>, word: string) {
  await text.evaluate((el: HTMLTextAreaElement, w) => {
    el.focus();
    el.setSelectionRange(el.value.indexOf(w) + 1, el.value.indexOf(w) + 1);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, word);
}
async function all(page: Page, text = billing) {
  await withArchitecture(page, text);
  await side(page, "Model");
  await page.getByRole("button", { name: "Add Screens" }).click();
  await expect(page.locator(".board .thumb").first()).toBeVisible();
  await side(page, "Model");
  await expect(box(page, "view:OverdueInvoices")).toBeVisible();
}

test("a name pressed in the Model's drawing is marked on Architecture and on Screens, and back", async ({ page }) => {
  await all(page);
  await box(page, "view:OverdueInvoices").click();
  await side(page, "Architecture");
  await expect(page.locator('[data-testid="node-list"] button', { hasText: "stands for OverdueInvoices" }).first()).toBeVisible();
  expect(await litLines(page)).toContain(lineOf(billing, "readmodel OverdueInvoices"));
  await side(page, "Screens");
  await expect(chosenPart(page)).toHaveCount(1);
  await expect(page).toHaveURL(/screen=/);
  await side(page, "Model");
  await expect.poll(() => selected(page)).toEqual(OVERDUE);
});

test("each press on a part goes to its next name, and Escape puts the name away", async ({ page }) => {
  await withArchitecture(page);
  const part = nodeNamed(page, "API Server");
  const names: (string | null)[] = [];
  await part.click();
  await expect(traced(page)).toBeVisible();
  const refs = await page.getByRole("list", { name: "eventline names" }).getByRole("button").allTextContents();
  expect(refs.length).toBeGreaterThan(2);
  for (let i = 0; i <= refs.length; i++) {
    names.push(await traced(page).textContent());
    await part.click();
    if (refs.length > 1) await expect(traced(page)).not.toHaveText(names.at(-1)!);
  }
  expect(new Set(names).size).toBe(new Set(refs).size);
  expect(names.at(-1)).toBe(names[0]);
  await expect(page.getByTestId("lit-line").first()).toBeVisible();
  await expect(page.getByTestId("soft-line").first()).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(traced(page)).toHaveCount(0);
  await expect(page.getByTestId("lit-line")).toHaveCount(0);
});

test("a name in the .arch text lights its lines there and is chosen by a click, and billing.arch opens that text", async ({ page }) => {
  await withArchitecture(page);
  await page.getByRole("tab", { name: "Arch" }).click();
  await arch(page).fill("cache OverdueInvoices redis\n// OverdueInvoices is slow\ncache InvoiceStatus redis\ncache Nothing redis\n");
  await clickWord(page, arch(page), "InvoiceStatus");
  await expect.poll(() => archLit(page)).toEqual(["cache InvoiceStatus redis"]);
  await expect(traced(page)).toHaveText("InvoiceStatus");
  await clickWord(page, arch(page), "Nothing");
  await expect.poll(() => archLit(page)).toEqual(["cache InvoiceStatus redis"]);
  await clickWord(page, arch(page), "OverdueInvoices");
  await expect.poll(() => archLit(page)).toEqual(["cache OverdueInvoices redis"]);
  await side(page, "Model");
  await expect.poll(() => selected(page)).toEqual(OVERDUE);
  await expect(file(page, "BillingPlatform.dsl")).toHaveAttribute("aria-pressed", "true");
  await file(page, /^BillingPlatform\.arch\s*1 to check$/).click();
  await expect(page.getByRole("tab", { name: "Arch" })).toBeFocused();
  await expect.poll(() => archLit(page)).toEqual(["cache OverdueInvoices redis"]);
});

test("the marks of the .arch text stand on their lines, also where lines wrap and the text is scrolled", async ({ page }) => {
  await withArchitecture(page);
  await page.getByRole("tab", { name: "Arch" }).click();
  const long = `// ${"a comment that is much wider than the panel ".repeat(6)}`;
  await arch(page).fill(`${`${long}\n`.repeat(30)}cache InvoiceStatus redis`);
  await clickWord(page, arch(page), "InvoiceStatus");
  await arch(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const off = async () => {
    const [text, mark] = await Promise.all([arch(page).evaluate((el) => {
      const pad = parseFloat(getComputedStyle(el).paddingBottom) + 1;
      return el.getBoundingClientRect().bottom - (el.scrollHeight > el.clientHeight ? pad : 0);
    }), page.getByTestId("arch-lit").evaluate((el) => el.getBoundingClientRect().bottom)]);
    return Math.abs(text - mark);
  };
  await expect.poll(off).toBeLessThan(2);
});

for (const look of ["Wireframe", "Full design"]) {
  test(`a read model's name on a screen is a button for the keyboard and looks like a heading, in ${look}`, async ({ page }) => {
    await all(page);
    await side(page, "Screens");
    await page.locator(".pick label", { hasText: look }).click();
    const tab = page.locator(".tabs button", { hasText: "OverdueInvoices" });
    await tab.click();
    const name = page.locator(".board .one h3 button");
    await expect(name).toHaveCount(1);
    await expect(name).toHaveAttribute("aria-pressed", "false");
    // The same picture with the button and with its text alone.
    const heading = page.locator(".board .one .g-part");
    await page.mouse.move(0, 0);
    const asButton = await heading.screenshot();
    await name.evaluate((el) => { (window as unknown as { was: Element }).was = el; el.replaceWith(el.textContent!); });
    const asText = await heading.screenshot();
    await heading.locator("h3").evaluate((el) => el.replaceChildren((window as unknown as { was: Element }).was));
    expect(asButton.equals(asText)).toBe(true);
    await page.locator(".board .one .view").focus();
    for (let i = 0; i < 12 && !(await name.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(name).toBeFocused();
    await expect(name).toHaveCSS("outline-width", "3px");
    await page.keyboard.press("Enter");
    await expect(chosenPart(page)).toHaveCount(1);
    await expect(name).toHaveAttribute("aria-pressed", "true");
    await expect(name).toBeFocused();
    await side(page, "Model");
    await expect.poll(() => selected(page)).toEqual(OVERDUE);
  });
}

test("a press on a screen's part chooses its name, and an address keeps its own screen", async ({ page }) => {
  await all(page);
  await side(page, "Screens");
  await page.locator(".tabs button").nth(1).click();
  const parts = page.locator(".board .one .g-part[data-line]");
  await parts.last().click({ position: { x: 4, y: 4 } });
  await expect(chosenPart(page)).toHaveCount(1);
  const here = page.url();
  await side(page, "Model");
  await expect.poll(async () => (await selected(page)).length).toBe(1);
  await page.locator(".nd[data-kind='view']").first().click();
  await page.goBack();
  await expect(page).toHaveURL(here);
  await expect(page.locator(".board .one")).toBeVisible();
  await expect(page).toHaveURL(here);
});

test("a name retyped on Architecture stays chosen, and one with no part there marks nothing", async ({ page }) => {
  // Only the policy names sendReminder in this text, so Architecture has no part for it.
  const text = billing.replace(/\n {2}reminder-sender -> sendReminder\([\s\S]*?\n(?=\})/, "");
  expect(text).not.toBe(billing);
  await withArchitecture(page, text);
  await page.getByTestId("node-list").getByRole("button", { name: "mailer" }).click(); // the minimap lies over the part
  await expect(page.getByTestId("node-details")).toContainText("mailer");
  await clickWord(page, modelText(page), "OverdueInvoices");
  await expect(traced(page)).toHaveText("OverdueInvoices");
  await expect(page.getByTestId("node-details")).toHaveCount(0);
  await modelText(page).fill(text.replaceAll("OverdueInvoices", "LateInvoices"));
  await expect(traced(page)).toHaveText("LateInvoices");
  await side(page, "Model");
  await expect.poll(() => selected(page)).toEqual(["view:LateInvoices"]);
  await box(page, "cmd:sendReminder").click();
  await side(page, "Architecture");
  await expect(nodeNamed(page, "API Server")).toBeVisible();
  await expect(traced(page)).toHaveCount(0);
  // A name that only archline has is traced, and the chosen one stays.
  await page.getByTestId("node-list").getByRole("button", { name: "reminder-sender" }).click(); // the minimap lies over this part too
  await page.getByRole("list", { name: "eventline names" }).getByRole("button", { name: "policy" }).click();
  await expect(traced(page)).toHaveText("policy");
  await side(page, "Model");
  await expect.poll(() => selected(page)).toEqual(["pol:reminder-sender"]);
});

test("a name chosen elsewhere is shown in its own context when the Model side draws another", async ({ page }) => {
  await withArchitecture(page);
  await side(page, "Model");
  await page.getByRole("combobox", { name: "Context" }).selectOption("Notifications");
  await expect(box(page, "view:OverdueInvoices")).toHaveCount(0);
  await side(page, "Architecture");
  await clickWord(page, modelText(page), "OverdueInvoices");
  await side(page, "Model");
  await expect.poll(() => selected(page)).toEqual(OVERDUE);
  await expect(page.getByRole("combobox", { name: "Context" })).toHaveValue("in:Billing");
  expect(await litLines(page)).toContain(lineOf(billing, "readmodel OverdueInvoices"));
});

test("while a flow plays, a press on a part chooses nothing", async ({ page }) => {
  const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
  await seed(page, [record("a", library, { project: { v: 1, screens: { on: true } } })], "#project=a&side=screens");
  await page.locator("#play").click();
  await expect(page.locator(".cue")).toBeVisible();
  const part = page.locator(".board .one .g-part[data-line]").first();
  await part.click({ position: { x: 4, y: 4 } });
  await expect(chosenPart(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Exit", exact: true }).click();
  await expect(page.locator(".cue")).toHaveCount(0);
  await expect(chosenPart(page)).toHaveCount(0);
  await page.locator(".board .one .g-part[data-line]").first().click({ position: { x: 4, y: 4 } });
  await expect(chosenPart(page)).toHaveCount(1);
});

test("the text on Screens goes to the chosen name's lines, also when it is shown again, and not while someone types", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 }); // too low for the whole text
  await all(page);
  const top = () => modelText(page).evaluate((el) => el.scrollTop);
  const lit = page.getByTestId("lit-line").or(page.getByTestId("soft-line")).first();
  // One that is on no screen comes from another side.
  await page.getByRole("combobox", { name: "Find a name" }).fill("mailer");
  await page.keyboard.press("Enter");
  await side(page, "Screens");
  await expect(lit).toBeInViewport();
  // One pressed on a screen.
  await page.locator(".tabs button", { hasText: "OverdueInvoices" }).click();
  await modelText(page).evaluate((el) => { el.scrollTop = 0; });
  await page.locator(".board .one h3 button").focus();
  await page.keyboard.press("Enter");
  await expect.poll(top).toBeGreaterThan(0);
  await expect(lit).toBeInViewport();
  await page.getByRole("button", { name: "Hide text" }).click();
  await page.getByRole("button", { name: "Show text" }).click();
  await expect(lit).toBeInViewport();
  // Typing moves the name's lines and leaves the text where it is.
  await modelText(page).press("ControlOrMeta+Home");
  await page.keyboard.type("\n");
  await page.waitForTimeout(500);
  expect(await top()).toBe(0);
});

test("a processor above the command that it sends is one box: found, chosen on Architecture, and left alone by the caret on its command", async ({ page }) => {
  const text = `context Shipping {
  readmodel ToShip = [ordered*, shipped*]
  guest -> order
    --> [ordered]
  from [ToShip] -> shipper -> ship
  shipper -> ship
    --> [shipped]
}
`;
  await withArchitecture(page, text);
  await nodeNamed(page, "shipper").click();
  await expect(traced(page)).toHaveText("shipper");
  await side(page, "Model");
  await expect(board(page).locator('.nd[data-label="shipper"]')).toHaveCount(1);
  await expect.poll(() => selected(page)).toEqual(["actor:ship"]);
  expect(await litLines(page)).toEqual([5]);
  await clickWord(page, modelText(page), "shipper -> ship\n    -->");
  await expect.poll(() => selected(page)).toEqual(["cmd:ship"]);
  const finder = page.getByRole("combobox", { name: "Find a name" });
  await finder.fill("shipper");
  await finder.press("Enter");
  await expect.poll(() => selected(page)).toEqual(["actor:ship"]);
});

test("each sender of one command is found, and chosen on Architecture, by its own box (#502)", async ({ page }) => {
  const text = `actor clerk
actor manager
context Rooms {
  clerk -> addRoom
    --> [room-added]
  manager -> addRoom
    --> [room-added]
  Manager -> addRoom
    --> [room-added]
}
`;
  await withArchitecture(page, text);
  const finder = page.getByRole("combobox", { name: "Find a name" });
  for (const [name, id] of [["manager", "actor:addRoom@manager"], ["clerk", "actor:addRoom"]]) {
    await side(page, "Architecture");
    await nodeNamed(page, name).click();
    await expect(traced(page)).toHaveText(name);
    await side(page, "Model");
    await expect.poll(() => selected(page)).toEqual([id]);
  }
  for (const [name, id] of [["manager", "actor:addRoom@manager"], ["clerk", "actor:addRoom"], ["Manager", "actor:addRoom@manager"]]) {
    await finder.fill(name);
    await finder.press("Enter");
    await expect.poll(() => selected(page)).toEqual([id]);
  }
});
