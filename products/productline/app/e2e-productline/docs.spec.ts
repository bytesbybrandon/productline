import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { addArchitecture, billing, box, hideSide, modelText, openProjects, part, projectId, record, seed, stored, unfold } from "./helpers";

// productline's docs, one page beside the landing page (spec 094). room.spec.ts checks that nothing on it moves while it loads.
const pages = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const docs = `${pages.site}docs/`;
const withRoom = async (page: Page) => {
  await page.goto(docs);
  await expect(page.locator(".room canvas[role=img]")).toBeVisible();
};

// Nothing on the page may fail unseen.
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on("pageerror", (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

test("the docs name the app's buttons as the app does (FR-011)", async ({ page }) => {
  await page.goto(docs);
  const names = await page.locator("main strong").allTextContents();
  expect(names).toContain("Bring in … from archline"); // bring-in.spec.ts has it in the app
  await seed(page, [record("a", billing)], "#project=a");
  await openProjects(page);
  for (const name of new Set(names.filter((n) => !n.includes("…") && n !== "Arch" && n !== "Download" && n !== "Hide from project"))) {
    const words = new RegExp(`^${name}`);
    await expect(page.getByRole(/^(Add |Details|Use your AI)/.test(name) ? "button" : "menuitem", { name: words, includeHidden: true }).first(), name).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await addArchitecture(page).click();
  await unfold(page);
  await expect(part(page, "architecture").getByRole("button", { name: "Hide from project" })).toHaveText("Hide from project"); // only on a side that is there
  await page.getByRole("tab", { name: "Arch", exact: true }).click();
  await page.getByTestId("arch-text").fill("cache Nothing\nhalf a li"); // saved as typed, as the docs say
  await expect.poll(async () => (await stored(page, "a")).project.architecture.text).toContain("half a li");
});

const look = JSON.stringify({ color: { accent: { $value: "#123456" } } });

for (const side of ["Architecture", "Screens"] as const) {
  test(`hidden, ${side} loses nothing, gives no warning, and is left out of links and text files, but not of the project file`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const key = side === "Architecture" ? "architecture" : "screens";
    // One thing to check in each: a cache for nothing, and a read model that is on no screen.
    const kept = side === "Architecture" ? { on: true, rev: 1, text: "cache Nothing redis ttl 5m\n" } : { on: true, tokens: look };
    const mark = side === "Architecture" ? "cache Nothing" : "#123456";
    await seed(page, [record("a", billing, { name: "billing", project: { v: 1, [key]: kept } })], "#project=a");
    await box(page, "view:OverdueInvoices").click();
    await unfold(page);
    const heading = part(page, key).getByRole("heading");
    const press = async (name: string) => { await openProjects(page); await page.getByRole("menuitem", { name }).click(); };
    const download = async (name: string) => { const saved = page.waitForEvent("download"); await press(name); return saved; };
    const link = async () => {
      await page.evaluate(() => navigator.clipboard.writeText(""));
      await press("Copy link");
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/#(play|share)=/);
      return Buffer.from(/#\w+=([\w-]+)/.exec(await page.evaluate(() => navigator.clipboard.readText()))![1], "base64url").toString();
    };
    await expect(heading).toHaveText(`${side}1 to check`);
    expect(await link()).toContain(mark);
    await hideSide(page, side);
    await expect(heading).toHaveText(`Add ${side}`);
    await expect(page.getByText("1 to check")).toHaveCount(0);
    await expect.poll(async () => (await stored(page, "a")).project[key]).toMatchObject({ ...kept, on: false });
    expect((await download("Download text files")).suggestedFilename()).toBe("billing.dsl"); // with a second file it would be a zip
    expect(fs.readFileSync(await (await download("Download project file")).path(), "utf8")).toContain(mark);
    expect(await link()).not.toContain(mark);
    await page.getByRole("button", { name: `Add ${side}` }).press("Enter"); // "Link copied." lies over the open panel for 10 seconds
    await expect.poll(async () => (await stored(page, "a")).project[key]).toMatchObject(kept);
  });
}

test("a model from frontline's app and its look are taken over by file, as the docs say", async ({ page }) => {
  await page.goto(`${pages.frontline}app/?model=billing&screen=InvoicesPage&level=design`);
  const save = async (from: Locator) => { const saved = page.waitForEvent("download"); await from.getByRole("button", { name: "Download", exact: true }).click(); return fs.readFileSync(await (await saved).path(), "utf8"); };
  const choose = async (press: Locator, name: string, text: string) => {
    const asked = page.waitForEvent("filechooser");
    await press.click();
    await (await asked).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  };
  const tokens = page.locator("#tokens-menu");
  await page.getByRole("button", { name: "Tokens file" }).click();
  await choose(tokens.getByRole("button", { name: "Open another" }), "brand.json", look);
  await expect(page.locator(".say")).toContainText("sets 1 of 29 names");
  await page.getByRole("button", { name: "Tokens file" }).click();
  const brand = await save(tokens);
  expect(brand).toBe(look);
  await page.keyboard.press("Escape");
  const model = await save(page.locator("body"));

  await page.goto("./");
  await openProjects(page);
  await expect(page.getByRole("menuitem", { name: /frontline/ })).toHaveCount(0); // else the docs should name that way
  await choose(page.getByRole("menuitem", { name: "Open files" }), "from-frontline.dsl", model);
  await expect(modelText(page)).toHaveValue(model);
  await expect(page.getByTestId("project-name")).toHaveText("from-frontline");
  await page.getByRole("button", { name: "Add Screens" }).click();
  await expect(page.locator(".gen").first()).toBeVisible();
  await openProjects(page);
  await choose(page.getByRole("menuitem", { name: "Open files" }), "from-frontline.tokens.json", brand);
  await expect.poll(() => page.locator(".gen").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--t-accent"))).toBe("#123456");
  expect((await stored(page, await projectId(page))).project.screens.tokens).toBe(look);
});

test("Docs in the projects menu leads here, and what was typed just before is saved (FR-013)", async ({ page }) => {
  await page.goto("./");
  await modelText(page).fill(billing);
  const id = await projectId(page);
  await modelText(page).press("End");
  await modelText(page).pressSequentially("// typed last");
  await openProjects(page);
  await page.getByRole("menuitem", { name: "Docs" }).click();
  await expect(page).toHaveURL(new RegExp(`${docs}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How the sides fit");
  expect((await stored(page, id)).text).toContain("// typed last");
});

for (const [width, height] of [[1280, 800], [1024, 768], [390, 844], [820, 1180], [1920, 1080], [2560, 1440]]) {
  test(`each link of the list opens its section with the Room turned to that side at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await withRoom(page);
    const on = page.locator(".turn [aria-pressed=true]"); // on a phone the buttons are hidden, and still say it
    await expect(on).toHaveText("Corner");
    const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
    expect(await links.count()).toBeGreaterThan(5);
    for (const link of await links.all()) {
      const part = page.locator((await link.getAttribute("href"))!);
      await link.click();
      await expect(on, (await link.textContent())!).toHaveText((await part.getAttribute("data-view"))!);
      await expect(part.getByRole("heading").first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".room canvas[role=img]")).toBeInViewport({ ratio: 0.7 }); // at the end it stops above the foot
    }
    await page.evaluate(() => scrollTo(0, 0));
    await expect(on).toHaveText("Corner");
  });
}

for (const [width, height] of [[390, 844], [820, 1180], [1280, 800], [1920, 1080]]) {
  test(`on the way down each view of the Room lasts at least 250 px of scrolling at ${width} px`, async ({ page }) => {
    test.slow(); // about a thousand steps, a frame each
    await page.setViewportSize({ width, height });
    await withRoom(page);
    await page.evaluate(() => document.fonts.ready);
    const views = await page.evaluate(async () => {
      const end = document.documentElement.scrollHeight - innerHeight;
      const seen: { view: string; from: number; lasts: number }[] = [];
      for (let y = 0; y <= end; y += 5) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise(requestAnimationFrame); // the scroll event comes before it
        const view = document.querySelector(".turn [aria-pressed=true]")!.textContent!;
        if (seen.at(-1)?.view !== view) seen.push({ view, from: y, lasts: 0 });
        seen.at(-1)!.lasts = y - seen.at(-1)!.from;
      }
      return seen;
    });
    expect(views.map((v) => v.view)).toEqual(["Corner", "Model", "Corner", "Architecture", "Model", "Corner", "Screens"]);
    for (const { view, from, lasts } of views) expect(lasts, `${view} from ${from}`).toBeGreaterThanOrEqual(250);
  });
}

test("a side that somebody chose stays until they read on, and the Room says what a section is about", async ({ page }) => {
  await withRoom(page);
  const button = (name: string) => page.getByRole("group", { name: "Turn the room" }).getByRole("button", { name, exact: true });
  await button("Screens").click();
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 20);
  await page.waitForTimeout(300);
  await expect(button("Screens")).toHaveAttribute("aria-pressed", "true");
  const list = page.getByRole("navigation", { name: "On this page" });
  await list.getByRole("link", { name: "Add or hide a side" }).click();
  await expect(page.getByRole("img", { name: /The Architecture wall is blank/ })).toBeVisible();
  await list.getByRole("link", { name: "When the model changes" }).click();
  await expect(page.getByRole("img", { name: /OverdueInvoices is a table with a cache/ })).toBeVisible();
  await page.getByRole("radio", { name: "Renamed" }).check();
  await expect(page.getByRole("img", { name: /LateInvoices is a table without a cache/ })).toBeVisible();
});

test("where the Room cannot load, the three drawings stand in the text, and the text has its place", async ({ page }) => {
  await page.route(/\/room-[^/]*\.js$/, (route) => route.abort());
  await page.goto(docs);
  await expect(page.locator("html")).toHaveClass(/no-room/);
  await expect(page.locator(".three [role=img]:visible")).toHaveCount(3);
  await expect(page.locator(".picture")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the three states show one at a time, by keyboard too", async ({ page }) => {
  await page.goto(docs);
  const shown = page.locator(".state:visible");
  await expect(shown).toHaveCount(1);
  await expect(shown).toContainText("In use");
  await page.getByRole("radio", { name: "As written" }).press("ArrowRight");
  await expect(shown).toHaveCount(1);
  await expect(shown).toContainText("Kept");
  await page.getByRole("radio", { name: "Half typed" }).press("ArrowRight");
  await expect(shown).toHaveCount(1);
  await expect(shown).toContainText("says “1 to check”");
});

test("the app says “1 to check” for the renamed example, as the docs say", async ({ page }) => {
  await page.goto(docs);
  const [line, , renamed] = await page.locator(".state pre").allTextContents();
  const choice = (await page.locator(".state .choice code").first().textContent())!;
  expect(billing).toContain(line);
  await seed(page, [record("a", billing, { project: { v: 1, architecture: { on: true, rev: 1, text: `${choice}\n` } } })], "#project=a");
  const heading = part(page, "architecture").getByRole("heading");
  await expect(heading).toHaveText("Architecture");
  await modelText(page).fill(billing.replace(line, renamed));
  await expect(heading).toHaveText("Architecture1 to check");
  expect((await stored(page, "a")).project.architecture.text).toBe(`${choice}\n`); // kept
});

test("each link leads to a page or a section, and the example opens in the app", async ({ page, request }) => {
  await page.goto(docs);
  const links = await page.locator("a[href]").evaluateAll((els) => els.map((a) => a.getAttribute("href")!));
  for (const link of links.filter((l) => /^#./.test(l))) await expect(page.locator(link), link).toHaveCount(1);
  // eventline's site is built elsewhere, so this server does not have it.
  for (const link of new Set(links.map((l) => l.split("#")[0]))) if (link.startsWith("/") && !link.startsWith(pages.root)) expect((await request.get(link)).status(), link).toBe(200);
  for (const tool of ["root", "archline", "frontline"]) expect(links).toContain(`${pages[tool]}docs/`);
  await page.getByRole("link", { name: "Open the billing example" }).click();
  await expect(modelText(page)).toHaveValue(/system BillingPlatform/);
  // The page's own drawing is made with Language, and the app starts with Event Modeling, which draws more.
  await expect(box(page, "cmd:openInvoice")).toBeVisible();
  await expect(box(page, "implied:invoice-opened")).toHaveCount(0);
});

for (const mode of ["light", "dark"]) {
  test(`axe finds nothing with the Room in ${mode}, and nothing makes the page wider`, async ({ page }) => {
    await withRoom(page);
    if (mode === "dark") await page.getByRole("button", { name: "Switch to dark mode" }).click();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const state of ["As written", "Renamed"]) {
        await page.getByRole("radio", { name: state }).check();
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.flatMap((v) => v.nodes.map((n) => `${width}: ${v.id} at ${n.target.join(" ")}`))).toEqual([]);
      }
    }
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the three drawings are there and the states still change", async ({ page }) => {
    await page.goto(docs);
    await expect(page.locator(".three [role=img]:visible")).toHaveCount(3);
    await expect(page.locator(".turn")).toBeHidden();
    await page.getByRole("radio", { name: "Renamed" }).check();
    await expect(page.locator(".state:visible")).toContainText("Names nothing");
  });
});
