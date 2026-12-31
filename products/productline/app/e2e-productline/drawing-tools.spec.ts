import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { createRequire } from "node:module";
import { details, billing, board, box, example, modelText, record, seed, selected, storage, pressOption, expectOption, option, options } from "./helpers";

// Spec 078 User Story 3: which diagram, how large, what is drawn.
const engine = createRequire(import.meta.url)("../../node_modules/eventline-axi");
const both = billing.replace(/\}\s*$/, "}\n\nflow Refund { openInvoice, refundInvoice }\n");
const open = async (page: Page, text = both) => {
  await seed(page, [record("a", text)], "#project=a");
  await expect(board(page).locator("svg")).toBeVisible();
};
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const zoom = (page: Page) => page.getByTestId("zoom");
const size = (page: Page) => board(page).evaluate((el) => {
  const svg = el.querySelector("svg")!;
  const r = svg.getBoundingClientRect();
  return { w: r.width, h: r.height, scale: r.width / svg.viewBox.baseVal.width, pane: [el.clientWidth, el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom)] }; // less the zoom bar's room
});

test("each diagram can be chosen, and Left and Right move between them", async ({ page }) => {
  await open(page);
  for (const [name, id] of [["Timeline", "cmd:openInvoice"], ["Context", "sys"], ["Context map", "ctx:Billing"], ["Flows", "flow:Refund:1"], ["Event model", "cmd:openInvoice"]]) {
    await tab(page, name).click();
    await expect(box(page, id)).toBeAttached();
    await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
  }
  await tab(page, "Event model").press("ArrowLeft");
  await expect(tab(page, "Flows")).toBeFocused();
  await expect(box(page, "flow:Refund:1")).toBeAttached();
  await tab(page, "Flows").press("ArrowRight");
  await expect(box(page, "cmd:openInvoice")).toBeAttached();
});

test("the timeline's own code is asked for when it is first drawn, also by a link, and again after a failure", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => void (/\/timeline-(?!stub)[^/]*\.js$/.test(r.url()) && asked.push(r.url())));
  let blocked = true;
  await page.route(/\/timeline-(?!stub)[^/]*\.js(\?.*)?$/, (route) => (blocked ? route.abort() : route.continue()));
  await seed(page, [record("a", both)], "#project=a");
  await expect(box(page, "cmd:openInvoice")).toBeAttached();
  expect(asked).toEqual([]);
  await tab(page, "Timeline").click();
  await expect(page.getByRole("alert").filter({ hasText: "The timeline did not load." })).toBeVisible();
  blocked = false;
  await button(page, "Try again").click();
  await expect(box(page, "cmd:openInvoice")).toBeAttached();
  await page.goto("about:blank");
  await seed(page, [record("a", both)], "#project=a&d=timeline&n=cmd:refundInvoice");
  await expect(tab(page, "Timeline")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => selected(page)).toEqual(["cmd:refundInvoice"]);
});

