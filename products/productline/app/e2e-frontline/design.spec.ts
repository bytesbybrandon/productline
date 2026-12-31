import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { runFrontline } from "../src/lib/frontline";
import { drawPage, readTokens } from "../src/lib/frontline-design";
import { grab, phoneEditor, slide, title } from "../e2e/look-editor";
import { menuButton, pick } from "./models";

// Spec 083: the full design in the app, and a model's own tokens file.
const read = (f: string) => fs.readFileSync(new URL(`../src/examples/frontline/${f}`, import.meta.url), "utf8");
const model = (page: Page) => page.getByTestId("model-text");
const design = (page: Page) => page.locator(".one .gen--design");
const level = (page: Page, name: string) => page.getByRole("radio", { name });
const notice = (page: Page) => page.locator(".kept");
const menu = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Tokens file" }).click();
  await page.locator("#tokens-menu").getByRole("button", { name, exact: true }).click();
};
const drop = async (page: Page, files: [string, string][]) => {
  await expect(page.locator(".board")).toBeVisible();
  await page.evaluate((files) => {
    const data = new DataTransfer();
    for (const [n, text] of files) data.items.add(new File([text], n));
    dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  }, files);
};
const accent = (hex: string) => JSON.stringify({ color: { accent: { $value: hex } } });
const styleOf = (page: Page, name: string) => design(page).evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), name);
const tokensKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".tokens.")).length);

test("the switch draws the same screen, state, size and place as the full design, and the address keeps it", async ({ page }) => {
  await page.goto("./app/?model=tool-library&size=tablet&screen=ToolPage&state=reject%3ATOOL_TAKEN");
  const frame = page.locator(".one .sheet");
  await expect(page.locator(".one .g-error")).toBeVisible();
  const before = await frame.boundingBox();
  await level(page, "Full design").check();
  await expect(design(page).locator(".g-title")).toHaveText("Tool");
  await expect(design(page).locator(".g-error")).toBeInViewport();
  expect(await frame.boundingBox()).toEqual(before);
  await expect(page).toHaveURL(/level=design&size=tablet&screen=ToolPage&state=reject/);
  await page.reload();
  await expect(design(page).locator(".g-error")).toBeVisible();
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(design(page)).toBeVisible();
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await level(page, "Wireframe").check();
  await expect(page.locator(".one .gen--wire")).toBeVisible();
  await expect(page).not.toHaveURL(/level/);
});

test("#624: a model without a system goes by its name in the menu, in the wireframe and in the full design", async ({ page }) => {
  await page.goto("./app/?model=tool-library&screen=ToolPage");
  await model(page).fill((await model(page).inputValue()).replace(/^system [^{]*\{[^}]*\}\n/m, ""));
  await page.locator("#model-name").fill("Acme tools");
  await page.locator("#model-name").blur();
  for (const [name, drawn] of [["Wireframe", page.locator(".one .gen--wire")], ["Full design", design(page)]] as const) {
    await level(page, name).check();
    await expect(drawn.locator(".g-nav b")).toHaveText("Acme tools");
  }
});

for (const [screen, at, fact, words] of [
  ["CataloguePage", "@front.cards", "@front.old(5m)", "This can be up to 5 minutes old."],
  ["ToolPage", 'part="Details")', "@front.old", "This can be out of date."],
]) {
  test(`spec 092: ${screen} says how old its read model can be, in the wireframe and in the full design`, async ({ page }) => {
    await page.goto(`./app/?model=tool-library&screen=${screen}`);
    await model(page).fill((await model(page).inputValue()).replace(at, `${at} ${fact}`));
    for (const [name, drawn] of [["Wireframe", page.locator(".one .gen--wire")], ["Full design", design(page)]] as const) {
      await level(page, name).check();
      await expect(drawn.getByText(words)).toBeVisible();
      expect((await new AxeBuilder({ page }).include(".one").analyze()).violations).toEqual([]);
    }
  });
}

test("a drawn screen's links open that screen in the app, its button says what it records, and Tab stays where it was", async ({ page }) => {
  await page.goto("./app/?model=tool-library&level=design&screen=CataloguePage");
  const link = design(page).getByRole("link", { name: "My loans", exact: true });
  await expect(link).toHaveAttribute("href", /^\?model=tool-library&level=design&screen=MyLoansPage$/);
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/screen=MyLoansPage/);
  await expect(link).toBeFocused();
  await design(page).getByRole("button", { name: "Renew membership" }).press("Enter");
  await expect(page.locator(".say")).toContainText("renewMembership would record");
  // Previous and Next page, and the like, are only drawn.
  await expect(page.locator(".thumb")).toHaveCount(0);
});

