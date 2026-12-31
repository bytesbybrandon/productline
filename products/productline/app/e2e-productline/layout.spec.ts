import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import { addArchitecture, billing, board, box, details, hideSide, modelText, nodes, record, seed, selected, stored, undoButton, withArchitecture, pressOption, expectOption } from "./helpers";

// Spec 078 User Story 4 and FR-034: room for the text or the drawing, and the two sides.
const edge = (page: Page) => page.getByRole("separator", { name: "Width of the text" });
const side = (page: Page, name: string) => page.getByTestId("side-switch").getByRole("button", { name }).filter({ visible: true }).first();
const paneHeight = async (page: Page) => (await page.locator(".mp-drawing").boundingBox())!.height;
const scrollRoom = (page: Page) => board(page).evaluate((b) => b.scrollHeight - b.clientHeight); // the pane takes a new drawing's height a frame after it is drawn
const open = async (page: Page) => {
  await seed(page, [record("a", billing)], "#project=a");
  await expect(board(page)).toBeVisible();
};

test("the edge moves by dragging and by key, a double click resets it, and its place survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await open(page);
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "38");
  const at = (await edge(page).boundingBox())!;
  expect(at.width).toBeGreaterThanOrEqual(24);
  await page.mouse.move(at.x + 12, 300);
  await page.mouse.down();
  await page.mouse.move(550, 300, { steps: 3 });
  await page.mouse.up();
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "55");
  const moved = (await edge(page).boundingBox())!;
  expect(Math.abs(moved.x + 12 - 550)).toBeLessThan(6);
  await edge(page).press("ArrowLeft");
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "53");
  await edge(page).press("Shift+ArrowRight");
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "63");
  await edge(page).press("Home");
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "20");
  await edge(page).press("End");
  await page.reload();
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "70");
  await edge(page).dblclick();
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "38");
});

test("side by side, the page fills the window and each side scrolls on its own", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  const [text, drawing] = [(await modelText(page).boundingBox())!, (await board(page).boundingBox())!];
  expect(text.x + text.width).toBeLessThan(drawing.x);
  await modelText(page).evaluate((t) => t.scrollTo(0, 200));
  expect(await board(page).evaluate((el) => el.scrollTop)).toBe(0);
});

test("on a phone the drawing is above the text and stays while the text scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await open(page);
  await expect(edge(page)).toBeHidden();
  const pane = page.locator(".mp-drawing");
  await expect.poll(async () => Math.abs((await paneHeight(page)) - 760 * 0.7)).toBeLessThan(2); // the event model needs all of it (#623)
  const [drawing, text] = [(await pane.boundingBox())!, (await modelText(page).boundingBox())!];
  expect(text.y).toBeGreaterThanOrEqual(drawing.y + drawing.height);
  expect(text.y).toBeLessThan(760 - 100); // in view without scrolling
  await page.evaluate(() => scrollTo(0, 1e6));
  await expect(board(page)).toBeInViewport();
  expect((await pane.boundingBox())!.y).toBeLessThanOrEqual(56);
});

test("on a phone the drawing is as high as its diagram, up to 70% of the window (#623)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const heights = [];
  for (const name of ["Event model", "Timeline", "Context", "Context map"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    await expect(board(page)).toBeVisible();
    await expect.poll(() => scrollRoom(page), name).toBe(0);
    heights.push(await paneHeight(page));
  }
  expect(heights[1]).toBeLessThan(heights[0] - 50); // the timeline is lower
  expect(Math.max(...heights)).toBeLessThanOrEqual(844 * 0.7 + 1);
  // A choice to draw it larger scrolls in the same room.
  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  await expect.poll(() => paneHeight(page)).toBe(heights[1]);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => scrollRoom(page)).toBeGreaterThan(0);
  expect(await paneHeight(page)).toBe(heights[1]);
});

