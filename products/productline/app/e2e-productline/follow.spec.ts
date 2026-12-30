import { test, expect } from "@playwright/test";
import { billing, burstWritten, example, followTime, marks, modelText, nodeNamed, stored, withArchitecture } from "./helpers";

// Spec 071 US2 scenario 1 and SC-001: a typed command is drawn within 300 ms of the last key, measured with the page's own marks.
const withCommand: Record<string, (text: string, i: number) => string> = {
  "billing.dsl": (text, i) =>
    text.replace("  readmodel InvoiceStatus", `  Admin -> voidInvoice${i}(invoiceId: id) in Invoice(invoiceId)\n    --[default]--> [invoice-voided { invoiceId }]\n\n  readmodel InvoiceStatus`),
  "twitter-pure.dsl": (text, i) => `${text}\nuser -> muteUser${i}(targetUserId) in UserFollows(userId)\n  --[default]--> [user-muted]\n`,
};
for (const name of Object.keys(withCommand)) {
  test(`a typed command is drawn within 300 ms of the last key on ${name}`, async ({ page }) => {
    const text = example(name);
    await withArchitecture(page, text);
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      await modelText(page).fill(withCommand[name](text, i));
      await expect.poll(async () => followTime(await marks(page), await marks(page))).toBeLessThan(Infinity);
      times.push(followTime(await marks(page), await marks(page)));
      await expect(page.getByTestId("diagram")).toContainText(name === "billing.dsl" ? `voidInvoice${i}` : `muteUser${i}`);
    }
    console.log(`${name}: ${times.map((t) => t.toFixed(0)).join(", ")} ms from the key to the redraw`);
    expect(Math.max(...times)).toBeLessThan(300);
  });
}

test("a moved box stays put through a model edit", async ({ page }) => {
  const id = await withArchitecture(page);
  const box = nodeNamed(page, "InvoiceStatus");
  const key = await box.getAttribute("data-node-id");
  await box.focus();
  await box.press("ArrowRight");
  await expect.poll(async () => (await stored(page, id)).project.architecture.positions?.[key!]).toBeTruthy();
  const at = (await stored(page, id)).project.architecture.positions[key!];

  await modelText(page).fill(`${billing}\n// a comment\n`);
  await burstWritten(page, id, `${billing}\n// a comment\n`);
  expect((await stored(page, id)).project.architecture.positions[key!]).toEqual(at);
  await expect(nodeNamed(page, "InvoiceStatus")).toBeVisible();
});

test("while Architecture is narrower than 480 px the drawing goes from the top down, and then a moved box is back in its place, with nothing written", async ({ page }) => {
  const id = await withArchitecture(page);
  const places = () => page.locator("[data-node-id] .al-node-box").evaluateAll((all) => all.map((el) => [el.getAttribute("x"), el.getAttribute("y")]));
  const edge = page.getByRole("separator", { name: "Resize Model and design" });
  const drag = async (dx: number) => {
    const at = (await edge.boundingBox())!, x = at.x + at.width / 2, y = at.y + at.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 8 });
    await page.mouse.up();
  };
  const [box, scroller] = [nodeNamed(page, "InvoiceStatus"), page.getByTestId("diagram-scroll")];
  const width = async () => (await scroller.boundingBox())!.width;
  expect(await width()).toBeGreaterThan(480);
  await box.focus();
  await box.press("ArrowDown");
  await box.press("ArrowRight");
  const key = (await box.getAttribute("data-node-id"))!;
  await expect.poll(async () => (await stored(page, id)).project.architecture.positions?.[key]).toBeTruthy();
  await box.blur();
  const [wide, before] = [await places(), await stored(page, id)];

  await drag(150);
  await expect.poll(width).toBeLessThan(480);
  await expect.poll(places).not.toEqual(wide);
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Auto-layout" })).toBeHidden();
  const narrow = await places();
  await box.focus();
  await box.press("ArrowRight");
  expect(await places()).toEqual(narrow);

  await drag(-150);
  await expect.poll(places).toEqual(wide);
  expect((await stored(page, id)).project).toEqual(before.project);
});

test("a half-typed line shows the diagram behind, with the line, and finishing it catches up", async ({ page }) => {
  await withArchitecture(page);
  const count = await page.locator("[data-node-id]").count();
  await modelText(page).fill(`${billing}\nactor Guest {`);
  await expect(page.getByTestId("behind")).toContainText("Behind the model");
  await expect(page.getByTestId("behind")).toContainText(/line \d+/);
  await expect(page.locator("[data-node-id]")).toHaveCount(count);

  await modelText(page).fill(`${billing}\nactor Guest { auth: session }\n`);
  await expect(page.getByTestId("behind")).toHaveCount(0);
  await expect(nodeNamed(page, "Guest")).toBeVisible();
});

test("a style choice is kept through a model edit", async ({ page }) => {
  const id = await withArchitecture(page);
  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(page.getByTestId("style-label")).toContainText("microservices");
  await expect.poll(async () => (await stored(page, id)).project.architecture.text).toMatch(/microservices/);

  await modelText(page).fill(`${billing}\n// more\n`);
  await burstWritten(page, id, `${billing}\n// more\n`);
  await expect(page.getByTestId("style-label")).toContainText("microservices");
  expect((await stored(page, id)).project.architecture.text).toMatch(/microservices/);
  expect((await stored(page, id)).text).toBe(`${billing}\n// more\n`);
});

test("a retyped name keeps its box's position, and the canvas names what names nothing now", async ({ page }) => {
  const id = await withArchitecture(page);
  const box = nodeNamed(page, "InvoiceStatus");
  const key = await box.getAttribute("data-node-id");
  await box.focus();
  await box.press("ArrowDown");
  await expect.poll(async () => (await stored(page, id)).project.architecture.positions?.[key!]).toBeTruthy();

  const renamed = billing.replaceAll("InvoiceStatus", "InvoiceState");
  await modelText(page).fill(renamed);
  await expect(nodeNamed(page, "InvoiceState")).toBeVisible();
  await expect(page.getByTestId("unplaced")).toContainText(key!);
  await burstWritten(page, id, renamed);
  expect((await stored(page, id)).project.architecture.positions[key!]).toBeTruthy();
});

test("a burst's timeline entry is kept when a box is moved after it (research R6)", async ({ page }) => {
  const id = await withArchitecture(page);
  const more = billing.replace(/(readmodel InvoiceStatus[^\n]*\n)/, "$1  readmodel InvoiceCount(invoiceId: id) = [invoice-opened(invoiceId)] => { count: number }\n");
  expect(more).not.toBe(billing);
  await modelText(page).fill(more);
  await burstWritten(page, id, more);
  const entries = (await stored(page, id)).project.architecture.timeline ?? [];
  expect(entries.length).toBeGreaterThan(0);
  const entry = entries.at(-1).id;

  const box = nodeNamed(page, "InvoiceStatus");
  const key = await box.getAttribute("data-node-id");
  await box.focus();
  await box.press("ArrowRight");
  await expect.poll(async () => (await stored(page, id)).project.architecture.positions?.[key!]).toBeTruthy();
  const after = (await stored(page, id)).project.architecture;
  expect(after.timeline.map((e: { id: string }) => e.id)).toContain(entry);
});