test("a line lights its part of the full design, and a part lights its lines", async ({ page }) => {
  await page.goto("./app/?model=tool-library&level=design&screen=ToolPage");
  const lines = (await model(page).inputValue()).split("\n");
  await model(page).evaluate((el: HTMLTextAreaElement, at) => { el.focus(); el.setSelectionRange(at, at); }, lines.slice(0, lines.findIndex((l) => l.includes("-> reserveTool("))).join("\n").length + 1);
  await model(page).press("ArrowRight");
  await expect(design(page).locator("[data-lit] h3")).toHaveText("Reserve tool");
  await design(page).getByText("Tool details").hover();
  await expect(design(page).locator("[data-lit] h3")).toHaveText("Tool details");
});

test("the last tab holds the engine's whole design, with its flows to click through", async ({ page }) => {
  await page.goto("./app/?model=tool-library&level=design");
  await page.getByRole("button", { name: "Design page" }).click();
  const whole = page.frameLocator("iframe.page");
  await expect(page.locator("iframe.page")).toHaveAttribute("sandbox", "");
  await whole.getByRole("link", { name: "Borrow tool" }).click();
  await expect(whole.getByRole("heading", { name: /Borrow tool, stop 1 of/ })).toBeVisible();
  await expect(whole.locator(".gen--design:visible")).toHaveCount(1);
  // The wireframe page's line links too.
  await level(page, "Wireframe").check();
  await whole.locator("a.cite").first().click();
  await expect(whole.locator("pre.src span:target")).toBeVisible();
});

// The engine's own fixture has the layout facts: cards, a side column, buttons on rows and links from rows.
const LAID_OUT = fs.readFileSync(new URL("../../../frontline/test/fixtures/tool-library.dsl", import.meta.url), "utf8");
const laidOut = async (page: Page, screen: string, tokens: [string, string][] = []) => {
  await page.goto("./app/?model=billing&level=design");
  await drop(page, [["laid-out.dsl", LAID_OUT], ...tokens]);
  await expect(menuButton(page)).toContainText("laid-out");
  await page.locator(".tabs").getByRole("button", { name: screen }).click();
};

test("a button on a row and a form in the side column each say and light their own command", async ({ page }) => {
  await laidOut(page, "MyLoansPage");
  const lines = (await model(page).inputValue()).split("\n");
  const caretOn = async (words: string) => {
    await model(page).evaluate((el: HTMLTextAreaElement, at) => { el.focus(); el.setSelectionRange(at, at); }, lines.slice(0, lines.findIndex((l) => l.includes(words))).join("\n").length + 1);
    await model(page).press("ArrowRight");
  };
  for (const [button, command] of [["Extend loan", "extendLoan"], ["Cancel reservation", "cancelReservation"]]) {
    await expect(design(page).getByRole("button", { name: button })).toHaveCount(3);
    await design(page).getByRole("button", { name: button }).nth(1).click();
    await expect(page.locator(".say")).toContainText(`${command} would record`);
    await caretOn(`-> ${command}(`);
    await expect(design(page).locator("[data-lit] .g-btn").first()).toHaveText(button);
  }
  await page.locator(".bar").getByRole("button", { name: "ALREADY_HANDED_OVER" }).click();
  await expect(design(page).locator("[data-said]")).toBeInViewport();
  await page.locator(".tabs").getByRole("button", { name: "ToolPage" }).click();
  await design(page).locator(".g-split > div").nth(1).getByRole("button", { name: "Reserve tool" }).click();
  await expect(page.locator(".say")).toContainText("reserveTool would record");
});

test("a row's link opens its screen in the app, which links back, and never the app inside a frame", async ({ page }) => {
  await laidOut(page, "CataloguePage");
  await expect(design(page).locator(".g-cards > li")).toHaveCount(3);
  await design(page).getByRole("link", { name: "Open Tool" }).nth(1).click();
  await expect(page).toHaveURL(/screen=ToolPage/);
  await expect(design(page).locator(".g-title")).toBeFocused();
  await design(page).getByRole("link", { name: "Back to Catalogue" }).click();
  await expect(page).toHaveURL(/screen=CataloguePage/);
  await page.getByRole("button", { name: "Design page" }).click();
  const whole = page.frameLocator("iframe.page");
  await whole.locator("#top").getByRole("link", { name: "Catalogue", exact: true }).click();
  await whole.getByRole("link", { name: "Open Tool" }).locator("visible=true").first().click();
  await expect(whole.locator(".g-title:visible")).toHaveText("Tool");
  await expect(whole.locator(".work, .stage")).toHaveCount(0);
});

