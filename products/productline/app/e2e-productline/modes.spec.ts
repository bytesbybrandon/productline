import { test, expect, type Locator, type Page } from "@playwright/test";
import { addArchitecture, board, modelText, nodes, openProjects, options, withArchitecture, pressOption, expectOption } from "./helpers";

// The dark and light mode (spec 078 FR-066).
const paper = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const toLight = (page: Page) => page.getByRole("button", { name: "Switch to light mode" });
const toDark = (page: Page) => page.getByRole("button", { name: "Switch to dark mode" });
const drawn = (page: Page) => board(page).locator("svg > rect").first().getAttribute("fill");
const NAVY = "rgb(13, 20, 48)";
const PAPER = "rgb(249, 249, 246)";

test("a first visit is light, whatever the device prefers, and the keyboard switches it on both sides", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./");
  await expect.poll(() => paper(page)).toBe(PAPER);
  await expectOption(page, "Light drawing", true);
  await toDark(page).focus();
  await page.keyboard.press("Enter");
  await expect(toLight(page)).toBeFocused();
  expect(await paper(page)).toBe(NAVY);
  await addArchitecture(page).click();
  await expect(nodes(page).first()).toBeVisible();
  expect(await paper(page)).toBe(NAVY);
  // Architecture's drawing and the panel beside it follow the mode.
  const sheet = page.locator("#diagram-region .al-paper");
  await expect(sheet).toHaveCSS("background-color", NAVY);
  await expect(page.locator("aside.right-0")).toHaveCSS("background-color", NAVY);
  await toLight(page).click();
  await expect(sheet).toHaveCSS("background-color", "rgb(250, 250, 247)");
  await expect(page.locator("aside.right-0")).toHaveCSS("background-color", PAPER);
  expect(await paper(page)).toBe(PAPER);
});

for (const [chosen, back] of [["nothing", PAPER], ["light", PAPER], ["dark", NAVY], ["another", PAPER]] as const) {
  test(`a load with ${chosen} stored never shows the other mode`, async ({ page }) => {
    // Every frame's colour, from before the page's own first line.
    await page.addInitScript(() => {
      const seen = ((window as unknown as { seen: string[] }).seen = [] as string[]);
      const look = () => {
        if (document.body) seen.push(getComputedStyle(document.body).backgroundColor);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto("./");
    if (chosen === "dark" || chosen === "light") await toDark(page).click();
    if (chosen === "light") await toLight(page).click();
    if (chosen === "another") await page.evaluate(() => localStorage.setItem("productline.v1.ui.mode", "another"));
    await page.reload();
    await expect(board(page)).toBeVisible();
    expect(await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)])).toEqual([back]);
    // The mode is there even when the app never runs.
    await page.route("**/*.js", (route) => route.abort());
    await page.reload();
    await expect(page.locator("#root")).toBeEmpty();
    expect(await paper(page)).toBe(back);
    await expect(page.locator("meta[name=color-scheme]")).toHaveAttribute("content", chosen === "dark" ? "dark" : "light");
  });
}

test("without scripts the page is light", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await expect(page.locator("body")).toHaveCSS("background-color", PAPER);
  await context.close();
});

test("a second tab keeps its mode until it is loaded again, and can still switch", async ({ page, context }) => {
  await page.goto("./");
  const other = await context.newPage();
  await other.goto("./");
  await toDark(page).click();
  expect(await paper(other)).toBe(PAPER);
  await toDark(other).click();
  await toLight(other).click();
  await page.reload();
  await expect(toDark(page)).toBeVisible();
  expect(await paper(page)).toBe(PAPER);
});