test("on a phone a press right after typing reaches its button, although the drawing grows (#623)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, [record("a", "")], "#project=a");
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "empty");
  const before = await paneHeight(page);
  await addArchitecture(page).hover();
  await modelText(page).fill(billing);
  await page.mouse.down();
  await expect(board(page)).toBeVisible();
  expect(await paneHeight(page)).toBe(before);
  await page.mouse.up();
  await expect(nodes(page).first()).toBeInViewport();
  await hideSide(page, "Architecture");
  await expect.poll(() => paneHeight(page)).toBeGreaterThan(before + 100);
});

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test("a swipe on the drawing scrolls it to its end, and then the page (#623)", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium's protocol sends a real swipe");
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const swipeUp = async () => {
      const b = (await board(page).boundingBox())!;
      const [x, y] = [250, Math.round(b.y + b.height - 14)];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 11 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const drawn = () => board(page).evaluate((b) => b.scrollTop);
    const scrolled = () => page.evaluate(() => scrollY);
    await swipeUp();
    await expect.poll(drawn).toBeGreaterThan(50);
    expect(await scrolled()).toBe(0);
    await expect.poll(async () => { await swipeUp(); return scrolled(); }).toBeGreaterThan(50);
    expect(await board(page).evaluate((b) => b.scrollHeight - b.clientHeight - b.scrollTop)).toBeLessThan(2);
  });
});

test("on a phone a long parse error scrolls, by keyboard too, and leaves the drawing its room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await modelText(page).fill(`${billing}${"nonsense ".repeat(120)}\n`);
  const error = page.getByTestId("board-status").locator("p").first();
  await expect(error).toContainText("Behind");
  expect((await board(page).boundingBox())!.height).toBeGreaterThan(80);
  expect(await error.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  await error.focus();
  await page.keyboard.press("End");
  await expect.poll(() => error.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
});

test("the text can be hidden and shown, keeps its width and caret, and a reload keeps the choice", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 500 });
  await seed(page, [record("a", `${"// a note\n".repeat(80)}${billing}`)], "#project=a");
  await edge(page).press("ArrowRight");
  await modelText(page).evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(7, 7));
  const narrow = (await board(page).boundingBox())!.width;
  await page.getByRole("button", { name: "Hide text" }).click();
  await expect(modelText(page)).toBeHidden();
  await expect(edge(page)).toHaveCount(0);
  expect((await board(page).boundingBox())!.width).toBeGreaterThan(narrow + 300);
  await box(page, "cmd:refundInvoice").click();
  await page.getByRole("button", { name: "Show text" }).click();
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByTestId("lit-line").first()).toBeInViewport();
  expect(await modelText(page).evaluate((t: HTMLTextAreaElement) => t.selectionStart)).toBe(7);
  await page.getByRole("button", { name: "Hide text" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Show text" })).toBeVisible();
  await expect(modelText(page)).toBeHidden();
});

for (const width of [1280, 390]) {
  test(`at ${width} px "Hide text" is first in the header and stays there when pressed`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await threeSides(page);
    for (const name of ["Model", "Screens"]) {
      await side(page, name).click();
      const toggle = (now: string) => page.getByRole("banner").getByRole("button").first().and(page.getByRole("button", { name: now, exact: true }));
      const place = await toggle("Hide text").boundingBox();
      await toggle("Hide text").press("Enter");
      await expect(toggle("Show text")).toBeFocused();
      await expect(modelText(page)).toBeHidden();
      expect(await toggle("Show text").boundingBox()).toEqual(place);
      await toggle("Show text").press("Enter");
      await expect(modelText(page)).toBeVisible();
    }
  });
}

