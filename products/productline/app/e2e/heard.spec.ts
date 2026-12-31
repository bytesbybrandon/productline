import { test, expect, type Page } from "@playwright/test";
import { listen } from "./said";

// #496: what archline's app shows beside a press is also said, once; what is wrong in a text is said once nobody types; and what
// goes away with the focus gives it back.
const node = (page: Page, name: string) => page.getByTestId("diagram").getByRole("button", { name });
const announcer = (page: Page) => page.getByTestId("announcer");
const REST = 2600; // longer than a text takes to rest

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
}

test("a pressed box says what the Trace panel shows of it, a name how many boxes stand for it, and moving to a box says nothing", async ({ page }) => {
  await open(page);
  const said = await listen(page);
  const box = node(page, "notification-worker");
  await box.focus();
  await page.waitForTimeout(300);
  expect(await said()).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(announcer(page)).toHaveText(/^notification-worker, .+\. Stands for notification-worker/);
  expect(await said()).toHaveLength(1);
  const kind = await page.getByTestId("node-details").locator("p").nth(1).innerText();
  await expect(announcer(page)).toContainText(`notification-worker, ${kind}.`);

  await page.getByTestId("node-details").getByRole("button", { name: "notification-worker", exact: true }).press("Enter");
  const shown = await page.getByTestId("ref-status").innerText();
  await expect(announcer(page)).toContainText(shown);
  expect(await said()).toHaveLength(1);
});

test("a box that is moved says so once, when it is let go", async ({ page }) => {
  await open(page);
  const said = await listen(page);
  const box = node(page, "notification-worker");
  await box.focus();
  const at = (await box.boundingBox())!;
  await page.mouse.move(at.x + 40, at.y + 30);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 90, { steps: 8 });
  await page.waitForTimeout(600);
  expect(await said()).toEqual([]);
  await page.mouse.up();
  await expect(announcer(page)).toHaveText("Moved notification-worker.");
  expect(await said()).toHaveLength(1);

  await box.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.down("ArrowDown");
  await page.waitForTimeout(600);
  expect(await said()).toEqual([]);
  await page.keyboard.up("ArrowDown");
  await expect(announcer(page)).toHaveText("Moved notification-worker.");
  expect(await said()).toHaveLength(1);
});

for (const [tab, field, line, words] of [
  ["Model", "eventline-text", "actor", "Behind the model text"],
  ["Arch", "arch-text", "zon", "Behind the architecture text"],
] as const)
  test(`an error in the ${tab} tab is said once, when nobody types any more, and so is its end`, async ({ page }) => {
    await open(page);
    await page.getByRole("tab", { name: tab, exact: true }).click();
    const text = page.getByTestId(field);
    await text.press("Control+End");
    await text.press("Enter");
    await page.waitForTimeout(REST);
    const said = await listen(page);
    await text.pressSequentially(line, { delay: 300 }); // each key stands longer than the drawing waits for
    await expect(page.getByTestId("unsaved-text")).toBeVisible();
    expect(await said()).toEqual([]);
    await expect(announcer(page)).toContainText(words);
    await page.waitForTimeout(REST);
    const [once, ...more] = await said();
    expect(more).toEqual([]);
    expect(once).toContain("This text is not saved while it has an error.");
    expect(once).toMatch(/line \d+/i);

    for (let i = 0; i < line.length; i++) await text.press("Backspace");
    await expect(page.getByTestId("unsaved-text")).toHaveCount(0);
    await expect(announcer(page)).toHaveText("No problems found.");
    expect(await said()).toHaveLength(1);
  });

test("what a message says is not said a second time", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} } }); });
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  const said = await listen(page);
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]")).toContainText("Loaded twitter-pure");
  await page.waitForTimeout(300);
  expect((await said()).filter((s) => /Loaded/.test(s))).toHaveLength(1);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("Share link copied");
  await page.waitForTimeout(300);
  expect((await said()).filter((s) => /Share link copied/.test(s))).toHaveLength(1);
});

test("a dialog from the Document menu gives the focus back to that menu", async ({ page }) => {
  await open(page);
  const menu = page.getByRole("button", { name: "Document menu" });
  for (const answer of ["Escape", "Cancel", "Reset"]) {
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: /Reset to baseline/ }).press("Enter");
    const question = page.getByRole("alertdialog");
    await expect(question).toBeVisible();
    if (answer === "Escape") await page.keyboard.press("Escape");
    else await question.getByRole("button", { name: answer }).press("Enter");
    await expect(question).toHaveCount(0);
    await expect(menu).toBeFocused();
  }
});

test("the selection, the minimap, the panels and focus mode leave the focus where it can go on", async ({ page }) => {
  await open(page);
  const listed = page.getByTestId("node-list").getByRole("button", { name: /^notification-worker/ });
  await listed.press("Enter");
  await page.getByTestId("clear-selection").press("Enter");
  await expect(page.getByTestId("node-details")).toHaveCount(0);
  await expect(listed).toBeFocused();

  await listed.press("Enter");
  const name = page.getByTestId("node-details").getByRole("button", { name: "notification-worker", exact: true });
  await name.focus();
  await page.keyboard.press("Escape");
  await expect(listed).toBeFocused();

  await listed.press("Enter");
  await name.press("Enter");
  await page.getByRole("button", { name: "Clear highlight" }).press("Enter");
  await expect(listed).toBeFocused();

  await page.getByRole("button", { name: "Focus mode (presentation)" }).press("Enter");
  await expect(page.getByRole("button", { name: /^Exit focus/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Focus mode (presentation)" })).toBeFocused();

  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Hide minimap" }).press("Enter");
  await expect(page.getByRole("button", { name: "Show minimap" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Hide minimap" })).toBeFocused();

  await page.setViewportSize({ width: 900, height: 900 });
  await page.getByRole("button", { name: "Close Model and design" }).press("Enter");
  await expect(page.getByRole("button", { name: "Show design panel" })).toBeFocused();
});

test("the page has one main heading, its connections read as words, and the edge of a panel gives its width with a unit", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Architecture");
  const edge = page.getByTestId("left-drawer-resize");
  await expect(edge).toHaveAttribute("aria-valuetext", "360 pixels wide");
  await edge.press("ArrowRight");
  await expect(edge).toHaveAttribute("aria-valuetext", "392 pixels wide");
  await page.getByTestId("node-list").getByRole("button", { name: /^notification-worker/ }).press("Enter");
  const connections = await page.getByTestId("node-details").locator("li").filter({ hasText: /^(pushes to|pushed by|pulls from|pulled by) / }).allTextContents();
  expect(connections.length).toBeGreaterThan(0);
  for (const words of connections) expect(words).toMatch(/^(pushes to|pushed by|pulls from|pulled by) .+: \S/);
});
