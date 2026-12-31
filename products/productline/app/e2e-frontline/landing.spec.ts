import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "../e2e/settled";

// frontline's landing page in the production build (spec 076 FR-022): the film, the message, the wall, the way into the app,
// reduced motion, a phone, direct loads and axe.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const GAPS = 5;
const said = (page: Page) => page.getByLabel("What should the screen say?");
const mark = (page: Page) => page.locator(".easel .f-film");
const loose = (page: Page) => page.locator(".peel").evaluate((el) => Number(getComputedStyle(el).getPropertyValue("--k")));
// The film moves by at most 50 ms a frame, so a machine that draws a few frames a second needs more than the usual 5 s.
const off = (page: Page) => expect.poll(() => loose(page), { timeout: 15_000 }).toBe(1);
const peel = async (page: Page) => {
  await page.getByRole("button", { name: "Peel it back" }).click();
  await off(page);
};
// The full design comes after the first drawing (spec 076 FR-030); its error line has the words alone, where the wireframe adds the code.
const dressed = (page: Page) => expect(page.locator(".easel .gen--design")).toBeAttached();
const violations = async (page: Page) =>
  settled(page).then(async () => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.flatMap((v) => v.nodes.map((n) => `${v.id} at ${n.target.join(" ")}`)));

test("every address loads directly and after a reload", async ({ page }) => {
  for (const [address, title] of [["./", "frontline: what did you forget to draw?"], ["./app", "tool-library.dsl - frontline"], ["./app/", "tool-library.dsl - frontline"]]) {
    expect((await page.goto(address))!.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    expect((await page.reload())!.status()).toBe(200);
    await expect(page).toHaveTitle(title);
  }
});

test("the served page names frontline before any script runs", async ({ request }) => {
  const html = await (await request.get("./")).text();
  expect(html).toContain("<title>frontline</title>");
  expect(html).toContain('content="frontline turns an eventline model');
});

test("the page has a loose corner, and scrolling peels the film and lays it back", async ({ page }) => {
  await page.goto("./");
  await expect.poll(() => loose(page)).toBeCloseTo(0.075, 3);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => loose(page)).toBeGreaterThan(0.3);
  await page.mouse.wheel(0, -500);
  await expect.poll(() => loose(page)).toBeCloseTo(0.075, 3);
});

test("a written message clears the gap by the engine, and opens on its own screen in the app", async ({ page }) => {
  await page.goto("./");
  await dressed(page);
  await peel(page);
  await expect(page.locator(".ask__line")).toContainText("reject LOAN_LIMIT");
  await expect(mark(page)).toHaveText("LOAN_LIMIT has no message");
  const words = 'No more than "three" (or C:\\) // $& please';
  await said(page).fill(words);
  await expect(page.locator(".easel .g-error")).toHaveText(words);
  await expect(mark(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText(`${GAPS - 1} gaps left.`);
  await expect(page.locator(".ask__kept")).toContainText('LOAN_LIMIT="No more than \\"three\\" (or C:\\\\) // $& please"');
  await expect(page.locator(".scrap")).toHaveCount(0);

  await said(page).fill("");
  await expect(mark(page)).toHaveText("LOAN_LIMIT has no message");
  await expect(page.locator(".ask__kept")).toHaveCount(0);

  await said(page).fill(words);
  await page.getByRole("link", { name: "Open this screen in the app" }).click();
  await expect(page).toHaveURL(/\/app\/\?model=[0-9a-f-]{36}&level=design&screen=ToolPage&state=reject%3ALOAN_LIMIT$/);
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.locator(".models__button")).toContainText("tool-library copy");
    await expect(page.locator(".board .cap b")).toHaveText("ToolPage");
    await expect(page.locator(".one .gen--design .g-error")).toHaveText(words);
    await expect(page.locator("#cover-h")).toHaveText(`${GAPS - 1} gaps`);
  }
});

