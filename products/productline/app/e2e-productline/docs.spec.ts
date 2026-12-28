import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { addArchitecture, billing, hideArchitecture, modelText, nodeNamed, openProjects, projectId, record, seed, stored } from "./helpers";

// productline's docs, one page beside the landing page (spec 094). room.spec.ts checks that nothing on it moves while it loads.
const pages = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const docs = `${pages.site}docs/`;
const withRoom = async (page: Page) => {
  await page.goto(docs);
  await page.locator(".picture").scrollIntoViewIfNeeded();
  await expect(page.locator(".room canvas")).toBeVisible();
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
  // The panel of spec 091 brings these two. When it is there, this fails: take them out here, and they are checked like the others.
  const coming = ["Add", "Hide from project"];
  for (const name of coming) await expect(page.getByRole("button", { name, exact: true, includeHidden: true })).toHaveCount(0);
  for (const name of new Set(names.filter((n) => !n.includes("…") && n !== "Arch" && n !== "Download" && !coming.includes(n)))) {
    const words = new RegExp(`^${name}`);
    await expect(page.getByRole(name.startsWith("Add ") ? "button" : "menuitem", { name: words, includeHidden: true }).first(), name).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await addArchitecture(page).click();
  await page.getByRole("tab", { name: "Arch", exact: true }).click();
  await page.getByTestId("arch-text").fill("cache Nothing\nhalf a li"); // saved as typed, as the docs say
  await expect.poll(async () => (await stored(page, "a")).project.architecture.text).toContain("half a li");
});

test("a hidden side loses nothing and is left out of links and text files, but not of the project file", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const text = "cache OverdueInvoices redis ttl 5m\n";
  await seed(page, [record("a", billing, { name: "billing", project: { v: 1, architecture: { on: true, rev: 1, text } } })], "#project=a");
  await hideArchitecture(page).click();
  await expect.poll(async () => (await stored(page, "a")).project.architecture).toMatchObject({ on: false, text });
  const press = async (name: string) => { await openProjects(page); await page.getByRole("menuitem", { name }).click(); };
  const download = async (name: string) => { const saved = page.waitForEvent("download"); await press(name); return saved; };
  expect((await download("Download text files")).suggestedFilename()).toBe("billing.dsl"); // with an .arch beside it, it would be a zip
  expect(fs.readFileSync(await (await download("Download project file")).path(), "utf8")).toContain("cache OverdueInvoices");
  await press("Copy link");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/#(play|share)=/);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(Buffer.from(/#\w+=([\w-]+)/.exec(link)![1], "base64url").toString()).not.toContain("cache OverdueInvoices");
  await addArchitecture(page).click();
  await expect(nodeNamed(page, "Redis")).toBeVisible();
});

test("a model from frontline's app is taken over by file, as the docs say", async ({ page }) => {
  await page.goto(`${pages.frontline}app/?model=billing`);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const file = await (await saved).path();
  await page.goto("./");
  await openProjects(page);
  await expect(page.getByRole("menuitem", { name: /frontline/ })).toHaveCount(0); // else the docs should name that way
  const asked = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Open files" }).click();
  await (await asked).setFiles({ name: "from-frontline.dsl", mimeType: "text/plain", buffer: fs.readFileSync(file) });
  await expect(modelText(page)).toHaveValue(fs.readFileSync(file, "utf8"));
  await expect(page.getByTestId("project-name")).toHaveText("from-frontline");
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
  await expect(shown).toContainText("OverdueInvoices is not a read model");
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