test("the row of diagrams fades at an end that goes on, and nowhere when all of it fits or in forced colours", async ({ page }) => {
  const row = page.getByRole("tablist", { name: "Diagram, all derived from the model" });
  const ends = () => row.evaluate((el) => [el.hasAttribute("data-more-left"), el.hasAttribute("data-more-right"), getComputedStyle(el).maskImage !== "none"]);
  await open(page);
  expect(await ends()).toEqual([false, false, false]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(ends).toEqual([false, true, true]);
  await row.evaluate((el) => (el.scrollLeft = 20));
  await expect.poll(ends).toEqual([true, true, true]);
  await tab(page, "Flows").click();
  await expect.poll(ends).toEqual([true, false, true]);
  await page.emulateMedia({ forcedColors: "active" });
  expect(await ends()).toEqual([true, false, false]);
});

test("a diagram the model has nothing for says what to write, and leaves when its last part goes", async ({ page }) => {
  await open(page);
  await tab(page, "Flows").click();
  await modelText(page).fill("User -> open(id)\n  --[default]--> [opened { id }]\n");
  await expect(tab(page, "Event model")).toHaveAttribute("aria-selected", "true");
  await expect(box(page, "cmd:open")).toBeVisible();
  for (const [name, reason] of [["Context map", "Wrap statements in context Name { ... } to draw this"], ["Flows", "Write flow Name { first, second } to draw this"]]) {
    await expect(tab(page, name)).toBeDisabled();
    await expect(tab(page, name)).toHaveAccessibleDescription(reason);
    await expect(tab(page, name)).toHaveCSS("pointer-events", "auto"); // so the reason shows on hover
  }
});

/** A fit by its button on the zoom bar, or on a phone by its line in the menu. */
const fit = (page: Page, mode: string) => (page.viewportSize()!.width < 640 ? pressOption(page, mode) : button(page, mode).click());

// Fit height as eventline's app has it: no largest size, and never below 55%.
async function atFitHeight(page: Page) {
  if (page.viewportSize()!.width < 640) await expectOption(page, "Fit height", true);
  else await expect(button(page, "Fit height")).toHaveAttribute("aria-pressed", "true");
  const s = await size(page);
  const natural = s.h / s.scale;
  expect(Math.abs(s.scale - Math.max(0.55, (s.pane[1] - 24) / natural))).toBeLessThan(0.01);
  await expect(zoom(page)).toHaveText(`Fit height ${Math.round(s.scale * 100)}%`);
  return s;
}

for (const [width, small] of [[1280, false], [390, false], [1280, true]] as const) {
  test(`each diagram${small ? " of a small model" : ""} opens at Fit height at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, small ? "User -> open(id)\n  --[default]--> [opened { id }]\n" : both);
    for (const name of small ? ["Event model", "Timeline", "Context"] : ["Event model", "Timeline", "Context", "Context map", "Flows"]) {
      await tab(page, name).click();
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
      await atFitHeight(page);
      const at = await place(page);
      expect([at.left, at.top, at.page]).toEqual([0, 0, 0]);
    }
  });
}

test("another project, and a context, open at Fit height again after another size", async ({ page }) => {
  await seed(page, [record("a", both), record("b", billing)], "#project=a");
  await atFitHeight(page);
  await button(page, "Fit height").click();
  await expect(zoom(page)).toHaveText("100%");
  await tab(page, "Flows").click();
  await expect(zoom(page)).toHaveText("100%"); // a chosen size stays for the other diagrams
  await page.evaluate(() => (location.hash = "#project=b"));
  await expect(modelText(page)).toHaveValue(billing);
  await atFitHeight(page);
  await button(page, "Zoom in").click();
  await page.getByTestId("context").selectOption("Billing");
  await atFitHeight(page);
});

test("each control and key changes the size, and Fit height goes back to 100%", async ({ page }) => {
  await open(page);
  await button(page, "Fit height").click();
  await expect(zoom(page)).toHaveText("100%");
  await button(page, "Fit").click();
  await expect(zoom(page)).toHaveText(/^Fit \d+%$/);
  let s = await size(page);
  expect(s.w).toBeLessThanOrEqual(s.pane[0]);
  expect(s.h).toBeLessThanOrEqual(s.pane[1]);
  await expect(button(page, "Fit")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Fit").click();
  await expect(zoom(page)).toHaveText("100%");
  await button(page, "Fit width").click();
  s = await size(page);
  expect(s.scale).toBeCloseTo(0.55, 2); // as wide as the pane would be too small to read
  await button(page, "Fit height").click();
  s = await size(page);
  expect(Math.abs(s.h - (s.pane[1] - 24))).toBeLessThan(2);
  await board(page).focus();
  await page.keyboard.press("0");
  await expect(zoom(page)).toHaveText(/^Fit width/);
  await page.keyboard.press("9");
  await expect(zoom(page)).toHaveText(/^Fit height/);
  const before = (await size(page)).scale;
  await page.keyboard.press("+");
  expect((await size(page)).scale / before).toBeCloseTo(1.25, 2);
  await page.keyboard.press("-");
  expect((await size(page)).scale).toBeCloseTo(before, 2);
  for (let i = 0; i < 12; i++) await button(page, "Zoom in").click();
  await expect(zoom(page)).toHaveText("300%");
  for (let i = 0; i < 16; i++) await button(page, "Zoom out").click();
  await expect(zoom(page)).toHaveText("20%");
});

// The engine puts a command's events under each other, and commands beside each other.
const tall = `context Big {\n  User -> go(id)\n${Array.from({ length: 25 }, (_, i) => `    --[default]--> [happened${i} { id }]`).join("\n")}\n}\n`;
const wide = `context Big {\n${Array.from({ length: 25 }, (_, i) => `  User -> go${i}(id)\n    --[default]--> [went${i} { id }]`).join("\n")}\n}\n`;
const place = (page: Page) => board(page).evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop, across: el.scrollWidth > el.clientWidth + 1, down: el.scrollHeight > el.clientHeight + 1, page: document.documentElement.scrollWidth - innerWidth }));

for (const width of [1280, 390]) {
  test(`Fit width and Fit height never draw smaller than 55%, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const [name, text, least] of [["wide", wide, "Fit width"], ["tall", tall, "Fit height"]] as const) {
      await open(page, text);
      for (const mode of ["Fit width", "Fit height"]) {
        await board(page).evaluate((el) => el.scrollTo(200, 200));
        await fit(page, mode);
        const s = await size(page);
        await expect(zoom(page)).toHaveText(`${mode} ${Math.round(s.scale * 100)}%`); // the number is the drawn size
        expect(s.scale, `${name}, ${mode}`).toBeGreaterThanOrEqual(0.549);
        const at = await place(page);
        expect([at.left, at.top, at.page]).toEqual([0, 0, 0]);
        if (mode === least) {
          expect(s.scale).toBeCloseTo(0.55, 2);
          expect(mode === "Fit width" ? at.across : at.down).toBe(true);
        } else if (name === "tall") {
          if (width === 390) expect(s.scale).toBeCloseTo(0.55, 2); // too wide for a phone
          else expect(Math.abs(s.w - (s.pane[0] - 24))).toBeLessThan(2); // a tall drawing fills the width
        }
      }
      await fit(page, "Fit width");
      const from = (await size(page)).scale;
      await button(page, "Zoom out").click();
      expect((await size(page)).scale).toBeCloseTo(from / 1.25, 2); // minus still goes smaller
      await fit(page, "Fit");
      const whole = await size(page);
      expect(whole.w).toBeLessThanOrEqual(whole.pane[0]);
      expect(whole.h).toBeLessThanOrEqual(whole.pane[1]);
    }
  });
}

