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

test("Escape or a press right after a move has the last word", async ({ page }) => {
  await open(page);
  const box = node(page, "notification-worker");
  await box.press("Enter");
  await expect(announcer(page)).toContainText("notification-worker, ");
  const said = await listen(page);
  await box.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("node-details")).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await said()).toEqual([]);

  await box.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1000);
  expect(await said()).toEqual([expect.stringMatching(/^notification-worker, /)]);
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

// A region that comes to the page together with its words is not heard, so the messages' region must be there first.
for (const [why, hash, words] of [
  ["the browser's storage is blocked", "", "Browser storage is unavailable"],
  ["a share link cannot be read", "#m=xxxx", "The share link couldn't be opened"],
]) {
  test(`a message raised while the page loads, because ${why}, comes to a region that is already there, and is said once`, async ({ page }) => {
    await page.addInitScript((blocked) => {
      if (blocked) Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
      const w = window as unknown as { empty?: boolean };
      new MutationObserver((_, o) => {
        const region = document.querySelector("section[aria-live=polite]");
        if (!region) return;
        w.empty = !region.textContent;
        o.disconnect();
      }).observe(document, { subtree: true, childList: true });
    }, !hash);
    await page.goto(`./app${hash}`);
    await expect(page.locator("section[aria-live=polite] [data-sonner-toast]")).toContainText(words);
    expect(await page.evaluate(() => (window as unknown as { empty?: boolean }).empty)).toBe(true);
    await expect(announcer(page)).toHaveText("");
  });
}

test("a dialog from the Document menu gives the focus back to that menu", async ({ page }) => {
  await open(page);
  const menu = page.getByRole("button", { name: "Document menu" });
  for (const answer of ["Escape", "Cancel", "Reset"]) {
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: /Reset to baseline/ }).press("Enter");
    const question = page.getByRole("alertdialog");
    await expect(question).toBeVisible();
    await expect(page.locator("[role=menu]")).toHaveCount(0); // on its way out it still takes the focus
    if (answer === "Escape") await page.keyboard.press("Escape");
    else await question.getByRole("button", { name: answer }).press("Enter");
    await expect(question).toHaveCount(0);
    await expect(menu).toBeFocused();
  }
});

const listed = (page: Page) => page.getByTestId("node-list").getByRole("button", { name: /^notification-worker/ });
const detail = (page: Page) => page.getByTestId("node-details").getByRole("button", { name: "notification-worker", exact: true });

test("Clear selection gives the focus to the box in the list", async ({ page }) => {
  await open(page);
  await listed(page).press("Enter");
  await page.getByTestId("clear-selection").press("Enter");
  await expect(page.getByTestId("node-details")).toHaveCount(0);
  await expect(listed(page)).toBeFocused();
});

test("Escape in the details of a box gives the focus to the box in the list", async ({ page }) => {
  await open(page);
  await listed(page).press("Enter");
  await detail(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("node-details")).toHaveCount(0);
  await expect(listed(page)).toBeFocused();
});

test("Clear highlight gives the focus to the box in the list, or to the drawing when the list is not shown", async ({ page }) => {
  await open(page);
  await listed(page).press("Enter");
  await detail(page).press("Enter");
  await page.getByRole("button", { name: "Clear highlight" }).press("Enter");
  await expect(listed(page)).toBeFocused();

  await listed(page).press("Enter");
  await detail(page).press("Enter");
  await page.getByRole("button", { name: "Hide trace panel" }).click();
  await page.getByRole("button", { name: "Clear highlight" }).press("Enter");
  await expect(page.locator("#diagram-region")).toBeFocused();
});

test("focus mode gives the focus back to its button, by button and by key", async ({ page }) => {
  await open(page);
  for (const key of ["Enter", "Escape"]) {
    await page.getByRole("button", { name: "Focus mode (presentation)" }).press("Enter");
    await expect(page.getByRole("button", { name: /^Exit focus/ })).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.getByRole("button", { name: "Focus mode (presentation)" })).toBeFocused();
  }
});

test("the minimap's button keeps the focus, whichever of the two it is", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Hide minimap" }).press("Enter");
  await expect(page.getByRole("button", { name: "Show minimap" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Hide minimap" })).toBeFocused();
});

for (const [close, show] of [["Close Model and design", "Show design panel"], ["Close Trace, timeline and metrics", "Show trace panel"]])
  test(`${close} on a small screen gives the focus to the button that shows it again`, async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 900, height: 900 });
    await page.getByRole("button", { name: close }).press("Enter");
    await expect(page.getByRole("button", { name: show })).toBeFocused();
  });

test("the page has one main heading", async ({ page }) => {
  await page.goto("./app");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Architecture");
});

test("the edge of a panel gives its width with a unit", async ({ page }) => {
  await open(page);
  const edge = page.getByTestId("left-drawer-resize");
  await expect(edge).toHaveAttribute("aria-valuetext", "360 pixels wide");
  await edge.press("ArrowRight");
  await expect(edge).toHaveAttribute("aria-valuetext", "392 pixels wide");
});

test("a connection reads as words, not as one", async ({ page }) => {
  await open(page);
  await listed(page).press("Enter");
  const connections = await page.getByTestId("node-details").locator("li").filter({ hasText: /^(pushes to|pushed by|pulls from|pulled by) / }).allTextContents();
  expect(connections.length).toBeGreaterThan(0);
  for (const words of connections) expect(words).toMatch(/^(pushes to|pushed by|pulls from|pulled by) .+: \S/);
});

test("a zoom of the diagram says the size once it stays, and a new size of the window says nothing (#607)", async ({ page }) => {
  await open(page);
  const size = () => page.getByRole("button", { name: /^Fit diagram to screen/ }).innerText();
  const said = await listen(page);
  await page.setViewportSize({ width: 1300, height: 800 });
  await page.waitForTimeout(700);
  expect(await said()).toEqual([]);
  for (const name of [/^Zoom in/, /^Zoom out/, /^Fit diagram to screen/]) {
    const button = page.getByRole("button", { name });
    await button.press("Enter");
    await button.press("Enter");
    await page.waitForTimeout(900);
    expect(await said()).toEqual([expect.stringContaining((await size()).trim())]);
  }
});