test("on a phone the way into the app takes the written message along, and answers no other gap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await dressed(page);
  await peel(page);
  await said(page).fill("Bring one back first.");
  await expect(page.getByRole("status")).toHaveText(`${GAPS - 1} gaps left.`);
  await page.getByRole("link", { name: "Open this screen in the app" }).click();
  await expect(page.locator("#cover-h")).toHaveText(`${GAPS - 1} gaps`);
});

test("the question stays where it is while the answer is written", async ({ page }) => {
  await page.goto("./");
  await peel(page);
  const top = async () => (await said(page).boundingBox())!.y;
  const before = await top();
  for (const words of ["a", "A longer answer that takes the model's line over one more row, and then some more of it to be sure."]) {
    await said(page).fill(words);
    await expect(page.locator(".ask__kept")).toContainText(words);
    expect(await top()).toBeCloseTo(before, 0);
  }
});

test("the example is typed in on a press", async ({ page }) => {
  await page.goto("./");
  await peel(page);
  await page.getByRole("button", { name: "Write one for me" }).click();
  await expect(page.locator(".easel .g-error")).toContainText("Bring one back to reserve another.");
  await expect(page.getByRole("link", { name: "Open this screen in the app" })).toBeVisible();
});

test("scrolling through the page settles every gap, one after another", async ({ page }) => {
  await page.goto("./");
  const end = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < end; y += 250) {
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(60);
  }
  await expect(page.locator(".last__go")).toContainText("Every gap in the tool library has an answer");
  await expect(page.locator(".tile .film--say:not([inert])")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Peel off the rest" })).toHaveCount(0);
  await page.locator(".last__go").getByRole("link", { name: "Open the app" }).click();
  await expect(page.locator("#cover-h")).toHaveText("Everything is covered");
  await expect(page.locator(".f-film")).toHaveCount(0);
  // Each page keeps its own layout on the one document they share (spec 076 plan, Risks).
  const windows = () => page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  expect(await windows()).toBe(1);
  await page.locator(".top .mark").click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await windows()).toBeGreaterThan(4);
  await expect(page.getByRole("status")).toBeEmpty();
});

test("with reduced motion only a press takes film off, and the keyboard reaches all of it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const end = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < end; y += 400) await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  expect(await loose(page)).toBeCloseTo(0.075, 3);
  await expect(page.locator(".tile .film--say:not([inert])")).toHaveCount(GAPS - 1);
  await expect(said(page)).toHaveValue("");

  await page.getByRole("button", { name: "Peel it back" }).press("Enter");
  await off(page); // it comes off on the next frame
  await expect(page.locator("#ask-h")).toBeFocused();
  for (let left = GAPS - 1; left; left--) {
    const sheet = page.locator(".tile .film--say:not([inert])").first();
    await sheet.press("Enter");
    await expect(page.locator(".tile__under:focus")).toHaveCount(1);
    await expect(page.getByRole("status")).toHaveText(`${left} ${left === 1 ? "gap" : "gaps"} left.`);
  }
  await page.getByRole("button", { name: "Peel off the rest" }).press("Enter");
  await expect(page.getByRole("status")).toHaveText("Nothing left out.");
  await expect(page.locator(".last__go").getByRole("link", { name: "Open the app" })).toBeFocused();
});

test("on a phone nothing scrolls sideways or stays put, and a small scroll takes the film off", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.mouse.wheel(0, 60);
  await off(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const el of [".peel", ".wall__pin"]) expect(await page.locator(el).evaluate((e) => getComputedStyle(e).position)).not.toBe("sticky");
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("without session storage the app opens the model as it ships", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new Error("no storage"); } }));
  await page.goto("./");
  await peel(page);
  await said(page).fill("words");
  await expect(page.locator(".easel .g-error")).toContainText("words");
  await page.locator(".head").getByRole("link", { name: "Open the app" }).click();
  await expect(page.locator("#cover-h")).toHaveText(`${GAPS} gaps`);
});

test("the page says its model is an example, and links to its text", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".foot")).toContainText("The tool library is an example model, written for this page.");
  await expect(page.getByRole("link", { name: "Read its text" })).toHaveAttribute("href", /products\/productline\/app\/src\/examples\/frontline\/tool-library\.dsl$/);
});