for (const [width, size] of [[390, "Phone"], [820, "Tablet"], [1280, "Desktop"]] as const) {
  test(`at ${width} px the page opens at ${size} size, and a picked or named size wins`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const at of ["", "&level=design"]) {
      await page.goto(`./app/?model=tool-library&screen=ToolPage${at}`);
      await expect(page.locator(".one .gen")).toBeVisible();
      await expect(level(page, size)).toBeChecked();
      await expect(page).not.toHaveURL(/size=/);
      const scale = await page.locator(".one .sheet").evaluate((el) => el.clientWidth / parseFloat(getComputedStyle(el).getPropertyValue("--w")));
      expect(scale).toBeGreaterThan(0.45);
      const other = size === "Desktop" ? "Phone" : "Desktop";
      await level(page, other).check();
      await expect(page).toHaveURL(new RegExp(`size=${other.toLowerCase()}`));
      await page.reload();
      await expect(page.locator(".one .gen")).toBeVisible();
      await expect(level(page, other)).toBeChecked();
    }
  });
}

test("nothing of the app's own styles changes the design: it is drawn as the engine's own page draws it", async ({ page, context }) => {
  const theme = readTokens(read("tool-library.tokens.json")).theme;
  const own = await context.newPage();
  await own.setViewportSize({ width: 1280, height: 800 });
  const draw = (text: string) => own.setContent(drawPage((runFrontline(text) as { result: Parameters<typeof drawPage>[0] }).result, { theme }));
  await draw(read("tool-library.dsl"));
  const looks = (root: Element) => [root, ...root.querySelectorAll("*")].map((el) => {
    const css = getComputedStyle(el);
    return [el.className || el.tagName, ...["display", "color", "background-color", "font", "padding", "margin", "border-width", "border-radius", "gap", "letter-spacing", "text-decoration", "white-space", "vertical-align", "box-shadow", "cursor", "filter", "min-height", "accent-color", "text-underline-offset", "outline-width", "transition"].map((p) => `${p}: ${css.getPropertyValue(p)}`),
      // A side with no width has no style or color to see.
      ...["top", "right", "bottom", "left"].filter((s) => css.getPropertyValue(`border-${s}-width`) !== "0px").map((s) => `${s}: ${css.getPropertyValue(`border-${s}-style`)} ${css.getPropertyValue(`border-${s}-color`)}`)].join("; ");
  });
  const same = async (id: string, name: string) => {
    const theirs = await own.locator(`#${id} .gen--design`).evaluate((el, id) => { location.hash = id; return el.tagName; }, id).then(() => own.locator(`#${id} .gen--design`).evaluate(looks));
    const ours = await design(page).evaluate(looks);
    // The root's own height is set by where it stands.
    expect(ours.slice(1), name).toEqual(theirs.slice(1));
  };
  for (const [name, state, id] of [["ToolPage", "normal", "s2"], ["ToolPage", "reject:LOAN_LIMIT", "s2-3"], ["CataloguePage", "normal", "s1"], ["ReportDamageScreen", "normal", "s8"]]) {
    await page.goto(`./app/?model=tool-library&level=design&screen=${name}&state=${encodeURIComponent(state)}`);
    await same(id, name);
  }
  await draw(LAID_OUT);
  await laidOut(page, "CataloguePage", [["tokens.json", read("tool-library.tokens.json")]]);
  for (const [i, name] of ["CataloguePage", "ToolPage", "MyLoansPage", "FrontDeskPage", "RepairsPage"].entries()) {
    await page.locator(".tabs").getByRole("button", { name }).click();
    await expect(design(page)).toBeVisible();
    await same(`s${i + 1}`, `laid out, ${name}`);
  }
});