for (const width of [1280, 390]) test(`at ${width} px the skip link goes to the text, and shows it when it is hidden`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await open(page);
  await page.getByRole("button", { name: "Hide text" }).click();
  await page.reload();
  await expect(board(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the model" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(modelText(page)).toBeVisible();
  await expect(page.locator("#model")).toBeFocused();
  await expect(page).toHaveURL(/#project=a/);
  await page.keyboard.press("Tab");
  await expect(page.locator("#model :focus")).toHaveCount(1);
});

for (const [name, first] of [["Model", ".mp-drawing"], ["Screens", "#stage"]] as const) {
  test(`on a phone Tab goes through the ${name} side's own part before the text that stands below it (#607)`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium has reading-flow; the others keep the order of the page");
    await page.setViewportSize({ width: 390, height: 844 });
    await threeSides(page);
    await side(page, name).click();
    await expect(page.locator(first)).toBeVisible();
    expect((await page.locator(first).boundingBox())!.y).toBeLessThan((await page.locator("#model").boundingBox())!.y);
    const start = page.getByRole("banner").getByRole("button").first();
    await start.focus();
    await expect(start).toBeFocused();
    const inPart = () => page.evaluate((first) => ["#model", first].find((part) => document.activeElement!.closest(part)), first);
    for (let i = 0; i < 20 && !(await inPart()); i++) await page.keyboard.press("Tab");
    expect(await inPart()).toBe(first);
    for (let i = 0; i < 90 && (await inPart()) !== "#model"; i++) await page.keyboard.press("Tab");
    expect(await inPart()).toBe("#model");
  });
}

test("the text keeps the focus of the skip link while the person is in another window (#607)", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "Skip to the model" }).press("Enter");
  const text = page.locator("#model");
  // What the browser sends to the part when the window loses the focus: the part stays the page's active element.
  await text.dispatchEvent("blur");
  await expect(text).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(text.locator(":focus")).toHaveCount(1);
  await expect(text).not.toHaveAttribute("tabindex");
});

test("the switch shows the Model or archline's workspace, with the same text and choices", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("side-switch")).toHaveCount(0);
  await pressOption(page, "Light drawing");
  await box(page, "cmd:refundInvoice").click();
  await addArchitecture(page).click();
  await expect(nodes(page).first()).toBeVisible();
  await expect(side(page, "Architecture")).toHaveAttribute("aria-pressed", "true");
  await expect(board(page)).toHaveCount(0);
  await expect(modelText(page)).toHaveValue(billing);
  await side(page, "Model").click();
  await expect(side(page, "Model")).toBeFocused();
  await expect(board(page)).toBeVisible();
  await expect(nodes(page)).toHaveCount(0);
  await expectOption(page, "Light drawing", false);
  expect(await selected(page)).toEqual(["cmd:refundInvoice"]);
  await expect(page.getByTestId("saved-state")).toHaveAttribute("data-state", "Saved");
});

// A project with all three sides: what each shows once it is there.
const threeSides = async (page: Page) => {
  await seed(page, [record("a", billing, { project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH }, screens: { on: true } } })], "#project=a");
  await expect(board(page)).toBeVisible();
};
const SIDES = [
  ["Architecture", (page: Page) => nodes(page).first()],
  ["Screens", (page: Page) => page.locator("#stage")],
  ["Model", board],
] as const;

for (const width of [1280, 1920]) {
  test(`at ${width} px the switch has one place on the three sides, and keeps the focus`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await threeSides(page);
    const place = () => page.getByTestId("side-switch").boundingBox();
    const first = (await place())!;
    expect(first.x + first.width).toBeGreaterThan(width - 40);
    for (const [name, shown] of SIDES) {
      await side(page, name).press("Enter");
      await expect(shown(page)).toBeVisible();
      await expect(page.getByTestId("side-switch")).toHaveCount(1);
      await expect(side(page, name)).toBeFocused();
      expect(await place(), name).toEqual(first);
    }
  });
}

for (const width of [390, 320]) {
  test(`at ${width} px no side is wider than the page, and the switch is in view on each`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await threeSides(page);
    for (const [name, shown] of SIDES) {
      await side(page, name).click();
      await expect(shown(page)).toBeVisible();
      await expect(page.getByTestId("side-switch")).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    }
  });
}

