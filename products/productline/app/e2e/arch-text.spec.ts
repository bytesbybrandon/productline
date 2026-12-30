import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { keyToDrawing } from "./key-to-drawing";

test("the architecture text and the style toggles edit each other", async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  await expect(text).toHaveValue(/style eda event-sourced monolith/);

  // A header toggle rewrites the style line.
  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(text).toHaveValue(/style eda event-sourced microservices/);

  // The toggles follow the text after a pause, with no button and the caret still in it.
  await text.fill((await text.inputValue()).replace("style eda event-sourced microservices", "style request-response state monolith"));
  await expect(page.getByTestId("style-label")).toHaveText("Request-response, state-stored, monolith");
  await expect(page.getByRole("radio", { name: "State-stored" })).toHaveAttribute("data-selected", "true");
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);
  await expect(text).toBeFocused();

  // A statement archline doesn't know is reported with its line, and the drawing keeps the last good text.
  await text.fill(`${await text.inputValue()}stile eda\n`);
  await expect(page.getByTestId("arch-diagnostic").first()).toContainText('"stile" is not an archline statement');
  // The list of all statements stands under the box only.
  await expect(page.getByTestId("arch-diagnostic").first()).toContainText("Statements: arch, uses");
  await expect(page.getByTestId("arch-refused")).toContainText(/line \d+: "stile" is not an archline statement$/);
  await expect(page.getByTestId("style-label")).toHaveText("Request-response, state-stored, monolith");
});

test("the Arch tab names an extension arch block and an @accept of an arch rule by their lines in the model (#548)", async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByTestId("eventline-text").fill('actor user\nuser -> place(id) @accept(rule="arch.nonsense", reason="x")\n  --[default]--> [order-placed { id }]\nextension arch { nonsense }\n');
  await page.getByRole("tab", { name: "Arch" }).click();
  await expect(page.getByTestId("arch-diagnostic").filter({ hasText: "line 4 of the model" })).toHaveAttribute("data-severity", "warn");
  await expect(page.getByTestId("arch-diagnostic").filter({ hasText: "line 2 of the model (arch.nonsense) hides nothing" })).toHaveAttribute("data-severity", "warn");
});

// Spec 091 User Story 1.
const arch = async (page: Page) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Arch" }).click();
  return page.getByTestId("arch-text");
};
const savedArch = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("archline.document") ?? "{}").arch as string | undefined);

test("a run of typing is one undo step and one timeline entry, and the box follows Undo and Redo", async ({ page }) => {
  const text = await arch(page);
  const before = await text.inputValue();
  await text.press("ControlOrMeta+End");
  await text.pressSequentially("zones 3", { delay: 20 });
  await expect(page.getByTestId("node-list").getByRole("button", { name: /^API Server ×3/ })).toBeVisible();
  await text.pressSequentially("\ntarget 99.99%", { delay: 20 });
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);
  await expect.poll(() => savedArch(page)).toContain("target 99.99%");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId(/^timeline-entry-/)).toHaveCount(1);

  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  await expect(text).toHaveValue(before);
  await expect(page.getByTestId(/^timeline-entry-/)).toHaveCount(0);
  await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
  await expect(text).toHaveValue(`${before}zones 3\ntarget 99.99%`);
});