test("typing keeps the place in a drawing at Fit width", async ({ page }) => {
  await open(page, wide);
  await button(page, "Fit width").click();
  await board(page).evaluate((el) => el.scrollTo(300, 0));
  await modelText(page).fill(wide.replace("go3(id)", "go3(id, more)"));
  await expect(board(page)).toContainText("more");
  expect((await place(page)).left).toBe(300);
});

test("a drawing at Fit height keeps its place when its pane or its text changes its size", async ({ page }) => {
  await open(page, wide);
  await board(page).evaluate((el) => el.scrollTo(1000, 0));
  // What stands at the pane's left edge, in the drawing's own pixels.
  const edge = async () => (await place(page)).left / (await size(page)).scale;
  const [from, was] = [await edge(), (await size(page)).scale];
  await details(page).click(); // less room for the drawing
  await expect.poll(async () => (await size(page)).scale).toBeLessThan(was);
  expect(Math.abs((await edge()) - from)).toBeLessThan(3);
  await modelText(page).fill(wide.replace("[went3 { id }]", "[went3 { id }]\n    --[a]--> [more { id }]"));
  await modelText(page).blur();
  await expect(board(page)).toContainText("more");
  expect(Math.abs((await edge()) - from)).toBeLessThan(3);
});

test("the selected box is in view after Fit is pressed again", async ({ page }) => {
  await open(page);
  await button(page, "Fit").click();
  await box(page, "actor:sendInvoiceEmail").click();
  await button(page, "Fit").click();
  const [b, pane] = [(await box(page, "actor:sendInvoiceEmail").boundingBox())!, (await board(page).boundingBox())!];
  expect(b.x).toBeGreaterThanOrEqual(pane.x);
  expect(b.x + b.width).toBeLessThanOrEqual(pane.x + pane.width);
});

