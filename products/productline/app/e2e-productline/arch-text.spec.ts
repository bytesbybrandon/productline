import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import { billing, followTime, marks, modelText, nodeNamed, record, seed, stored, undoButton } from "./helpers";

// Spec 091 User Story 1 in productline, where the text is saved as it was typed.
const LINE = "cache OverdueInvoices redis ttl 5m\n";
const project = (text: string) => ({ project: { v: 1, architecture: { on: true, rev: 1, text } } });
const archOf = async (page: Parameters<typeof stored>[0]) => (await stored(page, "a")).project.architecture;

test("the drawing follows the text, and a run is one step and one entry", async ({ page }) => {
  await seed(page, [record("a", billing, project(DEFAULT_ARCH))], "#project=a&side=architecture");
  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  await text.press("ControlOrMeta+End");
  await text.pressSequentially(LINE, { delay: 15 });
  await expect(nodeNamed(page, "Redis")).toBeVisible();
  await expect(text).toBeFocused();
  await expect.poll(async () => (await archOf(page)).timeline?.length).toBe(1);
  expect((await archOf(page)).text).toBe(DEFAULT_ARCH + LINE);

  await undoButton(page).click();
  await expect(text).toHaveValue(DEFAULT_ARCH);
  await expect(nodeNamed(page, "Redis")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo (Ctrl+Shift+Z)" }).click();
  await expect(text).toHaveValue(DEFAULT_ARCH + LINE);
  await expect(nodeNamed(page, "Redis")).toBeVisible();
});

test("a text with an error is saved as typed; the last good drawing stays, through a move, a model edit and a reload", async ({ page }) => {
  await seed(page, [record("a", billing, project(DEFAULT_ARCH + LINE))], "#project=a&side=architecture");
  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  const broken = `${DEFAULT_ARCH}${LINE}zon`;
  await text.fill(broken);
  await expect(page.getByTestId("arch-refused")).toContainText(/line \d+/);
  await expect(page.getByTestId("unsaved-text")).toHaveCount(0);
  await expect(nodeNamed(page, "Redis")).toBeVisible();

  await page.getByRole("radio", { name: "Microservices" }).click();
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("Nothing changed. Correct the architecture text first");
  await expect(text).toHaveValue(broken);

  const box = nodeNamed(page, "InvoiceStatus");
  const key = (await box.getAttribute("data-node-id"))!;
  await box.focus();
  await box.press("ArrowRight");
  await expect.poll(async () => (await archOf(page)).positions?.[key]).toBeTruthy();
  expect((await archOf(page)).text).toBe(broken);

  // The error is said with the drawing, before the Arch tab is opened.
  await page.reload();
  await expect(page.getByTestId("arch-refused")).toContainText(/line \d+/);
  await expect(nodeNamed(page, "Redis")).toBeVisible();
  await page.getByRole("tab", { name: "Arch" }).click();
  await expect(text).toHaveValue(broken);
});

test("a half-edited line comes back whole after a reload; the drawing leaves it out and says why, until it is corrected", async ({ page }) => {
  await seed(page, [record("a", billing, project(DEFAULT_ARCH + LINE))], "#project=a&side=architecture");
  await page.getByRole("tab", { name: "Arch" }).click();
  const text = page.getByTestId("arch-text");
  const half = `${DEFAULT_ARCH}${LINE.replace(" 5m", "")}zones 3\n`;
  await text.fill(half);
  await expect(page.getByTestId("arch-refused")).toBeVisible();
  await expect(nodeNamed(page, "Redis")).toBeVisible();
  await expect.poll(async () => (await archOf(page)).text).toBe(half);

  await page.reload();
  await expect(page.getByTestId("arch-refused")).toContainText(/line \d+/);
  await expect(nodeNamed(page, "InvoiceStatus")).toBeVisible();
  await expect(nodeNamed(page, "Redis")).toHaveCount(0);
  await page.getByRole("tab", { name: "Arch" }).click();
  await expect(text).toHaveValue(half);
  await expect(page.getByTestId("arch-diagnostic").first()).toContainText(/line \d+/);

  await text.fill(half.replace("ttl", "ttl 5m"));
  await expect(page.getByTestId("arch-refused")).toHaveCount(0);
  await expect(nodeNamed(page, "Redis")).toBeVisible();
});

test("typing in one text and then in the other is two steps, and neither is lost", async ({ page }) => {
  await seed(page, [record("a", billing, project(DEFAULT_ARCH))], "#project=a&side=architecture");
  await page.getByRole("tab", { name: "Arch" }).click();
  await page.getByTestId("arch-text").fill(DEFAULT_ARCH + LINE);
  await page.getByRole("tab", { name: "Model" }).click();
  await modelText(page).fill(`${billing}\nactor Guest { auth: session }\n`);
  await expect(nodeNamed(page, "Guest")).toBeVisible();
  await undoButton(page).click();
  await expect(nodeNamed(page, "Guest")).toHaveCount(0);
  await expect(nodeNamed(page, "Redis")).toBeVisible();
  await undoButton(page).click();
  await expect(nodeNamed(page, "Redis")).toHaveCount(0);
});

// Spec 091, Tests: from a key in the .arch text to the new drawing, the 140 ms pause included.
test("a line in the .arch text is drawn within 300 ms of the last key, and within 500 ms on 72 kB of model", async ({ page }) => {
  const large = fs.readFileSync(new URL("./fixtures/model-large.dsl", import.meta.url), "utf8");
  for (const [name, model, most] of [["billing.dsl", billing, 300], ["model-large.dsl", large, 500]] as const) {
    await page.goto("about:blank");
    await seed(page, [record("a", model, project(DEFAULT_ARCH))], "#project=a&side=architecture");
    await page.getByRole("tab", { name: "Arch" }).click();
    const times: number[] = [];
    for (const zones of [3, 2, 3]) {
      const before = (await marks(page)).length;
      const since = async () => { const all = (await marks(page)).slice(before); return followTime(all, all); };
      await page.getByTestId("arch-text").fill(`${DEFAULT_ARCH}zones ${zones}\n`);
      await expect.poll(since).toBeLessThan(Infinity);
      times.push(await since());
    }
    console.log(`${name}: ${times.map((t) => t.toFixed(0)).join(", ")} ms from a key in the .arch text to the redraw`);
    expect(times.sort((a, b) => a - b)[1]).toBeLessThan(most);
  }
});
