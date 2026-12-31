import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { billing, blank, board, box, burstWritten, modelText, projectId, record, seed, storage } from "./helpers";

// Spec 078 User Story 1 and its edge cases: the drawing beside the text.
const cli = fileURLToPath(new URL("../../node_modules/eventline-axi/bin/eventline-axi", import.meta.url));
const file = (name: string) => fileURLToPath(new URL(`../src/examples/frontline/${name}`, import.meta.url));
const ids = (svg: string) => [...svg.matchAll(/<g class="nd"[^>]* data-id="([^"]*)"/g)].map((m) => m[1]);
const drawnIds = (page: Page) => board(page).locator(".nd").evaluateAll((els) => els.map((e) => (e as SVGGElement).dataset.id));
const behind = (page: Page) => page.getByTestId("board-status");

test("the event model beside the text has the boxes the command-line tool draws with the same set", async ({ page }) => {
  await blank(page);
  await modelText(page).fill(billing);
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
  const svg = execFileSync(process.execPath, [cli, "diagram", "eventmodel", file("billing.dsl"), "--profile", "eventmodeling"], { encoding: "utf8", maxBuffer: 1e8 });
  expect(ids(svg).length).toBeGreaterThan(5);
  expect(await drawnIds(page)).toEqual(ids(svg));
});

test("a new command is drawn, and the zoom and the scroll stay", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await expect(box(page, "cmd:openInvoice")).toBeVisible();
  await page.getByRole("button", { name: "Fit height" }).click(); // to 100%
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await board(page).evaluate((el) => el.scrollTo(300, 40));
  // Without the focus in the text, so no box comes into view for the caret.
  await modelText(page).fill(`${billing}\nAdmin -> voidInvoice(invoiceId)\n  --[default]--> [invoice-voided { invoiceId }]\n`);
  await modelText(page).blur();
  await expect(box(page, "cmd:voidInvoice")).toBeAttached();
  await expect(page.getByTestId("zoom")).toHaveText("156%");
  expect(await board(page).evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([300, 40]);
});

test("a half-typed line keeps the last drawing and says it is behind, until the text can be read", async ({ page }) => {
  await blank(page);
  await modelText(page).fill(billing);
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
  const before = await drawnIds(page);
  await modelText(page).fill(`${billing}\nUser -> \n`);
  // Said once, by the line under the text; heard.spec.ts has the case where that is hidden (#496).
  await expect(page.getByTestId("model-status")).toHaveRole("status");
  await expect(behind(page).getByRole("status")).toBeEmpty();
  await expect(behind(page)).toHaveText(/^Behind: .* Line \d+ cannot be read: see under the text\.$/);
  expect(await drawnIds(page)).toEqual(before);
  await modelText(page).fill(billing);
  await expect(behind(page)).toBeEmpty();
});

test("nothing of a project stays when another one opens, even one that cannot be read", async ({ page }) => {
  await seed(page, [record("a", billing), record("b", "User -> \n")], "#project=a");
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
  await box(page, "cmd:refundInvoice").click();
  await page.evaluate(() => (location.hash = "#project=b"));
  await expect(modelText(page)).toHaveValue("User -> \n");
  await expect(board(page)).toHaveCount(0);
  await expect(behind(page)).toContainText("Nothing is drawn yet.");
  await expect(page.getByTestId("lit-line")).toHaveCount(0);
});

test("an empty model says how to start", async ({ page }) => {
  await blank(page);
  await expect(page.getByText("Start with one thing a person can do.")).toBeVisible();
  // No tools over nothing.
  await expect(page.getByRole("button", { name: /^(Zoom|Fit|Options)/ })).toHaveCount(0);
});