test("the drawing's keys do nothing while the focus is in the text", async ({ page }) => {
  await open(page);
  await modelText(page).focus();
  await page.keyboard.press("End");
  await page.keyboard.type("0");
  await expect(zoom(page)).toHaveText(/^Fit height/);
});

test("Ctrl with the wheel keeps the point under the pointer still", async ({ page }) => {
  await open(page);
  await button(page, "Fit height").click(); // to 100%
  await board(page).evaluate((el) => el.scrollTo(250, 60));
  const b = (await box(page, "evt:invoice-opened").boundingBox())!;
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await expect(zoom(page)).toHaveText("155%");
  const after = (await box(page, "evt:invoice-opened").boundingBox())!;
  expect(Math.abs(after.x + after.width / 2 - at.x)).toBeLessThan(3);
  expect(Math.abs(after.y + after.height / 2 - at.y)).toBeLessThan(3);
});

test("a small drawing is not fitted beyond 125%", async ({ page }) => {
  await open(page, "User -> open(id)\n  --[default]--> [opened { id }]\n");
  await tab(page, "Context").click();
  await button(page, "Fit").click();
  await expect(zoom(page)).toHaveText("Fit 125%");
});

test("a mouse drags the drawing, and letting go selects nothing", async ({ page }) => {
  await open(page);
  await box(page, "cmd:refundInvoice").click();
  await board(page).evaluate((el) => el.scrollTo(400, 0));
  const pane = (await board(page).boundingBox())!;
  await page.mouse.move(pane.x + 300, pane.y + 20);
  await page.mouse.down();
  await page.mouse.move(pane.x + 200, pane.y + 20, { steps: 4 });
  await page.mouse.up();
  expect(await board(page).evaluate((el) => el.scrollLeft)).toBe(500);
  expect(await selected(page)).toEqual(["cmd:refundInvoice"]);
});

test("loose ends and the light board are drawn, and kept in this browser under productline's own keys", async ({ page }) => {
  await open(page, example("twitter-pure.dsl"));
  const now = () => board(page).locator(".nd").count();
  const few = await now();
  await pressOption(page, "Show loose ends");
  await expect.poll(now).toBeGreaterThan(few);
  await expectOption(page, "Show loose ends", true);
  const paper = () => board(page).locator("svg > rect").first().getAttribute("fill");
  await expect.poll(paper).toBe("#ffffff");
  await pressOption(page, "Light drawing");
  await expect.poll(paper).toBe("#0a0e1a");
  await page.reload();
  await expect.poll(now).toBeGreaterThan(few);
  await expect.poll(paper).toBe("#0a0e1a");
  const keys = Object.keys(await storage(page));
  expect(keys).toEqual(expect.arrayContaining(["productline.v1.ui.looseEnds", "productline.v1.ui.lightBoard"]));
  expect(keys.filter((k) => /^(eventline|archline)\.(?!app\.v1\.(model\.|index))/.test(k) && !/meta/.test(k))).toEqual([]);
});

test("the choices last until the page closes when the browser stores nothing", async ({ page }) => {
  await open(page);
  await page.evaluate(() => (Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }));
  await pressOption(page, "Light drawing");
  await expectOption(page, "Light drawing", false);
});