test("a tokens file opens by its button, changes only the drawn screens, and is there after a reload", async ({ page }) => {
  await page.goto("./app/?model=twitter-ui&level=design");
  await expect(page.locator(".bar")).toContainText("This is frontline's plain theme.");
  const app = () => page.evaluate(() => [document.documentElement, document.body, ...document.querySelectorAll(".top, .top .btn, .stage, .tabs button, .cover, .cover .btn, .model, .bar")].map((el) => { const s = getComputedStyle(el); return [s.color, s.backgroundColor, s.fontFamily, s.fontSize, s.borderColor, s.getPropertyValue("--t-accent")].join(); }));
  const before = await app();
  const loud = JSON.stringify({ color: { canvas: { $value: "#000000" }, text: { $value: "#ff00ff" }, accent: { $value: "#ffff00" } }, font: { body: { $value: "Papyrus" }, "body-size": { $value: "32px" } }, brand: { ink: { $value: "#123456" } } });
  await page.getByRole("button", { name: "Tokens file" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#tokens-menu").getByRole("button", { name: "Open a tokens file" }).click();
  await (await chooser).setFiles([{ name: "loud.json", mimeType: "application/json", buffer: Buffer.from(loud) }]);
  await expect(page.locator(".say")).toHaveText(/^tokens\.json sets 5 of 29 names, 1 not used, \d colors changed for contrast\.$/);
  await expect(menuButton(page)).toContainText("twitter-ui copy");
  await page.mouse.move(0, 0); // the button under the closed menu has the color of a button that is pointed at
  expect((await app()).join("\n")).toBe(before.join("\n"));
  await page.locator(".thumb .open").first().click();
  expect(await styleOf(page, "--t-accent")).toBe("#ffff00");
  await page.reload();
  expect(await styleOf(page, "--t-accent")).toBe("#ffff00");
  await page.getByRole("button", { name: "Tokens file" }).click();
  await expect(page.locator("#tokens-menu")).toContainText("A font shows only where it is installed.");
  await expect(page.locator("#tokens-menu")).toContainText("under the 4.5 that text needs");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Tokens file" })).toBeFocused();
});

test("a dropped file switches to the full design, downloads as it was given, and goes away with Undo", async ({ page }) => {
  await page.goto("./app/?model=billing&screen=InvoicesPage");
  const text = `${accent("#123456")}\r\n`;
  await drop(page, [["brand.json", text]]);
  await expect(design(page)).toBeVisible();
  expect(await styleOf(page, "--t-accent")).toBe("#123456");
  const saved = page.waitForEvent("download");
  await menu(page, "Download");
  expect((await saved).suggestedFilename()).toBe("billing copy.tokens.json");
  expect(fs.readFileSync(await (await saved).path(), "utf8")).toBe(text);
  await page.keyboard.press("Escape");
  // The plain theme over it, and back.
  await page.getByLabel("Identity").selectOption("Plain default");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#1c1c1c");
  await page.getByLabel("Identity").selectOption("tokens.json");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#123456");
  await menu(page, "Remove");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#1c1c1c");
  expect(await tokensKeys(page)).toBe(0);
  await expect(page.locator("#undo-tokens")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#123456");
  await expect(page.getByRole("button", { name: "Tokens file" })).toBeFocused();
});

test("the starter file opens as it is, and a wrong file names every problem and changes nothing", async ({ page }) => {
  await page.goto("./app/?model=twitter-ui&level=design");
  const saved = page.waitForEvent("download");
  await menu(page, "Download a starter");
  const starter = fs.readFileSync(await (await saved).path(), "utf8");
  await page.keyboard.press("Escape");
  await drop(page, [["wrong.json", '{ "color": { "accent": { "$value": "red" }, "text": { "$value": 3 } } }']]);
  await expect(notice(page).filter({ hasText: "wrong.json was not opened, and nothing has changed." }).locator("li")).toHaveCount(2);
  await expect(menuButton(page)).not.toContainText("copy");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(notice(page).locator("li")).toHaveCount(0);
  await drop(page, [["a.json", starter], ["b.json", starter]]);
  await expect(notice(page).first()).toContainText("Drop one of them");
  await drop(page, [["tokens.json", starter]]);
  await expect(page.locator(".say")).toHaveText("tokens.json sets 29 of 29 names.");
});

test("the tokens file is edited in the app: the screens follow, a mistake waits, and it can be undone", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  const text = page.getByLabel("The whole file");
  await menu(page, "Edit here");
  await expect(title(page)).toBeFocused();
  await expect(model(page)).toHaveAttribute("tabindex", "-1");
  await text.fill(accent("#123456"));
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#123456");
  await expect(menuButton(page)).toContainText("billing copy");
  // The docs open beside the editor, at the names a file can set.
  const [docs] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "What it can set, in a new tab" }).click()]);
  await expect(docs.locator("#tokens-file")).toBeInViewport();
  await docs.close();
  await page.getByLabel("accent", { exact: true }).fill("#654321");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#654321");
  await expect(text).toHaveValue(/"#654321"/);
  // A mistake is not applied, and the last look stays.
  await text.fill('{ "color": ');
  await expect(page.locator("#tokens-state")).toContainText("Not applied yet.");
  expect(await styleOf(page, "--t-accent")).toBe("#654321");
  const { violations } = await new AxeBuilder({ page }).include(".tokens-pane").analyze();
  expect(violations).toEqual([]);
  // Another model asks first, and No keeps the text.
  page.once("dialog", (d) => void d.dismiss());
  await pick(page, "twitter-ui");
  await expect(text).toHaveValue('{ "color": ');
  await page.getByRole("button", { name: "Undo changes" }).click();
  await expect(menuButton(page)).not.toContainText("copy");
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#0a6349");
  await text.fill(accent("#123456"));
  await page.getByRole("button", { name: "Done" }).click();
  await expect(text).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tokens file" })).toBeFocused();
  await page.reload();
  expect(await styleOf(page, "--t-accent")).toBe("#123456");
});

