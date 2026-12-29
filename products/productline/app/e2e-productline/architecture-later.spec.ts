import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import { billing, board, modelText, nodes, record, seed, undoButton } from "./helpers";

// Spec 091 FR-033: archline's workspace loads after the page. Its frame is there at once, and nothing moves when it arrives.

const CODE = /ArchitectureSide.*\.js/;
const ON = { project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH }, screens: { on: true } } };
const frame = (page: Page) => page.getByTestId("architecture-frame");
const toSide = (page: Page, name: string) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name });
/** Keeps the code on its way until the returned function is called. */
async function hold(page: Page) {
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  await page.route(CODE, async (r) => { await held; await r.continue(); });
  return arrive;
}
const places = async (page: Page, width: number) =>
  Object.fromEntries(
    await Promise.all(
      Object.entries({
        logo: page.getByRole("link", { name: "productline home" }),
        project: page.locator(".project-bar"),
        undo: undoButton(page),
        ...(width >= 1024 && { text: modelText(page) }), // below that it waits behind its button
        switch: page.getByTestId("side-switch").filter({ visible: true }).first(),
        drawing: page.locator("#diagram-region"),
      }).map(async ([name, at]) => {
        const b = (await at.boundingBox())!;
        return [name, [b.x, b.y, b.width, b.height].map((n) => Math.round(n))];
      }),
    ),
  );

for (const width of [1440, 1280, 1024, 800, 390]) {
  test(`the frame is there at once and nothing in it moves when the workspace arrives, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => {
      const w = window as unknown as { shift: number };
      w.shift = 0;
      new PerformanceObserver((list) => list.getEntries().forEach((e) => { w.shift += (e as unknown as { value: number }).value; })).observe({ type: "layout-shift", buffered: true });
    });
    const arrive = await hold(page);
    await seed(page, [record("a", billing, ON)], "#project=a&side=architecture");
    await expect(frame(page)).toBeVisible();
    await expect(page.getByText("Loading the architecture.").filter({ visible: true })).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    const before = await places(page, width);
    await page.evaluate(() => { (window as unknown as { shift: number }).shift = 0; });
    arrive();
    await expect(nodes(page).first()).toBeAttached();
    await expect(frame(page)).toHaveCount(0);
    expect(await places(page, width)).toEqual(before);
    await page.waitForTimeout(500); // a late shift counts too
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.01);
  });
}

test("a failed load says so and can be tried again; typing and the focus go on when the workspace arrives", async ({ page }) => {
  await page.route(CODE, (r) => r.abort());
  await seed(page, [record("a", billing, ON)], "#project=a");
  await expect(board(page)).toBeVisible();
  await toSide(page, "Architecture").click();
  const failed = page.getByTestId("architecture-failed").filter({ visible: true });
  await expect(failed).toContainText("The architecture did not load. The text works without it.");
  await expect(toSide(page, "Architecture")).toBeFocused();
  await modelText(page).press("ControlOrMeta+End");
  await page.keyboard.type("\n// one");
  await page.unroute(CODE);
  const arrive = await hold(page);
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toHaveCount(0);
  await modelText(page).focus();
  arrive();
  await expect(nodes(page).first()).toBeAttached();
  await page.keyboard.type(" two");
  await expect(modelText(page)).toHaveValue(/\/\/ one two$/);
});

test("a message with an Undo outlives the arrival of the workspace", async ({ page }) => {
  const arrive = await hold(page);
  await seed(page, [record("a", billing, ON), record("b", billing)], "#project=a&side=architecture");
  await expect(frame(page)).toBeVisible();
  await page.getByTestId("projects-menu").click();
  await page.getByRole("menuitem", { name: "Delete b" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  const undo = page.getByText("b deleted.");
  await expect(undo).toBeVisible();
  arrive();
  await expect(nodes(page).first()).toBeAttached();
  await expect(undo).toBeVisible();
});

test("the code is fetched ahead: when the browser is idle, and when the pointer or the focus reaches the switch", async ({ page }) => {
  const asked: string[] = [];
  await seed(page, [record("a", billing, ON)], "#project=a");
  // The first page may still fetch, so it is left before the count starts.
  await page.goto("about:blank");
  page.on("request", (r) => { if (CODE.test(r.url())) asked.push(r.url()); });
  await page.goto("./#project=a");
  await expect(board(page)).toBeVisible();
  await expect.poll(() => asked.length).toBe(1);
  await toSide(page, "Architecture").click();
  await expect(frame(page)).toHaveCount(0);
  await expect(nodes(page).first()).toBeAttached();
  // Without an idle moment, the pointer or the focus asks, once.
  await page.addInitScript(() => { window.requestIdleCallback = () => 0; });
  for (const reach of ["hover", "focus"] as const) {
    asked.length = 0;
    await page.goto("about:blank");
    await page.goto("./#project=a");
    await expect(board(page)).toBeVisible();
    expect(asked).toEqual([]);
    await toSide(page, "Architecture")[reach]();
    await expect.poll(() => asked.length).toBe(1);
  }
});