test("Download SVG saves what the engine draws with the current choices, without selection or tracing", async ({ page }) => {
  await open(page);
  await box(page, "cmd:refundInvoice").click();
  await pressOption(page, "Light drawing");
  for (const [name, kind, file] of [["Event model", "eventmodel", "event-model.svg"], ["Timeline", "timeline", "timeline.svg"], ["Context map", "contextmap", "context-map.svg"]]) {
    await tab(page, name).click();
    const [download] = await Promise.all([page.waitForEvent("download"), pressOption(page, "Download SVG")]);
    expect(download.suggestedFilename()).toBe(file);
    expect(fs.readFileSync(await download.path(), "utf8")).toBe(engine.render(engine.parse(both), kind, "svg", "dark", { showUnused: false, profile: "eventmodeling" }));
  }
});

// The zoom bar lies over the drawing, as on Architecture.
for (const [width, height, hasTouch] of [[1280, 800, false], [768, 1024, true], [390, 844, false], [390, 844, true]] as const) {
  test.describe(`${width} px${hasTouch ? " by touch" : ""}`, () => {
    test.use({ viewport: { width, height }, hasTouch, isMobile: hasTouch });
    test("what is under the zoom bar scrolls clear of it", async ({ page }) => {
      await open(page);
      const bar = page.getByRole("group", { name: "Zoom" });
      for (let i = 0; i < 3; i++) {
        await board(page).evaluate((el) => el.scrollTo(0, 1e6));
        const [over, svg] = [(await bar.boundingBox())!, (await board(page).locator("svg").boundingBox())!];
        expect(svg.y + svg.height).toBeLessThanOrEqual(over.y);
        await button(page, "Zoom in").click();
      }
    });
  });
}

test("on a very low drawing beside the text the zoom is in the menu, which stays open for more steps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await open(page);
  await expect(page.getByRole("group", { name: "Zoom" })).toBeHidden();
  const menu = await options(page);
  await expect(menu).toContainText("55%");
  await option(menu, "Zoom in").click();
  await option(menu, "Zoom in").press("Enter");
  await expect(menu).toContainText("86%");
  await option(menu, "Zoom out").click();
  await expect(menu).toContainText("69%");
  expect((await size(page)).scale).toBeCloseTo(0.6875, 2);
  await option(menu, "Fit height").click();
  await expectOption(page, "Fit height", true);
  await pressOption(page, "Fit height"); // pressed again it goes to 100%, as on the bar
  await expect(await options(page)).toContainText("100%");
});

test("by keyboard the diagrams come first, then the menu, the drawing and the zoom bar", async ({ page }) => {
  await open(page);
  await tab(page, "Event model").focus();
  await page.keyboard.press("Tab");
  await expect(button(page, "Options of the drawing")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip the drawing" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(board(page)).toBeFocused();
  await button(page, "Zoom out").focus();
  for (const name of ["Zoom in", "Fit", "Fit width", "Fit height"]) {
    await page.keyboard.press("Tab");
    await expect(button(page, name)).toBeFocused();
  }
});

test("on a phone as low as 640 px a drawing that is behind keeps most of its room", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  const height = async () => (await board(page).boundingBox())!.height;
  const before = await height();
  await modelText(page).fill(`${both}\nUser -> \n`);
  await expect(page.getByTestId("board-status")).toContainText("Behind");
  expect(await height()).toBeGreaterThan(0.75 * before);
  await expect(await options(page)).toContainText("Zoom in"); // its buttons have no room then
});