test("hiding Architecture shows the Model, without a switch", async ({ page }) => {
  await withArchitecture(page);
  await hideSide(page, "Architecture");
  await expect(board(page)).toBeVisible();
  await expect(page.getByTestId("side-switch")).toHaveCount(0);
});

test("a reload and Back return to the side, and an address without one, or with an unknown one, shows the Model", async ({ page }) => {
  const id = await withArchitecture(page);
  await expect(page).toHaveURL(/&side=architecture$/);
  await page.reload();
  await expect(nodes(page).first()).toBeVisible();
  await side(page, "Model").click();
  await expect(page).toHaveURL(/&side=model$/);
  await page.goBack();
  await expect(nodes(page).first()).toBeVisible();
  await page.goForward();
  await expect(board(page)).toBeVisible();
  for (const hash of [`#project=${id}`, `#project=${id}&side=screens`]) {
    await page.goto("about:blank");
    await page.goto(`./${hash}`);
    await expect(board(page)).toBeVisible();
    await expect(side(page, "Model")).toHaveAttribute("aria-pressed", "true");
  }
});

test("a side the project does not have shows the Model", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a&side=architecture");
  await expect(board(page)).toBeVisible();
});

test("a switch ends the typing, saves it, and the header's Undo takes it back on the other side", async ({ page }) => {
  const id = await withArchitecture(page);
  await modelText(page).fill(`${billing}\n// typed here\n`);
  await side(page, "Model").click();
  expect((await stored(page, id)).text).toBe(`${billing}\n// typed here\n`);
  await expect(modelText(page)).toHaveValue(`${billing}\n// typed here\n`);
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(billing);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`every control fits a ${width} px screen, on both sides`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, [record("a", billing, { name: "A rather long project name for a phone" })], "#project=a");
    await addArchitecture(page).click();
    await expect(nodes(page).first()).toBeVisible();
    const fits = async (controls: ReturnType<Page["locator"]>) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const c of await controls.all()) {
        await c.scrollIntoViewIfNeeded();
        const b = (await c.boundingBox())!;
        const name = (await c.getAttribute("aria-label")) ?? (await c.textContent()) ?? "";
        // Rounded, because Firefox reports 23.99999 for a control of exactly 24 px.
        expect(Math.round(Math.min(b.width, b.height) * 100) / 100, name).toBeGreaterThanOrEqual(24);
        expect(b.x, name).toBeGreaterThanOrEqual(-1);
        expect(b.x + b.width, name).toBeLessThanOrEqual(width + 1);
      }
    };
    await fits(page.locator("[data-testid=side-switch] button:visible"));
    await side(page, "Model").click();
    await expect(board(page)).toBeVisible();
    await fits(page.locator("main button:visible, main [role=separator]:visible"));
    await page.getByRole("button", { name: "Hide text" }).click();
    await fits(page.locator("main button:visible"));
    // The findings, open (User Story 7).
    await page.getByRole("button", { name: "Show text" }).click();
    await page.getByTestId("findings").locator("summary").click();
    await fits(page.locator("[data-testid=findings] :is(button, a):visible"));
    await page.getByTestId("findings").locator("summary").click();
    // The Context list, the contexts beside one, and the open panel (spec 078 User Story 5).
    await fits(page.locator("main select:visible, main input:visible"));
    await page.getByTestId("context").selectOption("Overview");
    await fits(page.locator("main button:visible"));
    await page.getByTestId("context").selectOption("Notifications");
    await details(page).click();
    await expect(board(page)).toBeVisible();
    await fits(page.locator("main button:visible"));
    expect((await board(page).boundingBox())!.height).toBeGreaterThan(100);
  });
}

