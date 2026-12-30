import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { MODEL_KEY, billing, board, box, expectOption, modelText, openProjects, pressOption, record, seed, selected } from "./helpers";

// Issue 372: the part of the model that is shown stands in the address and in links, and belongs to its project.
const large = fs.readFileSync(new URL("./fixtures/model-large.dsl", import.meta.url), "utf8");
const list = (page: Page) => page.getByTestId("context").filter({ visible: true });
const side = (page: Page, name: string) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name }).click();
const openRow = async (page: Page, name: string) => (await openProjects(page)).getByRole("menuitem", { name: new RegExp(`^Open ${name}`) }).click();
const small = (name: string) => `context ${name} {\n  Admin -> do${name}(id)\n    --[default]--> [done-${name.toLowerCase()} { id }]\n}\n`;

test("a reload keeps the chosen context, Everything and the overview, and another project does not take it over", async ({ page }) => {
  await seed(page, [record("a", large), record("b", large)], "#project=a");
  await expect(list(page)).toHaveValue("overview");
  await expect(page).toHaveURL(/#project=a$/);
  await list(page).selectOption("Stock");
  await expect(page).toHaveURL(/#project=a&c=Stock$/);
  await page.reload();
  await expect(box(page, "cmd:addStockItem")).toBeVisible();
  await expect(list(page)).toHaveValue("in:Stock");
  await openRow(page, "b");
  await expect(page).toHaveURL(/#project=b$/);
  await expect(list(page)).toHaveValue("overview");
  await list(page).selectOption("Everything");
  await expect(page).toHaveURL(/#project=b&c=\*everything$/);
  await page.reload();
  await expect(list(page)).toHaveValue("in:");
  // What the project opens on needs no word in the address.
  await list(page).selectOption("Overview");
  await expect(page).toHaveURL(/#project=b$/);
});

test("contexts called Overview and Everything are not the two views of that name", async ({ page }) => {
  const text = small("Overview") + small("Everything") + small("Other");
  const boxes = { Overview: "cmd:doOverview", Everything: "cmd:doEverything" };
  await seed(page, [record("a", text)], "#project=a");
  for (const [name, id] of Object.entries(boxes)) {
    await list(page).selectOption(`in:${name}`);
    await expect(page).toHaveURL(new RegExp(`&c=${name}$`));
    await page.reload();
    await expect(list(page)).toHaveValue(`in:${name}`);
    await expect(box(page, id)).toBeVisible();
    await expect(box(page, "cmd:doOther")).toHaveCount(0);
  }
  await list(page).selectOption("overview");
  await expect(page).toHaveURL(/&c=\*overview$/);
  await page.reload();
  await expect(page.getByTestId("overview").getByRole("button")).toHaveCount(3);
});

test("a context that is gone and a damaged value open as without them, and a retyped name stays chosen", async ({ page }) => {
  for (const said of ["Gone", "", "*", "*stock", "%E0%A4%A", "stock"]) {
    await seed(page, [record("a", large)], `#project=a&c=${said}`);
    await expect(list(page), said).toHaveValue("overview");
    await expect(page, said).toHaveURL(/#project=a$/);
  }
  await list(page).selectOption("Stock");
  await modelText(page).fill(large.replace("context Stock", "context Shelves"));
  await expect(page).toHaveURL(/&c=Shelves$/);
  // While the text does not parse the address waits, also over a reload.
  await modelText(page).fill(`${large.replace("context Stock", "context Shelves")}\ncontext {`);
  await page.reload();
  await expect(page).toHaveURL(/&c=Shelves$/);
});

test("Back, the other sides and their reload keep the context", async ({ page }) => {
  await seed(page, [record("a", large, { project: { v: 1, screens: { on: true } } })], "#project=a");
  await side(page, "Screens");
  await list(page).selectOption("Stock");
  await expect(page).toHaveURL(/&c=Stock&side=screens/);
  await page.reload();
  await expect(list(page)).toHaveValue("in:Stock");
  await page.goBack();
  await expect(board(page)).toBeVisible();
  await expect(page).toHaveURL(/#project=a&c=Stock$/);
  await expect(list(page)).toHaveValue("in:Stock");
});

test.describe("links", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test("a copied link opens the same context in another browser, and a draft from a link keeps a new choice", async ({ page, browser, baseURL }) => {
    await seed(page, [record("a", large)], "#project=a&c=Stock");
    await expect(list(page)).toHaveValue("in:Stock");
    await (await openProjects(page)).getByRole("menuitem", { name: /^Copy link/ }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toContainText("Link copied.");
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/&c=Stock$/);
    const other = await (await browser.newContext({ baseURL })).newPage();
    await other.goto(link);
    await expect(list(other)).toHaveValue("in:Stock");
    await list(other).selectOption("Orders");
    await other.reload();
    await expect(other.getByTestId("from-link")).toBeVisible();
    await expect(list(other)).toHaveValue("in:Orders");
    expect(await other.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), MODEL_KEY)).toEqual([]);
    // A link with a chosen name opens everything, so its reader's overview is said.
    await other.goto("about:blank");
    await other.goto(link.replace("&c=Stock", "&n=cmd%3AaddStockItem"));
    await expect(list(other)).toHaveValue("in:");
    await list(other).selectOption("Overview");
    await other.reload();
    await expect(list(other)).toHaveValue("overview");
    await other.context().close();
  });
});

test("a first draft that is saved keeps its context, and a new project starts afresh", async ({ page }) => {
  await page.goto("./");
  const text = await modelText(page).inputValue();
  await modelText(page).fill(billing);
  await list(page).selectOption("Billing");
  await expect(page).toHaveURL(/#project=[\w-]+&c=Billing$/);
  await page.reload();
  await expect(list(page)).toHaveValue("in:Billing");
  expect(text).not.toMatch(/^context /m); // the first draft has no context to keep
  await (await openProjects(page)).getByRole("menuitem", { name: /^New/ }).click();
  await modelText(page).fill(billing);
  await expect(list(page)).toHaveValue("in:");
  await expect(page).not.toHaveURL(/c=/);
});

test("the address of a saved project keeps the diagram and Links over a reload, not the box, and gives Back no stop for them", async ({ page }) => {
  await seed(page, [record("a", billing), record("b", "system Other {}\n")], "#project=a&c=*everything");
  await expect(board(page)).toBeVisible();
  const stops = await page.evaluate(() => history.length);
  const tab = page.getByRole("tab", { selected: true });
  await page.getByRole("tab", { name: "Context", exact: true }).click();
  await expect(page).toHaveURL(/#project=a&d=context(&c=\*everything)?$/);
  await pressOption(page, "Links");
  await box(page, "actor:customer").click();
  await expect(page).toHaveURL(/#project=a&d=context&links=1(&c=\*everything)?$/);
  await page.reload();
  await expect(tab).toHaveText("Context");
  await expectOption(page, "Links", true);
  await expect(selected(page)).resolves.toEqual([]);
  expect(await page.evaluate(() => history.length)).toBe(stops);
  // Another project starts at its first diagram.
  await (await openProjects(page)).getByRole("group", { name: "b", exact: true }).getByRole("menuitem", { name: /^Open / }).click();
  await expect(page).toHaveURL(/#project=b$/);
  await expect(tab).not.toHaveText("Context");
});