const tokensText = (page: Page) => page.getByLabel("The whole file");
const undoChanges = (page: Page) => page.getByRole("button", { name: "Undo changes" });

test("Edit look opens the look editor with one press, from the wireframe, while a flow plays and with the model hidden", async ({ page }) => {
  await page.goto("./app/?model=tool-library&screen=ToolPage");
  const text = page.getByLabel("The whole file");
  const look = page.getByRole("button", { name: "Edit look" });
  await look.click();
  await expect(design(page)).toBeVisible();
  await expect(title(page)).toBeFocused();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(look).toBeFocused();
  // Its neighbour says Tokens, and keeps its whole name for a screen reader and over its menu.
  await expect(page.getByRole("button", { name: "Tokens file" })).toHaveText(/^Tokens\s*▾$/);
  await page.getByRole("button", { name: "Tokens file" }).click();
  await expect(page.getByRole("group", { name: "Tokens file" }).getByRole("heading", { name: "Tokens file" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#play").click();
  await expect(page.locator(".is-playing")).toBeVisible();
  await look.click();
  await expect(page.locator(".is-playing")).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await page.getByRole("button", { name: "Hide model" }).click();
  await expect(text).toBeHidden();
  await look.click();
  await expect(title(page)).toBeFocused();
});

test("a slider names its group and its unit, and changes only its own value, once it is moved", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await menu(page, "Edit here");
  const text = tokensText(page);
  const file = '{ "color": { "accent": { "$value": "#123456" } }, "radius": { "card": { "$value": "300px" } }, "font": { "body-size": { "$value": 18 } } }';
  await text.fill(file);
  const slider = (name: string) => page.getByRole("slider", { name, exact: true });
  await expect(page.getByRole("slider")).toHaveCount(7);
  // What the file leaves out shows the plain theme's value, and a value past the end is said as it is. Neither is written.
  await expect(slider("Corners, control")).toHaveAttribute("aria-valuetext", "6 px");
  await expect(slider("Text sizes, small")).toHaveAttribute("aria-valuetext", "0.875 rem");
  await expect(slider("Corners, card")).toHaveAttribute("aria-valuetext", "300 px");
  await expect(slider("Text sizes, body")).toHaveAttribute("aria-valuetext", "18 px");
  await expect(text).toHaveValue(file);
  await slider("Corners, control").press("ArrowRight");
  await expect(slider("Corners, control")).toBeFocused();
  await expect.poll(() => styleOf(page, "--t-radius")).toBe("7px");
  await expect(text).toHaveValue(file.replace('"300px" } }', '"300px" }, "control": { "$value": "7px" } }'));
  await slider("Text sizes, body").press("ArrowLeft");
  await expect(text).toHaveValue(/"body-size": \{ "\$value": "17px" \}/);
  // One drag is one step of the browser's undo, and the text follows when it is let go.
  const before = await text.inputValue();
  await grab(page, slider("Corners, card"), 16);
  await slide(page, slider("Corners, card"), 8);
  await expect.poll(() => styleOf(page, "--t-card")).toBe("8px");
  await expect(text).toHaveValue(before);
  await page.mouse.up();
  await expect(text).toHaveValue(before.replace("300px", "8px"));
  await page.keyboard.press("Control+z");
  await expect(text).toHaveValue(before);
});

test("a slider that comes back to where it was leaves the text as the screens show it", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await menu(page, "Edit here");
  const text = tokensText(page);
  await text.fill('{ "color": { "accent": { "$value": "#123456" } } }');
  const card = page.getByRole("slider", { name: "Corners, card", exact: true });
  await grab(page, card, 16);
  await slide(page, card, 8);
  await page.mouse.up();
  await expect(text).toHaveValue(/"card": \{ "\$value": "8px" \}/);
  await text.fill(accent("#654321"));
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#654321");
});

phoneEditor((page) => page.goto("./app/?model=billing&level=design"), "Edit look");

for (const width of [1280, 1360, 1440]) {
  test(`at ${width} px the full design's controls stay on one row, also with a long model name`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("./app/?model=tool-library&level=design");
    expect(await page.locator(".models__name").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); // the example's own name is whole
    await page.locator('.top input[accept=".dsl,.txt"]').setInputFiles({ name: "a-very-long-model-name-of-a-billing-platform.dsl", mimeType: "text/plain", buffer: Buffer.from(read("tool-library.dsl")) });
    await expect(menuButton(page)).toContainText("a-very-long");
    await expect(page.locator("#play")).toBeVisible();
    expect((await page.locator(".top").boundingBox())!.height).toBeLessThan(70);
  });
}