for (const [name, size] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`the page has no axe violation at ${name} width, before and after its gaps are closed`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(size);
    await page.goto("./");
    await page.getByRole("heading", { level: 1 }).waitFor();
    expect(await violations(page)).toEqual([]);
    await toSlider(page); // the slider and the full design come late
    expect(await violations(page)).toEqual([]);
    await page.getByRole("button", { name: "Peel it back" }).click();
    await page.getByRole("button", { name: "Peel off the rest" }).click();
    await expect(page.getByRole("status")).toHaveText("Nothing left out.");
    expect(await violations(page)).toEqual([]);
  });
}

// PERFORMANCE-STANDARDS.md: from a key in the message box to the drawn screen, with no pause.
test("a key in the message box shows on the screen within 100 ms", async ({ page }) => {
  await page.goto("./");
  await dressed(page);
  await peel(page);
  const took: number[] = [];
  for (const key of "No more") {
    await page.evaluate(() => performance.clearMarks());
    await said(page).press(key === " " ? "Space" : key);
    await page.waitForFunction(() => performance.getEntriesByName("pl:painted").length > 0);
    took.push(await page.evaluate(() => performance.getEntriesByName("pl:painted").at(-1)!.startTime - performance.getEntriesByName("pl:key").at(-1)!.startTime));
  }
  console.log(`key to painted on the landing page: ${took.map((t) => t.toFixed(1)).join(", ")} ms`);
  expect(Math.max(...took)).toBeLessThan(100);
});

// Each build shares index.html and public/ with archline, whose icon both of the others used to show (spec 076 FR-025).
test("the linked icon is frontline's mark, and archline's is not in the build", async ({ page, baseURL }) => {
  await page.goto("./");
  const link = page.locator('link[rel="icon"]');
  await expect(link).toHaveCount(1);
  const icon = new URL((await link.getAttribute("href"))!, page.url());
  expect(icon.pathname.startsWith(new URL(baseURL!).pathname)).toBe(true);
  const served = await page.request.get(icon.href);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toContain("image/svg+xml");
  expect(await served.text()).toBe(fs.readFileSync(new URL("../src/icons/frontline.svg", import.meta.url), "utf8"));
  expect((await page.request.get("./favicon.svg")).status()).toBe(404);
});

// The slider between the wireframe and the full design (spec 076 US5).
const slider = (page: Page) => page.getByRole("slider", { name: "Where the wireframe ends and the full design starts" });
const edge = (page: Page) => slider(page).evaluate((el) => Number((el as HTMLInputElement).value));
const toSlider = async (page: Page) => {
  await page.locator(".dress__frame").scrollIntoViewIfNeeded();
  await expect(page.locator(".look--dressed .gen--design")).toBeVisible();
};
// Between the wireframe's screen and the design's, which are both from the engine and inert.
const kept = (page: Page) => page.locator(".look--dressed").evaluate((el) => getComputedStyle(el).clipPath);

test("the slider rests between the two looks after one sweep, and the right one has the model's own tokens", async ({ page }) => {
  await page.goto("./");
  await toSlider(page);
  await expect.poll(() => edge(page)).toBe(45);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "45% wireframe, 55% full design");
  expect(await kept(page)).toContain("45%");
  const tokens = JSON.parse(fs.readFileSync(new URL("../src/examples/frontline/tool-library.tokens.json", import.meta.url), "utf8"));
  const value = (name: string) => page.locator(".look--dressed .gen--design").evaluate((el, n) => getComputedStyle(el).getPropertyValue(n), name);
  expect(await value("--t-accent")).toBe(tokens.color.accent.$value);
  expect(await value("--t-canvas")).toBe(tokens.color.canvas.$value);
  await expect(page.locator(".look .gen--wire .g-title")).toHaveText("CataloguePage");
  await expect(page.locator(".look--dressed .g-title")).toHaveText("Catalogue");
  // The page's own h2 rule stays off the drawn screens.
  expect(await page.locator(".look .gen--wire .g-title").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(24);
});

