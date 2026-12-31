import { expect, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";

// Shared steps of productline's suite (spec 071 data-model.md Tests). Records are read through localStorage only to check
// what the store wrote; the app itself never writes them outside the store.
const examples = new URL("../../../eventline/examples/", import.meta.url);
export const example = (name: string) => fs.readFileSync(new URL(name, examples), "utf8");
/** The billing example as the app ships it: "Open the billing example" writes these lines. */
export const billing = fs.readFileSync(new URL("../src/examples/frontline/billing.dsl", import.meta.url), "utf8");
/** The same model without the name of its system, and with a flow, so that it has all five diagrams. */
export const nameless = `${billing.replace(/^system [^{]*\{[^}]*\}\n/m, "")}\nflow Refund { openInvoice, refundInvoice }\n`;

export const MODEL_KEY = "eventline.app.v1.model.";
export const INDEX_KEY = "eventline.app.v1.index";

export const modelText = (page: Page) => page.getByTestId("model-text");
export const addArchitecture = (page: Page) => page.getByRole("button", { name: "Add Architecture" });
/** The panel under the drawing (spec 091 User Story 4): its button, a side's part and that part's heading. */
export const details = (page: Page) => page.getByRole("button", { name: "Details of what each side says" });
export const part = (page: Page, side: "model" | "architecture" | "screens") => page.getByTestId(`part-${side}`);
export const architecturePart = (page: Page) => part(page, "architecture").getByRole("heading");
export async function unfold(page: Page) {
  if ((await details(page).getAttribute("aria-expanded")) === "false") await details(page).click();
}
export async function hideSide(page: Page, name: "Architecture" | "Screens") {
  await unfold(page);
  await page.getByRole("button", { name: `Hide from project: ${name}` }).click();
}
export const undoButton = (page: Page) => page.getByRole("button", { name: "Undo (Ctrl+Z)" });
// The header's projects menu and saved state (spec 074 FR-010, FR-017).
export const savedState = (page: Page) => page.getByTestId("saved-state");
export async function openProjects(page: Page) {
  // A menu that just closed must be gone first, or the click lands on its way out.
  await expect(page.getByTestId("projects-list")).toHaveCount(0);
  await page.getByTestId("projects-menu").click();
  const list = page.getByTestId("projects-list");
  await expect(list).toBeVisible();
  return list;
}
export const rowNames = (page: Page) => page.getByTestId("project-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("aria-label")));
export const nodes = (page: Page) => page.locator("[data-node-id]");
export const nodeNamed = (page: Page, name: string) => nodes(page).filter({ hasText: name }).first();

/** A first visit with its starter model cleared (spec 078 FR-018). */
export async function blank(page: Page) {
  await page.goto("./");
  await modelText(page).fill("");
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "empty");
}

// The drawing beside the text (spec 078).
export const board = (page: Page) => page.getByTestId("board");
/** The menu beside the diagrams, open: what is seldom changed, and the zoom that has no room over the drawing (spec 078 FR-013). */
export async function options(page: Page) {
  const menu = page.getByRole("menu", { name: "Options of the drawing" });
  // One that is on its way out still counts as visible, and would go while the caller reads it.
  await expect(menu.and(page.locator('[data-state="closed"]'))).toHaveCount(0);
  if (!(await menu.isVisible())) await page.getByRole("button", { name: "Options of the drawing" }).click();
  await expect(menu).toBeVisible();
  return menu;
}
/** A choice in it by its whole name, or by its name and the reason that it is off. */
export const option = (menu: Locator, name: string) => menu.locator("[role^=menuitem]").filter({ hasText: new RegExp(`^${name}(Only|$)`) });
export async function pressOption(page: Page, name: string) {
  await option(await options(page), name).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}
export async function expectOption(page: Page, name: string, on: boolean) {
  await expect(option(await options(page), name)).toHaveAttribute("aria-checked", String(on));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}
export const box = (page: Page, id: string) => board(page).locator(`.nd[data-id="${id}"]`);
export const selected = (page: Page) => board(page).locator(".nd.is-sel").evaluateAll((els) => els.map((e) => (e as SVGGElement).dataset.id));
export const litLines = (page: Page) => page.getByTestId("lit-line").evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.line)));

/** The id in the address once the project is saved. */
export async function projectId(page: Page) {
  await expect(page).toHaveURL(/#project=/);
  return decodeURIComponent(/#project=([^&]+)/.exec(page.url())![1]);
}

/** The record the store saved for `id`. */
export const stored = (page: Page, id: string) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), MODEL_KEY + id);

/** Every localStorage key and value. */
export const storage = (page: Page) =>
  page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));

/** A new project with `text` typed into the box, saved, and Architecture on. */
export async function withArchitecture(page: Page, text = billing) {
  await page.goto("./");
  await modelText(page).fill(text);
  await addArchitecture(page).click();
  await expect(nodes(page).first()).toBeVisible();
  return projectId(page);
}

/** Waits until the burst is written: 2 s after the last key. */
export const burstWritten = (page: Page, id: string, text: string) =>
  expect.poll(async () => (await stored(page, id))?.text).toBe(text);

/** Writes records straight into storage, as eventline's app or an older tab would have, then opens the app. */
export async function seed(page: Page, records: Record<string, unknown>[], hash = "") {
  await page.goto("./");
  await page.evaluate(
    ([rs, mk, ik]) => {
      localStorage.clear();
      for (const r of rs as { id: string }[]) localStorage.setItem((mk as string) + r.id, JSON.stringify(r));
      localStorage.setItem(ik as string, JSON.stringify((rs as { id: string }[]).map((r) => r.id)));
    },
    [records, MODEL_KEY, INDEX_KEY] as const,
  );
  // A fresh load, so the app starts from storage and the address as it does on a new visit, not on a hash change.
  await page.goto("about:blank");
  await page.goto(`./${hash}`);
}

export const record = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  text,
  rev: 1,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

/**
 * The time from the last key to the first redraw after it, from the page's own marks (research R8), in ms on the
 * shared timeOrigin base, so marks from two pages compare.
 */
export async function marks(page: Page) {
  return page.evaluate(() =>
    performance.getEntriesByType("mark").map((m) => ({ name: m.name, at: performance.timeOrigin + m.startTime })),
  );
}
export function followTime(keyMarks: { name: string; at: number }[], drawMarks: { name: string; at: number }[]) {
  const key = keyMarks.filter((m) => m.name === "pl:key").at(-1)!.at;
  const drawn = drawMarks.find((m) => m.name === "pl:drawn" && m.at > key);
  return drawn ? drawn.at - key : Infinity;
}

/** The files of a zip whose parts are stored as they are. */
export function unzip(b: Buffer) {
  const files: { name: string; text: string }[] = [];
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50; ) {
    const [size, name, extra] = [b.readUInt32LE(at + 18), b.readUInt16LE(at + 26), b.readUInt16LE(at + 28)];
    const from = at + 30 + name + extra;
    files.push({ name: b.toString("utf8", at + 30, at + 30 + name), text: b.toString("utf8", from, from + size) });
    at = from + size;
  }
  return files;
}
