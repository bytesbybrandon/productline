import { test, expect, type Page } from "@playwright/test";
import { billing, modelText, openProjects, record, savedState, seed, stored, undoButton } from "./helpers";

// #401: a project that would stop the page for seconds is not opened without a question, whatever way it comes in; eventline's app runs these too.
// Comments make it long and leave the drawing small, so that "Open it anyway" does not wait for long here.
export const large = `${billing}${"// more\n".repeat(8_000)}`;
export const ask = (page: Page) => page.getByTestId("too-large");
export const press = (page: Page, name: string) => ask(page).getByRole("button", { name }).click();
const answers = (page: Page) => ask(page).getByRole("button").allTextContents();
const link = (name: string, text: string) => `#share=${Buffer.from(JSON.stringify({ v: 1, name, text })).toString("base64url")}`;

/** The same in both apps, which share the page. */
export function testsOfLargeProjects() {
  test("a saved project that is too large is not opened; opened anyway, it asks again on the next visit", async ({ page }) => {
    await seed(page, [record("a", large, { name: "Shop" }), record("b", billing, { name: "Small" })], "#project=a");
    await expect(ask(page).getByRole("heading", { name: "Shop is very large" })).toBeVisible();
    await expect(ask(page)).toContainText(/about 8,\d\d0 lines \(\d+ kB\)\. All of it is still saved in this browser\./);
    expect(await answers(page)).toEqual([expect.stringMatching(/^Download (project|model) file$/), "Open it anyway", "Delete"]);
    await expect(modelText(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Hide text" })).toHaveCount(0);
    await expect(savedState(page)).toHaveAttribute("data-state", "Saved");

    await press(page, "Open it anyway");
    await expect(modelText(page)).toHaveValue(large);
    await expect(modelText(page)).toBeFocused();
    await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "ok");

    // Not asked twice in one visit.
    await (await openProjects(page)).getByRole("menuitem", { name: "Open Small" }).click();
    await expect(modelText(page)).toHaveValue(billing);
    await (await openProjects(page)).getByRole("menuitem", { name: "Open Shop" }).click();
    await expect(modelText(page)).toHaveValue(large);

    await page.reload();
    await expect(ask(page)).toBeVisible();
    await expect(modelText(page)).toHaveCount(0);
    expect((await stored(page, "a")).text).toBe(large);
  });

  test("an answer that makes the project too large is taken and not opened, and Undo brings the old one back", async ({ page }) => {
    await seed(page, [record("a", billing, { name: "Shop" })], "#project=a");
    await page.getByRole("button", { name: "Use your AI" }).click();
    await page.getByRole("button", { name: "Paste the answer" }).click();
    await page.getByRole("textbox", { name: "The answer" }).evaluate((box: HTMLTextAreaElement, text) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text); // typing it would take minutes
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }, large);
    await page.getByRole("button", { name: "Read the answer" }).click();
    await page.getByRole("button", { name: "Take it" }).click();
    await expect(ask(page).getByRole("heading", { name: "Shop is very large" })).toBeVisible();
    await expect(modelText(page)).toHaveCount(0);
    expect((await stored(page, "a")).text).toBe(large);
    await undoButton(page).click();
    await expect(ask(page)).toHaveCount(0);
    await expect(modelText(page)).toHaveValue(billing);
    await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
    await expect(ask(page)).toBeVisible();
    await press(page, "Open it anyway");
    await expect(modelText(page)).toHaveValue(large);
  });

  test("on a phone the menu has \"Use your AI\" only once the large project is open", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await seed(page, [record("a", large, { name: "Shop" })], "#project=a");
    await expect(ask(page)).toBeVisible();
    const item = (await openProjects(page)).getByRole("menuitem", { name: "Use your AI" });
    await expect(item).toHaveCount(0);
    await page.keyboard.press("Escape");
    await press(page, "Open it anyway");
    await expect(modelText(page)).toHaveValue(large);
    await openProjects(page);
    await expect(item).toBeVisible();
  });

  test("the projects menu works beside the question, which takes the focus", async ({ page }) => {
    await seed(page, [record("a", large, { name: "Shop" }), record("b", billing, { name: "Small" })], "#project=b");
    await (await openProjects(page)).getByRole("menuitem", { name: "Open Shop" }).click();
    await expect(ask(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ask(page).getByRole("button", { name: /^Download/ })).toBeFocused();
    await (await openProjects(page)).getByRole("menuitem", { name: "Open Small" }).click();
    await expect(modelText(page)).toHaveValue(billing);
    await expect(ask(page)).toHaveCount(0);
  });

  test("a file that is too large is saved and not opened", async ({ page }) => {
    await seed(page, [record("b", billing, { name: "Small" })], "#project=b");
    await expect(modelText(page)).toHaveValue(billing);
    await page.getByTestId("open-files").setInputFiles({ name: "shop.dsl", mimeType: "text/plain", buffer: Buffer.from(large) });
    await expect(ask(page)).toContainText("All of it is still saved in this browser.");
    await expect(modelText(page)).toHaveCount(0);
    await expect(page).toHaveURL(/#project=(?!b\b)/);
  });

  test("a link that is too large says that it is not saved, and has no Delete", async ({ page }) => {
    await seed(page, [record("b", billing, { name: "Small" })], link("Shop", large));
    await expect(ask(page)).toContainText("It came from a link and is not saved.");
    expect(await answers(page)).toEqual([expect.stringMatching(/^Download/), "Open it anyway"]);
    await expect(page.getByTestId("from-link")).toHaveCount(0);
    await press(page, "Open it anyway");
    await expect(modelText(page)).toHaveValue(large);
    await expect(page.getByTestId("from-link")).toBeVisible();
    await page.reload();
    await expect(ask(page)).toBeVisible();
  });

  test("Download gives the whole project, and Delete asks and can be undone", async ({ page }) => {
    await seed(page, [record("a", large, { name: "Shop" })], "#project=a");
    const download = page.waitForEvent("download");
    await press(page, "Download");
    const chunks: Buffer[] = [];
    for await (const chunk of await (await download).createReadStream()) chunks.push(chunk as Buffer);
    expect(JSON.parse(Buffer.concat(chunks).toString()).text).toBe(large);

    await press(page, "Delete");
    await expect(page.getByRole("alertdialog")).toContainText("You can undo it for 10 seconds.");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(ask(page).getByRole("button", { name: "Delete" })).toBeFocused();
    await press(page, "Delete");
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(ask(page)).toHaveCount(0);
    await expect(modelText(page)).toHaveValue("");
    await expect(modelText(page)).toBeFocused();
    expect(await stored(page, "a")).toBeNull();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(ask(page)).toBeVisible();
    expect((await stored(page, "a")).text).toBe(large);
  });

  test("a normal project never sees the question", async ({ page }) => {
    const just = `${billing}${"// more\n".repeat(8_000 - billing.split("\n").length)}`;
    await page.addInitScript(() =>
      new MutationObserver(() => document.querySelector('[data-testid="too-large"]') && Object.assign(window, { asked: true })).observe(document, { subtree: true, childList: true }),
    );
    await seed(page, [record("a", billing), record("b", just)], "#project=a");
    await expect(modelText(page)).toHaveValue(billing);
    await (await openProjects(page)).getByRole("menuitem", { name: "Open b" }).click();
    await expect(modelText(page)).toHaveValue(just);
    expect(await page.evaluate(() => "asked" in window)).toBe(false);
  });
}