// Issue 503: above the text nothing lies over the drawing, and nothing jumps; 900 px is the first width with the text beside it.
for (const mode of ["light", "dark"]) {
  for (const [width, hasTouch] of [[390, true], [390, false], [320, true], [320, false], [899, false]] as const) {
    test.describe(`${width} px${hasTouch ? " by touch" : ""} in ${mode}`, () => {
      test.use({ viewport: { width, height: 844 }, hasTouch, isMobile: hasTouch });
      test("the zoom buttons stand beside the line under the drawing, which keeps its size at every press", async ({ page }) => {
        test.slow();
        await page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
        await open(page, example("rate-limiter.dsl"));
        const [bar, line] = [page.getByRole("group", { name: "Zoom" }), page.getByTestId("trace")];
        const places = async () => [await board(page).boundingBox(), await bar.boundingBox()];
        const before = await places();
        const [pane, tools] = before as { x: number; y: number; width: number; height: number }[];
        await expect(line).toHaveText(hasTouch ? "Press a box to find its lines." : "Point at a box to trace its lineage. Press it to find its lines.");
        expect(tools.y).toBeGreaterThanOrEqual(pane.y + pane.height);
        expect(tools.x + tools.width).toBeCloseTo(pane.x + pane.width, 0);
        for (const name of ["Zoom out", "Zoom in"]) {
          const b = (await button(page, name).boundingBox())!;
          expect(Math.min(b.width, b.height), name).toBeGreaterThanOrEqual(hasTouch ? 44 : 32);
        }
        for (const el of await board(page).locator(".nd:not([data-of])").all()) {
          await el.evaluate((e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true })));
          await expect(line).toContainText(" is a");
          expect(await places()).toEqual(before);
          const said = (await line.boundingBox())!;
          expect(said.y).toBeGreaterThanOrEqual(pane.y + pane.height);
          expect(said.x + said.width).toBeLessThanOrEqual(tools.x);
          expect(said.height).toBeLessThanOrEqual(40);
          expect((await place(page)).page).toBe(0);
        }
        await board(page).locator(".nd").last().focus();
        for (const name of ["Zoom out", "Zoom in"]) {
          await page.keyboard.press("Tab");
          await expect(button(page, name)).toBeFocused();
        }
        const was = (await size(page)).scale;
        await page.keyboard.press("Enter");
        expect((await size(page)).scale / was).toBeCloseTo(1.25, 2);
      });
    });
  }
}

test("from 900 px the zoom bar lies over the drawing, as on Architecture", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 844 });
  await open(page);
  const [pane, bar] = [(await board(page).boundingBox())!, (await page.getByRole("group", { name: "Zoom" }).boundingBox())!];
  expect(bar.y + bar.height).toBeLessThan(pane.y + pane.height);
  expect(Math.abs(bar.x + bar.width / 2 - pane.x - pane.width / 2)).toBeLessThan(1);
});

for (const [width, height] of [[844, 390], [667, 375]] as const) {
  test.describe(`${width} by ${height} px, a phone held sideways`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("the drawing has room, and nothing under it overlaps, also while it is behind the text", async ({ page }) => {
      await open(page);
      const [bar, line, below] = [page.getByRole("group", { name: "Zoom" }), page.getByTestId("trace"), details(page)];
      /** The drawing's height; what stands under it, from top to bottom, starts where the one above it ends. */
      const room = async () => {
        const pane = (await board(page).boundingBox())!;
        const next = (await below.boundingBox())!;
        for (const part of [line, bar]) {
          if (!(await part.isVisible())) continue;
          const b = (await part.boundingBox())!;
          expect(b.y).toBeGreaterThanOrEqual(pane.y + pane.height);
          expect(b.y + b.height).toBeLessThanOrEqual(next.y);
        }
        expect(next.y).toBeGreaterThanOrEqual(pane.y + pane.height);
        expect((await modelText(page).boundingBox())!.y).toBeGreaterThanOrEqual(next.y + next.height);
        expect((await place(page)).page).toBe(0);
        return pane.height;
      };
      const before = await room();
      expect(before).toBeGreaterThanOrEqual(160);
      await expect(bar).toBeVisible();
      await box(page, "cmd:openInvoice").tap();
      await expect(line).toContainText("openInvoice");
      expect(await room()).toBe(before);
      await modelText(page).fill(`${both}\nUser -> \n`);
      await expect(page.getByTestId("board-status")).toContainText("Behind");
      expect(await room()).toBe(before);
    });
  });
}
