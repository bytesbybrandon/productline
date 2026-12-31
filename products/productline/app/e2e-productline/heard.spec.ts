import { test, expect, type Page } from "@playwright/test";
import { billing, board, box, example, litLines, modelText, record, seed } from "./helpers";

// #496: what a press does beside itself is seen, and here also said, once, in the drawing's live region.
const region = (page: Page) => page.getByTestId("board-status").getByRole("status");
const finder = (page: Page) => page.getByRole("combobox", { name: "Find a name" });
/** Everything the region has said since the last call, in order. */
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said.splice(0));

async function open(page: Page, text = billing) {
  await seed(page, [record("a", text)], "#project=a");
  await expect(board(page)).toBeVisible();
  await region(page).evaluate((el) => {
    const w = window as unknown as { said: string[] };
    w.said = [];
    let last = el.textContent;
    new MutationObserver(() => {
      if (el.textContent && el.textContent !== last) w.said.push(el.textContent);
      last = el.textContent;
    }).observe(el, { childList: true, subtree: true, characterData: true });
  });
}
const lines = async (page: Page) => {
  const lit = await litLines(page);
  return lit.length > 1 ? `Lines ${lit[0]} to ${lit.at(-1)} are marked in the text.` : `Line ${lit[0]} is marked in the text.`;
};

test("a pressed box says what it is and which lines are marked; moving to it and through the text says nothing", async ({ page }) => {
  await open(page);
  await box(page, "cmd:refundInvoice").focus();
  await expect(page.getByTestId("trace")).toContainText("refundInvoice");
  expect(await said(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(region(page)).not.toBeEmpty();
  const words = "refundInvoice(invoiceId, amount) is a command. Sent by Admin. Checks invoice-paid, invoice-refunded. Records invoice-refunded.";
  expect(await said(page)).toEqual([`${words} ${await lines(page)}`]);

  await modelText(page).click({ position: { x: 200, y: 40 } });
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await expect(region(page)).toBeEmpty();
  await modelText(page).press("End");
  await page.keyboard.type(" ");
  expect(await said(page)).toEqual([]);
});

test("a finding's line and a found name say it too", async ({ page }) => {
  await open(page);
  await page.getByTestId("findings").locator("summary").click();
  await page.getByRole("button", { name: /^Show line \d+ in the editor$/ }).first().click();
  await expect(region(page)).toContainText("is a read model.");
  expect(await said(page)).toEqual([expect.stringContaining(` ${await lines(page)}`)]);

  await finder(page).fill("invoice-paid");
  await finder(page).press("Enter");
  await expect(region(page)).toContainText("invoice-paid is an event.");
  expect(await said(page)).toHaveLength(1);
});

test("a zoom of one's own is said once it stays, and a new size of the pane is not", async ({ page }) => {
  await open(page);
  const shown = async () => (await page.getByTestId("zoom").innerText()).replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(region(page)).toHaveText(await shown());
  expect(await said(page)).toHaveLength(1);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(region(page)).toHaveText(/^Fit \d+%$/);
  await said(page);
  const before = await shown();
  await page.setViewportSize({ width: 1000, height: 720 });
  await expect.poll(shown).not.toBe(before);
  await page.waitForTimeout(600); // longer than a size takes to be said
  expect(await said(page)).toEqual([]);
});

test("a text that cannot be read is said by its own line, and by the drawing only while the text is hidden", async ({ page }) => {
  await open(page);
  await modelText(page).fill(`${billing}\nthis is no statement\n`);
  await expect(page.getByTestId("board-status")).toContainText("Behind");
  await expect(page.getByTestId("model-status")).toContainText("Unexpected");
  await expect(region(page)).toBeEmpty();
  await page.getByRole("button", { name: "Hide text" }).click();
  await expect(region(page)).toContainText("Behind");
});

for (const width of [1280, 390])
  test(`a link past the boxes goes to what stands after the drawing at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await page.getByRole("button", { name: "Options of the drawing" }).focus();
    await page.keyboard.press("Tab");
    const link = page.getByRole("link", { name: "Skip the drawing" });
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
    expect((await link.boundingBox())!.height).toBeGreaterThan(20);
    const address = page.url();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeFocused();
    expect(page.url()).toBe(address);
  });

test("the line under the drawing is a stop for the keyboard only while it scrolls", async ({ page }) => {
  await open(page, example("rate-limiter.dsl"));
  const line = page.getByTestId("trace");
  await expect(line).toHaveAttribute("tabindex", "-1");
  await page.setViewportSize({ width: 320, height: 844 });
  await board(page).locator('.nd[data-kind="event"]').first().click();
  expect(await line.evaluate((p) => p.scrollHeight - p.clientHeight)).toBeGreaterThan(0);
  await expect(line).toHaveAttribute("tabindex", "0");
  await expect(page.getByRole("group", { name: "About the box" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(line).toHaveAttribute("tabindex", "-1");
});

test("the marks stay on their lines with the text spacing of WCAG 1.4.12", async ({ page }) => {
  await open(page);
  await box(page, "cmd:refundInvoice").click();
  await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }" });
  // The copy under the text box has each line where the text has it.
  const off = await page.locator(".model-editor").evaluate((ed) => {
    const copy = ed.querySelector(".me-hl > div")!;
    const height = parseFloat(getComputedStyle(ed.querySelector("textarea")!).lineHeight);
    const top = copy.getBoundingClientRect().top;
    return [...ed.querySelectorAll<HTMLElement>(".me-lit, .me-found")].map((m) => Math.abs(m.getBoundingClientRect().top - (top + (Number(m.dataset.line) - 1) * height)));
  });
  expect(off.length).toBeGreaterThan(3);
  expect(Math.max(...off)).toBeLessThan(1);
});

test("on a phone the Context list shows its whole choice, with wider letters too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const list = page.getByTestId("context");
  await expect(list).toHaveValue("in:");
  await page.addStyleTag({ content: "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }" });
  // As wide as a list with only this choice in it would be.
  const [has, needs] = await list.evaluate((el: HTMLSelectElement) => {
    const alone = el.cloneNode() as HTMLSelectElement;
    alone.add(new Option(el.selectedOptions[0].text));
    alone.style.cssText = "position: absolute; width: auto";
    el.after(alone);
    const width = alone.offsetWidth;
    alone.remove();
    return [el.offsetWidth, width];
  });
  expect(has).toBeGreaterThanOrEqual(needs);
});
