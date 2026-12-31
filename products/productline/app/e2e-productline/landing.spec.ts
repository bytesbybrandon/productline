import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { modelText } from "./helpers";

// The landing page at the top of the site (spec 094).
const pages = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const rename = (page: Page) => page.getByLabel("Rename this command");
const side = (page: Page, name: string) => page.locator(".face").filter({ has: page.getByRole("heading", { name, exact: true }) });
const open = (page: Page) => page.getByRole("link", { name: "Open this in the app" });
// The page as it is where the Room does not load, with its three drawings (FR-015); room.spec.ts has the Room.
const drawn = async (page: Page) => {
  await page.route(/\/room-[^/]*\.js$/, (route) => route.abort());
  await page.goto(pages.site);
  await expect(page.locator("html")).toHaveClass(/no-room/);
  await page.evaluate(() => document.fonts.ready);
};

// Nothing on the page may fail unseen.
const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on("pageerror", (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

for (const width of [1280, 390]) {
  test(`a new name shows on the three sides at ${width} px, and nothing makes the page wider`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await drawn(page);
    await rename(page).fill("send Bill!");
    await expect(rename(page)).toHaveValue("sendBill");
    await expect(side(page, "Model").locator("[data-id='cmd:openInvoice']")).toContainText("sendBill");
    await expect(side(page, "Architecture").locator(".al-edge-label").filter({ hasText: "sendBill" })).toHaveCount(1);
    await expect(side(page, "Screens").locator(".gen h3, .gen button").filter({ hasText: "Send bill" })).toHaveCount(2);
    await expect(page.locator(".three, .side").getByText("openInvoice")).toHaveCount(0);
    await rename(page).fill("aVeryLongCommandName");
    await expect(side(page, "Model").locator("[data-id='cmd:openInvoice']")).toContainText("aVeryLongCo…(");
    await expect(side(page, "Screens").locator(".gen h3, .gen button").filter({ hasText: "A very long co…" })).toHaveCount(2);
    await rename(page).fill("sendBill");
    await rename(page).fill("");
    await expect(side(page, "Model").getByText("sendBill").first()).toBeVisible(); // an empty field keeps the last name
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

// room.spec.ts has the first view with the Room.
for (const width of [1280, 390]) {
  test(`where the Room cannot load, the three drawings stand right under the headline and the field at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await drawn(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(rename(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".pause, .turn")).toHaveCount(2);
    for (const button of await page.locator(".pause, .turn").all()) await expect(button).toBeHidden();
    await expect(page.locator(".three [role=img]:visible")).toHaveCount(3);
    for (const name of ["Model", "Architecture", "Screens"]) await expect(side(page, name).locator("p code")).toBeVisible();
    const [hero, stage] = await Promise.all([".hero", ".stage"].map(async (q) => (await page.locator(q).boundingBox())!));
    expect(stage.y).toBeCloseTo(hero.y + hero.height, 0);
    expect(stage.y).toBeLessThan(800);
  });
}

test("the line crosses no label and no other box, at any width and with any name (FR-009)", async ({ page }) => {
  await drawn(page);
  for (const width of [900, 1024, 1280, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ["openInvoice", "pay", "WWWWWWWWWWWWWWWW"]) {
      await rename(page).fill(name);
      const look = () => page.evaluate(() => {
        const line = document.querySelector(".line")!;
        const from = line.getBoundingClientRect();
        const path = line.querySelectorAll("path")[1];
        const points = Array.from({ length: Math.ceil(path.getTotalLength()) }, (_, i) => path.getPointAtLength(i)).map((p) => [p.x + from.left, p.y + from.top]);
        const own = [...document.querySelectorAll(".three [data-line]")].map((el) => el.closest("g") ?? el);
        const hits: string[] = [];
        let seen = 0;
        for (const el of document.querySelectorAll(".three .f-model [data-id], .three .al-node, .three .al-edge-label, .three .f-model text")) {
          // The frame of the command's boundary holds the command itself.
          if (own.some((o) => o.contains(el) || el.contains(o)) || /^Invoice\(invoiceId\)/.test(el.textContent!.trim())) continue;
          const art = el.closest(".art")!.getBoundingClientRect();
          const box = ([...el.querySelectorAll("rect")].at(-1) ?? el).getBoundingClientRect();
          const [left, right, top, bottom] = [Math.max(box.left, art.left), Math.min(box.right, art.right), Math.max(box.top, art.top), Math.min(box.bottom, art.bottom)];
          if (right <= left || bottom <= top) continue;
          seen++;
          // Half of the line's width is 4 px.
          if (points.some(([x, y]) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) < 4)) hits.push(el.textContent!.trim().slice(0, 30));
        }
        // The line follows a drawing that a shorter name moves up (#459).
        const command = document.querySelector(".three [data-line=command]")!.getBoundingClientRect();
        const starts = Math.abs(points[0][1] - (command.top + command.bottom) / 2) < 1;
        return { hits, starts, seen: seen > 5, long: points.length > 200 };
      });
      await expect.poll(look, `${name} at ${width}`).toEqual({ hits: [], starts: true, seen: true, long: true });
    }
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator(".line")).toBeHidden(); // on a phone the drawings stand under each other (FR-008)
});

test("the sentence opens in the app as a model, and an empty blank says so", async ({ page }) => {
  await drawn(page);
  const does = page.getByLabel("What they can do");
  await does.fill("");
  await open(page).click();
  await expect(does).toBeFocused();
  await expect(does).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("status")).toHaveText("Put at least one word in this blank.");
  await page.getByLabel("Who").fill("reader");
  await does.fill("borrow a book");
  await page.getByLabel("What the record says").fill("book borrowed");
  await expect(does).toHaveAttribute("aria-invalid", "false");
  await page.keyboard.press("Enter");
  await expect(modelText(page)).toHaveValue(/Reader -> borrowBook\(bookId: id\) in Book\(bookId\)\n {2}--\[default\]--> \[book-borrowed \{ bookId \}\]/);
  expect(new URL(page.url()).pathname).toBe(pages.productline);
});

test("light and dark are the app's own choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await drawn(page);
  const paper = page.locator(".three .f-arch");
  await expect(paper).toHaveCSS("background-color", "rgb(250, 250, 247)");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(paper).toHaveCSS("background-color", "rgb(13, 20, 48)");
  await page.goto("./");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await drawn(page);
  await expect(page.getByRole("button", { name: "Switch to dark mode" })).toBeVisible();
});

test("with storage blocked the page opens light and the switch still works", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }));
  await drawn(page);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  await rename(page).fill("pay");
  await expect(side(page, "Model").locator("p code")).toHaveText("pay");
});

test("the icon is productline's own (spec 077 FR-013)", async ({ page, request }) => {
  await drawn(page);
  const icon = await request.get((await page.locator('link[rel="icon"]').getAttribute("href"))!);
  expect(await icon.text()).toBe(fs.readFileSync(new URL("../src/icons/productline.svg", import.meta.url), "utf8"));
});

test("every link inside the site leads to a page", async ({ page, request }) => {
  await drawn(page);
  const links = await page.locator("a[href]").evaluateAll((els) => [...new Set(els.map((a) => (a as HTMLAnchorElement).getAttribute("href")!.split("#")[0]))].filter((h) => h.startsWith("/")));
  // eventline's site is built elsewhere, so this server does not have it.
  for (const link of links.filter((l) => !l.startsWith(pages.root))) expect((await request.get(link)).status(), link).toBe(200);
  for (const tool of ["root", "archline", "frontline"]) for (const at of [pages[tool], `${pages[tool]}docs/`]) expect(links).toContain(at);
});

for (const mode of ["light", "dark"]) {
  test(`axe finds nothing in ${mode}, at both sizes`, async ({ page }) => {
    await drawn(page);
    if (mode === "dark") await page.getByRole("button", { name: "Switch to dark mode" }).click();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${width}: ${v.id} at ${n.target.join(" ")}`))).toEqual([]);
    }
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("everything can be read, and what needs a script is not there", async ({ page }) => {
    await page.goto(pages.site);
    await expect(page.getByRole("heading", { name: "This is a model." })).toBeVisible();
    await expect(page.locator(":is(input, button):visible:not(.gen *)")).toHaveCount(0); // .gen is the drawn screen
    await expect(page.getByText("openInvoice(invoiceId: id)")).toBeVisible();
    await expect(page.locator("main [role=img]:visible")).toHaveCount(6);
    expect(await open(page).getAttribute("href")).toMatch(/#play=[\w-]+$/);
  });
});

test("a shared link has its address, words and picture, and the sitemap lists it (FR-020)", async ({ request }) => {
  const map = await (await request.get(`${pages.site}sitemap.xml`)).text();
  for (const path of [pages.site, `${pages.site}docs/`, pages.productline]) {
    const html = await (await request.get(path)).text();
    const url = `https://bytesbybrandon.github.io${path}`;
    expect(html).toContain(`<link rel="canonical" href="${url}"`);
    expect(html).toContain(`<meta property="og:url" content="${url}"`);
    for (const name of ["og:title", "og:description", "og:image:alt"]) expect(html).toMatch(new RegExp(`<meta property="${name}" content="[^"]*productline`));
    expect(html).toContain(`<meta property="og:image" content="https://bytesbybrandon.github.io${pages.site}og.png"`);
    expect(map).toContain(`<loc>${url}</loc>`);
  }
  const png = await (await request.get(`${pages.site}og.png`)).body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