test("Ctrl+Z in the tokens file takes back a picked color and Undo changes, and never reaches the hidden model", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await model(page).press("Control+End");
  await page.keyboard.type("// kept");
  const mine = await model(page).inputValue();
  await menu(page, "Edit here");
  const text = tokensText(page);
  const ships = await text.inputValue();
  await page.getByLabel("accent", { exact: true }).fill("#654321");
  await expect(text).toHaveValue(/"#654321"/);
  await expect(page.getByLabel("accent", { exact: true })).toBeFocused();
  const picked = await text.inputValue();
  await undoChanges(page).click();
  await expect(text).toHaveValue(ships);
  await expect(text).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(text).toHaveValue(picked);
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#654321");
  for (const at of [text, page.getByRole("button", { name: "Done" }), page.getByLabel("accent", { exact: true })]) {
    await at.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
    await expect(model(page)).toHaveValue(mine);
  }
  await expect(text).toHaveValue(ships);
  await page.getByRole("button", { name: "Done" }).click();
  await model(page).focus();
  await expect(async () => {
    await page.keyboard.press("Control+z");
    expect(await model(page).inputValue()).not.toBe(mine);
  }).toPass();
});

test("text with a problem is not lost to another tab or to another file, and Undo changes keeps the other tab's file", async ({ page, context }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await menu(page, "Edit here");
  const text = tokensText(page);
  await text.fill(accent("#111111"));
  await expect(menuButton(page)).toContainText("billing copy");
  const other = await context.newPage();
  await other.goto(page.url());
  await menu(other, "Edit here");
  const unfinished = '{ "color": ';
  await text.fill(unfinished);
  await tokensText(other).fill(accent("#222222"));
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#222222");
  await expect(text).toHaveValue(unfinished);
  page.once("dialog", (d) => void d.dismiss());
  await drop(page, [["b.json", accent("#333333")]]);
  await expect(text).toHaveValue(unfinished);
  await undoChanges(page).click();
  await expect(text).toHaveValue(accent("#222222"));
  await expect(tokensText(other)).toHaveValue(accent("#222222"));
  await text.fill(unfinished);
  page.once("dialog", (d) => void d.accept());
  await drop(page, [["b.json", accent("#333333")]]);
  await expect(text).toHaveValue(accent("#333333"));
  await text.fill(unfinished);
  page.once("dialog", (d) => void d.dismiss());
  await menu(page, "Remove");
  await expect(text).toHaveValue(unfinished);
});

test("with full storage a tokens file written here can be downloaded, leaving asks first, and it is kept once there is room", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await menu(page, "Edit here");
  await tokensText(page).fill(accent("#111111"));
  await expect(menuButton(page)).toContainText("billing copy");
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    w.full = true;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (w.full && k.includes("tokens.")) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await tokensText(page).fill(accent("#444444"));
  const says = notice(page).filter({ hasText: "This browser could not keep the tokens file" });
  const saved = page.waitForEvent("download");
  await says.getByRole("button", { name: "Download the tokens file" }).click();
  expect(fs.readFileSync(await (await saved).path(), "utf8")).toBe(accent("#444444"));
  page.once("dialog", (d) => { expect(d.message()).toContain("is not kept with your last changes"); void d.dismiss(); });
  await pick(page, "twitter-ui");
  await expect(tokensText(page)).toHaveValue(accent("#444444"));
  await page.evaluate(() => { (window as unknown as { full: boolean }).full = false; });
  await tokensText(page).fill(accent("#555555"));
  await expect(says).toHaveCount(0);
  await page.reload();
  expect(await styleOf(page, "--t-accent")).toBe("#555555");
});

test("on a phone the page's messages stand over the look's editor, not behind it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Edit look" }).click();
  await page.getByRole("slider", { name: "Corners, card", exact: true }).press("ArrowRight");
  const says = notice(page).filter({ hasText: "This browser could not keep the tokens file" });
  await expect(says).toBeInViewport({ ratio: 1 });
  const at = (await says.boundingBox())!;
  expect(at.y + at.height).toBeLessThanOrEqual(844 / 2);
});