const hasFont = (page: Page) => page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Bricolage") && f.status === "loaded"));

test("the fields of the drawn screens are there to see, as in the app", async ({ page }) => {
  const fields = (where: string) => page.locator(`${where} .gen--design input`).evaluateAll((all) => all.map((el) => {
    const { opacity, position, borderTopWidth, borderTopColor, backgroundColor, paddingLeft } = getComputedStyle(el);
    return { opacity, position, borderTopWidth, borderTopColor, backgroundColor, paddingLeft };
  }));
  await page.goto("./");
  await dressed(page);
  await expect(page.locator(".tile .gen--design input").first()).toBeAttached();
  const seen = async (where: string) => expect(new Set((await fields(where)).map((f) => f.opacity)), where).toEqual(new Set(["1"]));
  await seen(".easel"); // before the scroll, which draws this screen again
  await seen(".tile");
  await toSlider(page);
  await seen(".look--dressed");
  const drawn = await fields(".look--dressed");
  expect(drawn.length).toBeGreaterThan(1);
  await page.goto("./app/?model=tool-library&level=design&screen=CataloguePage");
  await expect(page.locator(".gen--design input").first()).toBeVisible();
  expect(await fields("")).toEqual(drawn);
});

test("the design has the font of its tokens file, with its licence, and the app does not get it", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => { if (r.url().includes("bricolage")) fonts.push(r.url()); });
  await page.goto("./");
  await toSlider(page);
  expect(await hasFont(page)).toBe(true);
  expect(fonts).toHaveLength(1);
  const assets = fs.readdirSync(new URL("../dist-frontline/assets/", import.meta.url));
  const licence = await page.request.get(new URL(assets.find((f) => f.startsWith("OFL-bricolage"))!, fonts[0]).href);
  expect(await licence.text()).toContain("SIL Open Font License");
  await page.locator(".last__go").getByRole("link", { name: "Open the app" }).click();
  await expect(page.locator(".board")).toBeVisible();
  expect(await hasFont(page)).toBe(false);
});

test("without the font the design still comes, in the next font of the file", async ({ page }) => {
  await page.route(/bricolage/, (route) => route.abort());
  await page.goto("./");
  await toSlider(page);
  await expect(slider(page)).toBeVisible();
  expect(await hasFont(page)).toBe(false);
});

test("a font that never answers does not hold the design back, and nothing on the page moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/bricolage/, () => {});
  await page.goto("./");
  await page.locator(".dress__frame").scrollIntoViewIfNeeded();
  const tall = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await tall();
  await expect(page.locator(".look--dressed .gen--design")).toBeVisible();
  expect(await tall()).toBe(before);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("the mouse drags the edge, and stops the sweep", async ({ page }) => {
  await page.goto("./");
  await toSlider(page);
  const box = (await page.locator(".dress__frame").boundingBox())!;
  const y = Math.min(box.y + box.height / 2, 400);
  await page.mouse.move(box.x + box.width * 0.3, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 });
  await page.mouse.up();
  expect(Math.abs(await edge(page) - 75)).toBeLessThan(1.5);
  await page.waitForTimeout(400);
  expect(Math.abs(await edge(page) - 75)).toBeLessThan(1.5);
});

test("the keyboard moves the edge by a step that shows, and to both ends", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await toSlider(page);
  expect(await edge(page)).toBe(45); // nothing sweeps with reduced motion
  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  expect(await edge(page)).toBe(46);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("PageDown");
  expect(await edge(page)).toBe(35);
  await page.keyboard.press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "0% wireframe, 100% full design");
  await page.keyboard.press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100% wireframe, 0% full design");
});

test("a finger drags the edge on a phone", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("./");
  await toSlider(page);
  const box = (await page.locator(".dress__frame").boundingBox())!;
  const at = (far: number) => [{ x: box.x + box.width * far, y: Math.min(box.y + box.height / 2, 600) }];
  const touch = await context.newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0.45) });
  for (const far of [0.55, 0.7, 0.8]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(far) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => Math.abs(await edge(page) - 80)).toBeLessThan(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await context.close();
});

