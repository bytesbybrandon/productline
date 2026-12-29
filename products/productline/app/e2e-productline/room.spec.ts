import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

// The Room on the landing page (spec 094 FR-015 to FR-019).
const { site } = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const room = (page: Page) => page.locator(".room canvas");
const view = (page: Page, name: string) => page.getByRole("group", { name: "Turn the room" }).getByRole("button", { name, exact: true });
const picture = (page: Page) => room(page).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
/** The color of the canvas in one place, from 0 to 1 of its width and height. */
const color = (page: Page, x: number, y: number) =>
  room(page).evaluate((c, [x, y]) => {
    const canvas = c as HTMLCanvasElement;
    return [...canvas.getContext("2d")!.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data.slice(0, 3)];
  }, [x, y]);
const open = async (page: Page) => {
  await page.goto(site);
  await expect(room(page)).toBeVisible();
  await expect(page.locator(".three")).toBeHidden();
};

// Nothing on the page may fail unseen.
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on("pageerror", (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

for (const at of ["", "docs/"]) for (const width of [390, 768, 1280, 1920]) {
  test(`nothing moves on /${at} from the first frame at ${width} px, with the fonts and the Room late (FR-018)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => {
      const w = window as unknown as { moved: number };
      w.moved = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.moved += (e as unknown as { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
    });
    let letIn = () => {};
    const wait = new Promise<void>((done) => (letIn = done));
    await page.route(/\.woff2$/, async (route) => { await wait; await route.continue(); });
    await page.goto(site + at, { waitUntil: "commit" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(500); // the page as it is without its fonts
    expect(await page.evaluate(() => document.fonts.check("700 20px Archivo"))).toBe(false);
    letIn();
    await page.evaluate(() => document.fonts.load("700 20px Archivo"));
    await expect(room(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.02);
  });
}

for (const [width, height] of [[1280, 800], [390, 844], [768, 1024], [1920, 1080]]) {
  test(`nothing moves when the Room arrives at ${width} px (FR-018)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let letIn = () => {};
    const wait = new Promise<void>((done) => (letIn = done));
    await page.route(/\/room-[^/]*\.js$/, async (route) => { await wait; await route.continue(); });
    await page.goto(site);
    await page.evaluate(() => document.fonts.ready);
    // The picture is in view, so a move below it would count.
    await page.locator(".stage").evaluate((el) => el.scrollIntoView({ block: "end" }));
    const places = () => page.evaluate(() => ["header", ".hero", ".name", ".picture", ".side", ".foot"].map((q) => {
      const r = document.querySelector(q)!.getBoundingClientRect();
      return [q, r.top + scrollY, r.height];
    }));
    await page.evaluate(() => {
      const w = window as unknown as { moved: number };
      w.moved = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.moved += (e as unknown as { value: number }).value; }).observe({ type: "layout-shift" });
    });
    const before = await places();
    letIn();
    await expect(room(page)).toBeVisible();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await places()).toEqual(before);
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBe(0);
  });
}

test("the Room loads only when its place is about to be seen (FR-015)", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/room-/.test(r.url())) asked.push(r.url()); });
  await page.setViewportSize({ width: 390, height: 300 });
  await page.goto(site);
  // Until the page has loaded and had time to ask.
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  await page.locator(".picture").scrollIntoViewIfNeeded();
  await expect(room(page)).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("the buttons and the arrow keys turn it, and a new name is drawn in every view", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const seen = new Set([await picture(page)]);
  await view(page, "Corner").focus();
  for (const name of ["Model", "Architecture", "Screens"]) {
    await page.keyboard.press("ArrowRight");
    await expect(view(page, name)).toBeFocused();
    await expect(view(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".turn [aria-pressed=true]")).toHaveCount(1);
    seen.add(await picture(page));
  }
  expect(seen.size).toBe(4); // with reduced motion each view is there at once
  for (const name of ["Corner", "Model", "Architecture", "Screens"]) {
    await view(page, name).click();
    const was = await picture(page);
    await page.getByLabel("Rename this command").fill("sendBill");
    expect(await picture(page), name).not.toBe(was);
    await page.getByLabel("Rename this command").fill("openInvoice");
    expect(await picture(page), name).toBe(was);
  }
});

test("without reduced motion it turns for a moment and then stands still", async ({ page }) => {
  await open(page);
  const from = await picture(page);
  await view(page, "Screens").click();
  await expect.poll(() => picture(page)).not.toBe(from);
  await page.waitForTimeout(1000);
  const still = await picture(page);
  await page.waitForTimeout(300);
  expect(await picture(page)).toBe(still);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await view(page, "Corner").click();
  await view(page, "Screens").click();
  expect(await picture(page)).toBe(still); // the turn ends where the still view is
});

test("a screen reader hears what the canvas shows, with the name typed last", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("img", { name: /openInvoice records a fact on the Model wall/ })).toBeVisible();
  await page.getByLabel("Rename this command").fill("sendBill");
  await expect(page.getByRole("img", { name: /sendBill records a fact on the Model wall, is part of the API Server on the Architecture wall, and is a form on the Screens floor/ })).toBeVisible();
});

test("a long name ends in a sign on the blocks, and a screen reader hears all of it", async ({ page }) => {
  await open(page);
  const field = page.getByLabel("Rename this command");
  await field.fill("aVeryLongCommandName");
  await expect(page.getByRole("img", { name: /aVeryLongCommandName records/ })).toBeVisible();
  const long = await picture(page);
  await field.fill("aVeryLongCom"); // 12 characters are drawn whole
  expect(await picture(page)).not.toBe(long);
  await field.fill("aVeryLongCoXY"); // the same first 11 and the sign
  expect(await picture(page)).toBe(long);
});

test("a name typed while the Room loads is in it", async ({ page }) => {
  await page.route(/\/room-[^/]*\.js$/, async (route) => { await page.getByLabel("Rename this command").fill("sendBill"); await route.continue(); });
  await open(page);
  await expect(page.getByRole("img", { name: /sendBill records/ })).toBeVisible();
});

test("Architecture's wall has the app's color in both modes (FR-017)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await view(page, "Architecture").click();
  // The corner of the wall, which a grid line can cross.
  const wall = async () => Promise.all([0.985, 0.98, 0.975].map((x) => color(page, x, 0.02)));
  expect(await wall()).toContainEqual([250, 250, 247]);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect.poll(wall).toContainEqual([13, 20, 48]);
});

for (const mode of ["light", "dark"]) {
  test(`axe finds nothing with the Room in ${mode}, at both sizes`, async ({ page }) => {
    await open(page);
    if (mode === "dark") await page.getByRole("button", { name: "Switch to dark mode" }).click();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${width}: ${v.id} at ${n.target.join(" ")}`))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
}