for (const width of [390, 1280]) {
  test(`at ${width} px a tokens file can be written from the plain theme, and nothing runs off the side`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("./app/?model=twitter-ui&level=design");
    await menu(page, "Write one here");
    await expect(page.locator("#tokens-state")).toHaveText("tokens.json sets 29 of 29 names.");
    await expect(menuButton(page)).not.toContainText("copy"); // looking changes nothing
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("two tabs: the other one takes the new tokens at once", async ({ page, context }) => {
  await page.goto("./app/?model=billing");
  await drop(page, [["a.json", accent("#111111")], ["mine.dsl", read("billing.dsl")]]);
  await expect(menuButton(page)).toContainText("mine");
  await page.locator(".thumb .open").first().click();
  const other = await context.newPage();
  await other.goto(page.url());
  expect(await styleOf(other, "--t-accent")).toBe("#111111");
  await drop(page, [["b.json", accent("#222222")]]);
  await expect.poll(() => styleOf(other, "--t-accent")).toBe("#222222");
});

test("with storage full the design is drawn, and the page says the file is not kept", async ({ page }) => {
  await page.goto("./app/?model=billing&screen=InvoicesPage");
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
  await drop(page, [["a.json", accent("#111111")]]);
  await expect.poll(() => styleOf(page, "--t-accent")).toBe("#111111");
  await expect(page.locator(".says")).toContainText("could not keep the tokens file");
});

test("a text that does not parse keeps the last design, faded", async ({ page }) => {
  await page.goto("./app/?model=billing&level=design&screen=InvoicesPage");
  await expect(design(page)).toBeVisible();
  await model(page).fill("system {");
  await expect(page.locator(".is-stale .gen--design")).toBeVisible();
});

test("a hostile model and tokens file put nothing of theirs on the page and send no request", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => { errors.push(d.message()); void d.dismiss(); });
  const bad = `<img src=//evil.example/x onerror=alert(1)></style><script>alert(2)</script>`;
  const text = `system Bad { }
actor Person { auth: session }
context Work {
  boundary Item(id)
  Person -> addItem(id: id, name: text) in Item(id)
    @trigger(type=ui, name="javascript:alert(3)", part="${bad}")
    @front.message(NAME_EMPTY="${bad}' onmouseover='alert(4)")
    --[name is empty]--> reject NAME_EMPTY
    --[default]--> [item-added { id, name }]
  readmodel Items(id: id) = [item-added*(id)] => { name: text }
    @query(returns=list)
    @trigger(type=ui, name="${bad}", part="list")
    @front.empty("${bad}")
}
`;
  await page.goto("./app/?model=billing&level=design");
  await expect(page.locator(".thumb")).not.toHaveCount(0);
  await page.waitForLoadState("networkidle");
  const sent: string[] = [];
  page.on("request", (r) => { if (!/^(data|blob|about):/.test(r.url())) sent.push(r.url()); });
  // Values with a closing tag, a url( or a declaration of their own are refused by name, and shown as text.
  const wrong = { color: { accent: { $value: "#fff;background:url(//evil.example/a)" }, text: { $value: "url(javascript:alert(5))" } }, font: { body: { $value: ["</style><script>alert(6)</script>"] } }, shadow: { card: { $value: "0 0 url(//evil.example/b)" } } };
  await drop(page, [["bad.dsl", text], [`${bad.replaceAll("/", ":")}.json`, JSON.stringify(wrong)]]);
  await expect(notice(page).locator("li")).toHaveCount(4);
  // The hostile model is the one that is open, and its words are drawn as text.
  await expect(menuButton(page)).toContainText("bad");
  await expect(page.locator(".board")).toContainText("<img src=//evil.example/x onerror=alert(1)>");
  const clean = async () => {
    expect(await page.locator(".board :is(script, img, style, iframe), .says :is(script, img), .menu :is(script, img)").count()).toBe(0);
    expect(await page.locator(".board, .says, .cover").evaluateAll((all) => all.flatMap((el) => [...el.querySelectorAll("*")]).flatMap((el) => [...el.attributes]).filter((a) => /^on/i.test(a.name) || (["href", "src", "action"].includes(a.name) && !a.value.startsWith("?"))).map((a) => `${a.name}=${a.value}`))).toEqual([]);
  };
  await clean();
  // One that is accepted: its unknown names are markup, and its font is named like an address.
  await drop(page, [["ok.json", JSON.stringify({ color: { accent: { $value: "#00ff00" }, [bad]: { $value: "#000000" } }, font: { body: { $value: "url(evil.example)" } } })]]);
  await expect(page.locator(".say")).toContainText("sets 2 of 29 names, 1 not used");
  await expect(page.locator(".thumb")).toHaveCount(2);
  await clean();
  await page.locator(".thumb .open").first().click();
  const named = design(page).locator('a[href*="javascript"]').first();
  await expect(named).toHaveAttribute("href", /^\?model=.*javascript/);
  await named.click();
  await expect(page).toHaveURL(/\/app\/\?model=.*screen=javascript/);
  await clean();
  for (const state of await page.locator(".bar .state").all()) { await state.click(); await clean(); }
  await expect(design(page)).toContainText("onmouseover='alert(4)");
  await design(page).locator(".g-links a").first().click();
  await clean();
  await expect(page).toHaveURL(/\/app\/\?model=/);
  await page.getByRole("button", { name: "Tokens file" }).click();
  await expect(page.locator("#tokens-menu")).toContainText("<img src=");
  await clean();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Design page" }).click();
  const whole = page.frameLocator("iframe.page");
  await expect(whole.locator("#top")).toBeVisible();
  await expect(whole.locator("body")).toContainText("<img src=//evil.example/x onerror=alert(1)>");
  expect(await whole.locator("script, img, iframe").count()).toBe(0);
  expect(await whole.locator("*").evaluateAll((all) => all.flatMap((el) => [...el.attributes]).filter((a) => /^on/i.test(a.name)).map((a) => a.name))).toEqual([]);
  expect(await whole.locator("a").evaluateAll((all) => all.map((a) => a.getAttribute("href")!).filter((h) => !h.startsWith("#")))).toEqual([]);
  expect(errors).toEqual([]);
  expect(sent).toEqual([]);
});