for (const old of [null, "on", "off", "", "other"]) {
  test(`a switch brings the drawing along, with ${old === null ? "nothing" : `"${old}"`} stored before`, async ({ page }) => {
    await page.goto("./");
    await page.evaluate((v) => (v === null ? localStorage.clear() : localStorage.setItem("productline.v1.ui.lightBoard", v)), old);
    await page.reload();
    const is = async (on: boolean) => {
      await expectOption(page, "Light drawing", on);
      await expect.poll(() => drawn(page)).toBe(on ? "#ffffff" : "#0a0e1a");
    };
    await is(!old || old === "on");
    await toDark(page).click();
    await is(false);
    await toLight(page).click();
    await is(true);
    await pressOption(page, "Light drawing");
    await page.reload();
    await is(false);
    await toDark(page).click();
    await is(false);
    await pressOption(page, "Light drawing");
    await is(true);
    await toLight(page).click();
    await is(true);
  });
}

test("a switch on Architecture brings the Model's drawing along", async ({ page }) => {
  await page.goto("./");
  await pressOption(page, "Light drawing");
  await addArchitecture(page).click();
  await toDark(page).click();
  await toLight(page).click();
  await page.getByTestId("side-switch").getByRole("button", { name: "Model" }).click();
  await expect.poll(() => drawn(page)).toBe("#ffffff");
});

test("a name the bar cuts is whole in the button's name and its tooltip", async ({ page }) => {
  await withArchitecture(page);
  const menu = page.getByRole("button", { name: "Projects, open: BillingPlatform" });
  await expect(menu).toHaveAttribute("title", "BillingPlatform");
});

test("the mode works for the visit when storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["getItem", "setItem"] as const) Storage.prototype[name] = () => { throw new DOMException("blocked", "SecurityError"); };
  });
  await page.goto("./");
  await expect.poll(() => paper(page)).toBe(PAPER);
  await toDark(page).click();
  expect(await paper(page)).toBe(NAVY);
  await toLight(page).click();
  expect(await paper(page)).toBe(PAPER);
});

for (const [width, model, architecture] of [[320, "menu", "menu"], [390, "menu", "menu"], [700, "bar", "menu"], [800, "bar", "bar"], [1100, "bar", "menu"], [1280, "bar", "bar"]] as const) {
  test(`the switch is in one place at ${width} px: ${model} on the Model, ${architecture} on Architecture`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const at = async (where: string) => {
      await expect(toDark(page)).toHaveCount(where === "bar" ? 1 : 0);
      const item = (await openProjects(page)).getByRole("menuitem", { name: "Switch to dark mode" });
      await expect(item).toHaveCount(where === "menu" ? 1 : 0);
      if (where === "menu") {
        // The menu moves its focus on a timer, so each press waits for the one before.
        for (const name of [/^New project$/, /^Open files$/, /^Copy link/, ...(width < 768 ? [/^Copy for your AI$/] : []), /^Download project file$/, /^Download text files$/, /^Export all/, /^Switch to dark mode$/]) {
          await page.keyboard.press("ArrowDown");
          await expect(page.getByRole("menuitem", { name })).toBeFocused();
        }
        await page.keyboard.press("Enter");
        expect(await paper(page)).toBe(NAVY);
        await (await openProjects(page)).getByRole("menuitem", { name: "Switch to light mode" }).click();
      } else await page.keyboard.press("Escape");
      await expect(page.getByTestId("projects-list")).toHaveCount(0);
    };
    await page.goto("./");
    await at(model);
    await withArchitecture(page);
    await at(architecture);
  });
}

for (const [mode, name, color] of [["dark", "navy", NAVY], ["light", "white", "rgb(255, 255, 255)"]]) {
  test(`what drops down is ${name} in the ${mode} mode`, async ({ page }) => {
    const back = (el: Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
    await page.goto("./");
    for (const menu of [openProjects, options]) {
      expect(await back(await menu(page))).toBe(color);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
    await page.getByRole("combobox", { name: "Find a name" }).fill("a");
    expect(await back(page.locator(".mb-names"))).toBe(color);
    await modelText(page).press("Control+End");
    await modelText(page).pressSequentially("\ncon");
    expect(await back(page.locator(".me-list"))).toBe(color);
  });
}