test.describe("on a phone with its keyboard open", () => {
  // A 390 by 844 phone less the browser's bars. The keyboard covers the page without resizing it, so its height is taken off here.
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
  const keyboard = 336;

  test("at least four lines of text stay in view while typing, and the drawing is pinned again after", async ({ page }) => {
    await open(page);
    const lines = async () => {
      const drawing = (await page.locator(".mp-drawing").boundingBox())!;
      const text = (await modelText(page).boundingBox())!;
      const from = Math.max(0, text.y + 12, drawing.y + drawing.height);
      return Math.floor((Math.min(664 - keyboard, text.y + text.height) - from) / 20);
    };
    const end = () => page.evaluate(() => scrollTo(0, 1e6));
    await modelText(page).tap();
    await end();
    expect(await lines()).toBeGreaterThanOrEqual(4);
    await modelText(page).blur();
    await end();
    await expect(board(page)).toBeInViewport();
    console.log(`lines above the keyboard with the drawing pinned: ${await lines()}`);
  });
});

for (const [width, height] of [[390, 664], [320, 640]]) {
  test.describe(`${width} by ${height} px by touch`, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
    test("a button of the drawing can be tapped right after typing, with the page scrolled", async ({ page }) => {
      await open(page);
      await modelText(page).focus();
      await page.evaluate(() => scrollTo(0, 120));
      const b = (await addArchitecture(page).boundingBox())!;
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await expect(nodes(page).first()).toBeVisible();
    });
  });
}

test("both sides' headers draw productline's mark, never archline's", async ({ page }) => {
  await withArchitecture(page);
  for (const name of ["Architecture", "Model"]) {
    await side(page, name).click();
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const home = page.getByRole("link", { name: "productline home" });
      const mark = (await home.getByTestId("productline-mark").boundingBox())!;
      expect(mark.width).toBeGreaterThanOrEqual(28);
      expect(mark.x + mark.width).toBeLessThanOrEqual(width);
      await expect(home.locator("svg")).toHaveCount(1);
      await expect(home.locator("svg rect")).toHaveCount(0); // archline's mark is made of boxes
    }
    await page.setViewportSize({ width: 1280, height: 844 });
  }
});

test("with Architecture on, the text fills the panel and grows with the window", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withArchitecture(page);
  const height = () => modelText(page).evaluate((e) => (e as HTMLElement).offsetHeight);
  const room = async () => {
    // The last thing in the panel: the status line's row, with Format.
    const last = (await page.getByTestId("model-status").locator("..").boundingBox())!;
    return Math.round(page.viewportSize()!.height - last.y - last.height);
  };
  const before = await height();
  const under = await room();
  expect(before).toBeGreaterThan(500);
  expect(under).toBeLessThan(24);
  await page.setViewportSize({ width: 1280, height: 1100 });
  await expect.poll(height).toBe(before + 200);
  expect(await room()).toBe(under);
});

for (const name of ["Shop", "BillingPlatform", "A rather long project name for any bar"]) {
  test(`Architecture's bar leaves room for ${name}, from 320 to 1440 px`, async ({ page }) => {
    await seed(page, [record("a", billing, { name })], "#project=a");
    await addArchitecture(page).click();
    await expect(nodes(page).first()).toBeVisible();
    const shown = page.getByRole("banner").getByTestId("project-name");
    await expect(page.getByTestId("projects-menu")).toHaveAttribute("title", name);
    for (const width of [320, 390, 640, 768, 1024, 1100, 1200, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const over = await page.evaluate(() => [document.querySelector("header")!, document.documentElement].map((e) => e.scrollWidth - e.clientWidth));
      expect(over, `sideways at ${width} px`).toEqual([0, 0]);
      // In fractions of a pixel: clientWidth rounds away the thirtieth that already cuts a name.
      const [has, needs] = await shown.evaluate((e) => {
        const text = document.createRange();
        text.selectNodeContents(e);
        return [e, text].map((x) => x.getBoundingClientRect().width);
      });
      // From 1100 px a name of 15 letters is whole, and a longer one keeps that much of itself.
      if (width >= 1100) expect(has, `the name at ${width} px`).toBeGreaterThanOrEqual(Math.min(needs, 120));
    }
  });
}

// productline draws its own line under every tab; in the design panel's bar it is at the left of the open one instead.
test("the design panel's open tab has its line at the side, or below on a phone, and typed text stays between the two", async ({ page }) => {
  // Where the panel is open at first.
  await page.setViewportSize({ width: 1280, height: 844 });
  await seed(page, [record("a", billing, { project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH } } })], "#project=a&side=architecture");
  const tab = page.getByRole("tab", { name: "Model", exact: true });
  const line = () => tab.evaluate((e) => {
    const { borderLeftWidth, borderBottomWidth, borderLeftColor, borderBottomColor, color } = getComputedStyle(e);
    return { left: borderLeftWidth !== "0px" && borderLeftColor === color, below: borderBottomWidth !== "0px" && borderBottomColor === color };
  });
  await modelText(page).fill(`${billing}\n// kept`);
  for (const mode of ["light", "dark"]) {
    await page.evaluate((m) => (document.documentElement.dataset.mode = m), mode);
    for (const [width, at] of [[800, { left: true, below: false }], [700, { left: false, below: true }], [800, { left: true, below: false }]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(line).toEqual(at);
      await expect(modelText(page)).toHaveValue(`${billing}\n// kept`);
      await expect(modelText(page)).toBeFocused();
    }
  }
});