test("after a move in the browser's history the address names the model that is open", async ({ page }) => {
  await page.goto("./app/?model=billing");
  await page.locator(".skip").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#stage")).toBeFocused();
  await pick(page, "tool-library");
  await expect(page).toHaveURL(/model=tool-library/);
  await page.goBack();
  await expect(page).toHaveURL(/model=tool-library/);
  await page.reload();
  await expect(menuButton(page)).toContainText("tool-library");
});

for (const at of ["billing", "tool-library", "twitter-ui"]) {
  test(`axe finds nothing serious in ${at}'s full design`, async ({ page }) => {
    await page.goto(`./app/?model=${at}&level=design`);
    for (const open of [false, true]) {
      if (open) await page.locator(".thumb .open").first().click();
      else await page.getByRole("button", { name: "Tokens file" }).click();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
      if (!open) await page.keyboard.press("Escape");
    }
  });
}

test("Delete takes the tokens along, and Undo brings both back", async ({ page }) => {
  await page.goto("./app/?model=billing");
  await drop(page, [["mine.dsl", read("billing.dsl")], ["a.json", accent("#111111")]]);
  await expect(menuButton(page)).toContainText("mine");
  await expect.poll(() => tokensKeys(page)).toBe(1);
  await menuButton(page).click();
  await page.getByRole("button", { name: /^Delete/ }).first().click();
  await expect.poll(() => tokensKeys(page)).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(menuButton(page)).toContainText("mine");
  expect(await tokensKeys(page)).toBe(1);
  await page.locator(".thumb .open").first().click();
  expect(await styleOf(page, "--t-accent")).toBe("#111111");
});

test("example values from the model's scenarios show in the app and on the design page, each with its scenario", async ({ page }) => {
  await page.goto("./app/?model=tool-library&level=design");
  await drop(page, [["examples.dsl", fs.readFileSync(new URL("../../../frontline/test/fixtures/examples.dsl", import.meta.url), "utf8")]]);
  await expect(menuButton(page)).toContainText("examples");
  await page.locator(".tabs").getByRole("button", { name: "ToolsPage" }).click();
  const shows = async (drawn: Locator) => {
    const form = drawn.locator(".g-form");
    await expect(form.getByLabel("Name")).toHaveValue('Drill "9000"');
    await expect(form.getByLabel("Deposit")).toHaveValue("");
    await expect(form.locator(".g-note")).toHaveText("Example from the scenario “The clerk adds a drill”");
    const rows = drawn.locator("tbody tr");
    await expect(rows.nth(0)).toContainText('Saw <b>& "co"</b>');
    await expect(rows.nth(0).getByLabel("Name")).toHaveValue("");
    await expect(rows.nth(1).getByLabel("Name")).toHaveValue("Drill two");
    await expect(rows.nth(2).locator(".g-bar")).toHaveCount(3);
  };
  await shows(design(page));
  await page.locator(".bar").getByRole("button", { name: "NAME_MISSING" }).click();
  await expect(design(page).locator(".g-form").getByLabel("Deposit")).toHaveValue("5");
  await page.getByRole("button", { name: "Design page" }).click();
  const whole = page.frameLocator("iframe.page");
  await whole.getByRole("link", { name: "Tools", exact: true }).first().click();
  await shows(whole.locator("#s1 .gen--design"));
});

for (const width of [390, 820, 1280]) {
  test(`at ${width} px nothing runs off the side, and the tokens menu is whole`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("./app/?model=tool-library&level=design&screen=ToolPage");
    await expect(design(page)).toBeVisible();
    await page.getByRole("button", { name: "Tokens file" }).click();
    const box = (await page.locator("#tokens-menu").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