// The full design on the first screen and the wall (spec 076 FR-030, FR-031). `held` keeps its script back until it is let go.
const LATE = /\/assets\/Dressed-[^/]+\.js$/;
const held = async (page: Page) => {
  let go = () => {};
  const gate = new Promise<void>((done) => { go = done; });
  await page.route(LATE, async (route) => { await gate; await route.continue(); });
  return go;
};
const topOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!.y;

test("without the design's script the wireframes stay, and there is no slider", async ({ page }) => {
  let asked = 0;
  await page.route(LATE, (route) => { asked++; return route.abort(); });
  await page.goto("./");
  await expect.poll(() => asked).toBe(1);
  await expect(page.locator(".easel .gen--wire .g-title")).toHaveText("ToolPage");
  expect(await page.locator(".easel .g-title").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(24);
  await expect(page.locator(".tile .gen--wire")).toHaveCount(GAPS - 1);
  await page.locator(".dress__frame").scrollIntoViewIfNeeded();
  await expect(page.locator(".look .gen--wire .g-title")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.locator(".tag")).toHaveCount(0);
  await expect(page.locator(".last__go").getByRole("link", { name: "Open the app" })).toBeVisible();
});

test("the first screen and the wall change to the design under the film", async ({ page }) => {
  const go = await held(page);
  await page.goto("./");
  await expect(page.locator(".easel .gen--wire .g-title")).toHaveText("ToolPage");
  go();
  await expect(page.locator(".easel .gen--design .g-title")).toHaveText("Tool");
  await expect(page.locator(".easel .g-btn")).toHaveText("Reserve tool");
  expect(await mark(page).evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Archivo"); // frontline's own voice, not the brand's
  await expect(page.locator(".tile .gen--design .g-part")).toHaveCount(GAPS - 1); // one part under each sheet
  await expect(page.locator(".tile h3")).toHaveText(["Report damage", "Extend loan", "Repair queue", "Member standing"]);
  await expect(page.locator(".tile .f-film")).toHaveCount(0);
});

test("a design that comes while the visitor types moves neither the question nor the focus", async ({ page }) => {
  const go = await held(page);
  await page.goto("./");
  await peel(page);
  await said(page).pressSequentially("No more");
  const before = [await topOf(page, "#said"), await topOf(page, "#ask-h"), await page.evaluate(() => scrollY)];
  go();
  await expect(page.locator(".easel .gen--design .g-error")).toHaveText("No more");
  expect([await topOf(page, "#said"), await topOf(page, "#ask-h"), await page.evaluate(() => scrollY)]).toEqual(before);
  await expect(said(page)).toBeFocused();
  await page.keyboard.type(" tools");
  await expect(page.locator(".easel .gen--design .g-error")).toHaveText("No more tools");
});

for (const [name, size, reducedMotion] of [["on a phone", { width: 390, height: 844 }, "no-preference"], ["with reduced motion", { width: 1280, height: 800 }, "reduce"]] as const) {
  test(`${name} a design that comes after the film is off leaves the first screen as it is, and changes the wall ahead`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion });
    const go = await held(page);
    await page.goto("./");
    await peel(page);
    await said(page).scrollIntoViewIfNeeded();
    await said(page).fill("No more");
    const before = await topOf(page, "#said");
    const wall = await topOf(page, ".wall");
    go();
    await expect(page.locator(".look--dressed .gen--design")).toBeAttached();
    expect(await topOf(page, "#said")).toBe(before);
    expect(await topOf(page, ".wall")).toBe(wall);
    await expect(page.locator(".easel .gen--wire .g-error")).toHaveText("LOAN_LIMIT No more");
    await expect(page.locator(".tile .gen--design")).toHaveCount(wall >= size.height ? GAPS - 1 : 0);
  });
}