// Above the text the drawing has at least 160 px. It is pinned there while that leaves enough of the text in view, from 640 px of height.
for (const [width, height, pinned] of [[320, 568, false], [390, 639, false], [390, 640, true], [390, 664, true], [320, 640, true], [374, 844, true], [375, 844, true], [899, 700, true]] as const) {
  test(`at ${width} by ${height} px the drawing has room, and ${pinned ? "stays" : "goes"} while the text scrolls`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const pane = page.locator(".mp-drawing");
    const room = async () => (await board(page).boundingBox())!.height;
    const before = await room();
    expect(before).toBeGreaterThanOrEqual(160);
    await box(page, "cmd:openInvoice").click();
    expect(await room()).toBe(before);
    await page.evaluate(() => scrollTo(0, 1e6));
    const { y, height: high } = (await pane.boundingBox())!;
    if (pinned) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(height - y - high).toBeGreaterThan(200); // ten lines of the text
    } else expect(y).toBeLessThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
}

// Beside the text, on a large phone held sideways too: the line under the drawing gives way, and what has no room scrolls with the drawing.
for (const [width, height] of [[932, 430], [915, 412], [1280, 400], [900, 360], [932, 479]] as const) {
  test(`at ${width} by ${height} px the drawing beside the text has room, and nothing lies over it`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const pane = page.locator(".mp-drawing");
    const inOrder = async () => {
      const parts = [board(page), page.getByTestId("trace"), details(page)];
      const [drawing, line, below] = await Promise.all(parts.map(async (part) => (await part.boundingBox())!));
      expect(drawing.height).toBeGreaterThanOrEqual(160);
      expect(line.y).toBeGreaterThanOrEqual(drawing.y + drawing.height);
      expect(below.y).toBeGreaterThanOrEqual(line.y + line.height);
      return drawing;
    };
    const before = await inOrder();
    const text = (await modelText(page).boundingBox())!;
    expect(text.x + text.width).toBeLessThan(before.x);
    await expect(page.getByRole("group", { name: "Zoom" })).toBeHidden();
    await box(page, "cmd:openInvoice").click();
    expect(await inOrder()).toEqual(before);
    await details(page).click();
    await inOrder();
    await pane.evaluate((p) => p.scrollTo(0, 1e6));
    const panel = (await page.locator(".sp").boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(height);
    expect(await modelText(page).boundingBox()).toEqual(text);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
  });
}

test("from 480 px of height the zoom bar is over the drawing beside the text", async ({ page }) => {
  await page.setViewportSize({ width: 932, height: 480 });
  await open(page);
  await expect(page.getByRole("group", { name: "Zoom" })).toBeVisible();
  expect((await board(page).boundingBox())!.height).toBeGreaterThanOrEqual(160);
});