for (const [width, height] of [[1280, 800], [390, 844], [320, 640]]) {
  test(`a start is one press and one undo, and writes the lines it shows, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await blank(page);
    const lines = await page.getByRole("group", { name: "A first model" }).textContent();
    for (const [name, text, drawn] of [["Use these lines", `${lines}\n`, "cmd:placeOrder"], ["Open the billing example", billing, "cmd:refundInvoice"]]) {
      const start = page.getByRole("button", { name });
      await expect(start).toBeInViewport({ ratio: 1 });
      // Where it stands, without the scrolling that click() does, so nothing may lie over it.
      const at = (await start.boundingBox())!;
      await page.mouse.click(at.x + at.width / 2, at.y + at.height - 2);
      await expect(modelText(page)).toHaveValue(text);
      await expect(modelText(page)).toBeFocused();
      await expect(box(page, drawn)).toBeVisible();
      await expect(start).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+z");
      await expect(modelText(page)).toHaveValue("");
    }
  });
}

test("the parser's words stand once: under the text, and over the drawing while the text is hidden", async ({ page }) => {
  await blank(page);
  await modelText(page).fill("User -> \n");
  await expect(behind(page)).toHaveText("Nothing is drawn yet. Line 2 cannot be read: see under the text.");
  const words = await page.getByTestId("model-status").innerText();
  expect(words).toContain("(line 2)");
  await page.getByRole("button", { name: "Hide text" }).click();
  await expect(behind(page)).toHaveText(`Nothing is drawn yet. ${words}`);
  await expect(page.getByRole("button", { name: "Use these lines" })).toHaveCount(0);
});

test("without the drawing's chunk the text works, and Try again loads it", async ({ page }) => {
  let blocked = 0;
  await page.route(/assets\/(ModelBoard|lib)-.*\.js/, (route) => (blocked++, route.abort()));
  await page.goto("./");
  await expect(page.getByTestId("drawing-failed")).toContainText("The drawing did not load.");
  await modelText(page).fill("");
  await modelText(page).pressSequentially("act");
  await expect(page.getByRole("listbox", { name: "Suggestions" })).toBeVisible();
  await modelText(page).fill(billing);
  await expect(page.getByTestId("model-status")).toContainText("Parsed in your browser.");
  await page.getByRole("button", { name: "Format" }).click();
  const id = await projectId(page);
  await burstWritten(page, id, billing);
  const tries = blocked;
  await page.waitForTimeout(500);
  expect(blocked).toBe(tries); // only the reader asks again
  await page.unroute(/assets\/(ModelBoard|lib)-.*\.js/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
});

test("a first visit shows eventline's starter model as a draft; New project stays empty", async ({ page }) => {
  await page.goto("./");
  await expect(box(page, "cmd:addItem")).toBeVisible();
  await expect(page.getByTestId("saved-state")).toHaveAttribute("data-state", "Draft");
  expect(Object.keys(await storage(page)).filter((k) => k.includes(".model."))).toEqual([]);
  await page.getByTestId("projects-menu").click();
  await page.getByRole("menuitem", { name: "New project" }).click();
  await expect(modelText(page)).toHaveValue("");
});

test("markup in a model is text", async ({ page }) => {
  await blank(page);
  await modelText(page).fill('User -> open(id)\n  @trigger(type=ui, name="<img src=x onerror=window.hit=1>")\n  --[default]--> [opened { id }]\n');
  await expect(box(page, "cmd:open")).toBeVisible();
  expect(await board(page).evaluate((el) => el.querySelectorAll("img, script").length)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { hit?: number }).hit)).toBeUndefined();
});

test("undo and redo in the header redraw at once", async ({ page }) => {
  await blank(page);
  await modelText(page).fill(billing);
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
  await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  await expect(box(page, "cmd:refundInvoice")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
  await expect(box(page, "cmd:refundInvoice")).toBeVisible();
});

test("a read-only practice attempt is drawn and can be explored", async ({ page }) => {
  await seed(page, [record("p", billing, { practice: { status: "finished" } })], "#project=p");
  await box(page, "cmd:refundInvoice").click();
  await expect(page.getByTestId("lit-line")).toHaveCount(4);
  await expect(modelText(page)).toHaveJSProperty("readOnly", true);
});