test("the drawing follows a key in the text within 300 ms, the pause of 140 ms included", async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  await text.press("ControlOrMeta+End");
  await text.pressSequentially("zones ");
  await expect(page.getByTestId("arch-refused")).toBeVisible();
  const drawn = keyToDrawing(page);
  await text.press("3");
  const ms = await drawn;
  await expect(page.getByTestId("node-list").getByRole("button", { name: /^API Server ×3/ })).toBeVisible();
  console.log(`arch text to drawing: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(300);
});

test("while the text has an error, a control changes nothing and names the line, and a part can still be moved", async ({ page }) => {
  const text = await arch(page);
  const good = await text.inputValue();
  const broken = `${good}zon`;
  await text.fill(broken);
  await expect(page.getByTestId("arch-refused")).toContainText(/line \d+/);

  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(page.locator("[data-sonner-toast]").first()).toContainText(/Nothing changed\. Correct the architecture text first: line \d+: "zon" is not an archline statement$/);
  await expect(page.locator("[data-sonner-toast]").first()).toHaveCSS("font-family", /^"IBM Plex Sans"/);
  await expect(text).toHaveValue(broken);
  await expect(page.getByTestId("style-label")).toContainText("monolith");

  const part = page.locator("[data-node-id]").first();
  const key = (await part.getAttribute("data-node-id"))!;
  await part.focus();
  await part.press("ArrowRight");
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem("archline.document") ?? "{}").positions?.[k], key)).toBeTruthy();
  await expect(text).toHaveValue(broken);

  // Undo takes the broken text away first, and the move after it.
  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  await expect(text).toHaveValue(good);
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);

  // With something to redo, a new error keeps Redo away, so the text is not lost to it.
  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  const redo = page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" });
  await expect(redo).toBeEnabled();
  await text.fill(broken);
  await expect(redo).toBeDisabled();
});

test("FR-010: a text that cannot be saved says so, can be downloaded, and is asked about before the page closes", async ({ page }) => {
  const text = await arch(page);
  await text.fill(`${await text.inputValue()}zon`);
  const waiting = page.getByTestId("unsaved-text");
  await expect(waiting).toContainText("not saved while it has an error");
  const [file] = await Promise.all([page.waitForEvent("download"), waiting.getByRole("button", { name: "Download the text" }).click()]);
  expect(file.suggestedFilename()).toBe("architecture.arch");
  expect(fs.readFileSync(await file.path(), "utf8")).toBe(await text.inputValue());

  const asked: string[] = [];
  page.on("dialog", (d) => { asked.push(d.type()); void d.accept(); });
  await page.reload();
  expect(asked).toEqual(["beforeunload"]);

  // Corrected, it is saved, and nothing asks.
  await page.getByRole("tab", { name: "Arch" }).click();
  await text.fill(`${await text.inputValue()}zones 3\n`);
  await expect(waiting).toHaveCount(0);
  await page.reload();
  expect(asked).toHaveLength(1);
  expect(await savedArch(page)).toContain("zones 3");
});

test("FR-011: another tab's text replaces the one in the box, and is asked about while this one holds an error", async ({ page, context }) => {
  const text = await arch(page);
  const other = await context.newPage();
  const theirs = await arch(other);
  await theirs.fill(`${await theirs.inputValue()}zones 3\n`);
  await theirs.blur();
  await expect(text).toHaveValue(/zones 3\n$/);

  const broken = `${await text.inputValue()}tar`;
  await text.fill(broken);
  await expect(page.getByTestId("arch-refused")).toBeVisible();
  await theirs.fill(`${await theirs.inputValue()}target 99.99%\n`);
  await theirs.blur();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(text).toHaveValue(broken);
});

test("the Statements flyout adds a line to the text", async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Arch" }).click();
  await page.getByTestId("arch-reference-open").click();
  const flyout = page.getByTestId("arch-reference");
  await expect(flyout.getByRole("heading", { name: "Statements" })).toBeVisible();

  await flyout.getByLabel("Filter statements").fill("zones");
  await expect(flyout.getByTestId("arch-reference-add")).toHaveCount(1);
  await flyout.getByRole("button", { name: "Add zones 3" }).click();

  await expect(flyout).toBeHidden();
  const text = page.getByTestId("arch-text");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(/\nzones 3\n$/);
  await expect(page.getByTestId("node-list").getByRole("button", { name: /^API Server ×3/ })).toBeVisible();
});

test("the left drawer can be made wider, and keeps its width", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./app");
  const drawer = page.getByRole("complementary", { name: "Model and design" });
  const narrow = (await drawer.boundingBox())!.width;

  const handle = page.getByRole("separator", { name: "Resize Model and design" });
  await handle.focus();
  await handle.press("ArrowRight");
  await handle.press("ArrowRight");
  await expect.poll(async () => (await drawer.boundingBox())!.width).toBeGreaterThan(narrow + 50);

  await page.reload();
  await expect.poll(async () => (await drawer.boundingBox())!.width).toBeGreaterThan(narrow + 50);

  // Double-click goes back to the default width.
  await page.getByRole("separator", { name: "Resize Model and design" }).dblclick();
  await expect.poll(async () => (await drawer.boundingBox())!.width).toBeCloseTo(narrow, 0);
});

test("units and fixed counts written as text shape the microservices", async ({ page }) => {
  await page.goto("./app");
  const nodes = page.getByTestId("node-list");
  await page.getByRole("radio", { name: "Microservices" }).click();
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByRole("button", { name: "Load" }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");

  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  await text.fill(`${await text.inputValue()}\nunit Social { services: TweetFeed, UserTimeline }\nscale Social fixed 2\n`);
  await text.blur();
  // A unit keeps each member's box and store, and its scale line applies to each member (spec 009 B3).
  await expect(nodes.getByRole("button", { name: /^TweetFeed Service ×2/ })).toBeVisible();
  await expect(nodes.getByRole("button", { name: /^UserTimeline Service ×2/ })).toBeVisible();
  await expect(nodes.getByRole("button", { name: /^Social Service/ })).toHaveCount(0);

  // A name the model doesn't have is a warning in every module, so the drawing still follows the text.
  const applied = await text.inputValue();
  await text.fill(`${applied}group Pair { services: UserFollows, Ghost1 }\nscale Ghost2 fixed 2\nprimary Ghost3 { replicas: 1 }\ncache Ghost4 redis\nC: ghost5 (1k rps)\n`);
  for (const name of ["Ghost1", "Ghost2", "Ghost3", "Ghost4", "ghost5"]) {
    await expect(page.locator('[data-testid="arch-diagnostic"][data-severity="warn"]').filter({ hasText: `${name} is n` })).toHaveCount(1);
  }
  await expect(page.locator('[data-testid="arch-diagnostic"][data-severity="error"]')).toHaveCount(0);
  await text.blur();
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);
  await text.fill(applied);

  // The text is saved with the document.
  await page.reload();
  await expect(nodes.getByRole("button", { name: /^TweetFeed Service ×2/ })).toBeVisible();

  // The Services tab edits the same text: ungrouping removes the unit and its scale line.
  await page.getByRole("tab", { name: "Services" }).click();
  await page.getByRole("button", { name: "Ungroup Social" }).click();
  await expect(nodes.getByRole("button", { name: /^TweetFeed Service/ })).toBeVisible();
  await expect(nodes.getByRole("button", { name: /^TweetFeed Service ×2/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Arch" }).click();
  await expect(page.getByTestId("arch-text")).not.toHaveValue(/unit Social|scale Social/);
});

test("the text boxes fill the panel and grow with the window", async ({ page }) => {
  await page.goto("./app");
  for (const [tab, id] of [["Model", "eventline-text"], ["Arch", "arch-text"]]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("tab", { name: tab }).click();
    // One panel is shown, and the last thing in it ends at the panel's own margin.
    await expect(page.locator("aside").first().getByRole("tabpanel")).toHaveCount(1);
    const room = () => page.getByTestId(id).evaluate((e) => {
      const panel = e.closest("[role=tabpanel]")!;
      return Math.round(panel.parentElement!.getBoundingClientRect().bottom - panel.lastElementChild!.lastElementChild!.getBoundingClientRect().bottom);
    });
    const height = () => page.getByTestId(id).evaluate((e) => (e as HTMLElement).offsetHeight);
    expect(await room()).toBe(16);
    const before = await height();
    await page.setViewportSize({ width: 1280, height: 1100 });
    await expect.poll(height).toBe(before + 200);
    expect(await room()).toBe(16);
  }
});
