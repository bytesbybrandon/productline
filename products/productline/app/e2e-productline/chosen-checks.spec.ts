import { fileURLToPath } from "node:url";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { billing, board, box, modelText, openProjects, projectId, record, savedState, seed } from "./helpers";

// Spec 098 number 9: a chosen set of checks belongs to its project and survives a reload. The sets come from the page, not from here.
// A project that opens has its checks folded, so hidden buttons count too.
const sets = (page: Page) => page.getByRole("group", { name: "Which checks to run", includeHidden: true }).getByRole("button", { includeHidden: true });
const pressed = (all: Locator) => all.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-pressed") === "true"));
const expectSet = (all: Locator, at: number) => expect.poll(() => pressed(all)).toBe(at);
const unfold = (page: Page) => page.getByTestId("findings").locator("summary").click();
const side = (page: Page, name: string) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name });
/** Chooses the last set that is not the start one, and says where both stand. */
async function chooseAnother(all: Locator) {
  await expect(all.first()).toBeVisible();
  const start = await pressed(all);
  const other = (await all.count()) - 1 === start ? 0 : (await all.count()) - 1;
  await all.nth(other).click();
  await expectSet(all, other);
  return { start, other };
}
const openRow = async (page: Page, name: string) => (await openProjects(page)).getByRole("group", { name, exact: true }).getByRole("menuitem", { name: /^Open / }).click();
const two = [record("a", billing), record("b", "system Other {}\nactor Someone {}\n")];

test("a saved project keeps the chosen set over a reload, and a second project does not take it over", async ({ page }) => {
  await seed(page, two, "#project=a");
  await unfold(page);
  const { start, other } = await chooseAnother(sets(page));
  await expect(page).toHaveURL(/#project=a&p=\w+$/);
  await page.reload();
  await unfold(page);
  await expectSet(sets(page), other);
  await openRow(page, "b");
  await expect(modelText(page)).toHaveValue(/Someone/);
  await expect(page).toHaveURL(/#project=b$/);
  await expectSet(sets(page), start);
});

test("the untouched first draft keeps it, saves nothing, and gives it to no other project", async ({ page }) => {
  await page.goto("./");
  const text = await modelText(page).inputValue();
  await unfold(page);
  const { start, other } = await chooseAnother(sets(page));
  await page.reload();
  await expect(modelText(page)).toHaveValue(text);
  await expect(savedState(page)).toHaveAttribute("data-state", "Draft");
  await expect(page.getByTestId("from-link")).toHaveCount(0);
  await unfold(page);
  await expectSet(sets(page), other);
  // The first key saves the draft, which keeps its set; a new project starts afresh.
  await modelText(page).fill(`${text}\n// mine\n`);
  const id = await projectId(page);
  await page.reload();
  await expect(modelText(page)).toHaveValue(`${text}\n// mine\n`);
  expect(await projectId(page)).toBe(id);
  await unfold(page);
  await expectSet(sets(page), other);
  await (await openProjects(page)).getByRole("menuitem", { name: /^New/ }).click();
  await expect(modelText(page)).toHaveValue("");
  await expectSet(sets(page), start);
  await expect(page).not.toHaveURL(/p=/);
});

test("Back and Forward keep the choice, the side and a text typed just before", async ({ page }) => {
  await seed(page, [record("a", billing, { project: { v: 1, screens: { on: true } } })], "#project=a");
  await side(page, "Screens").click();
  await expect(page).toHaveURL(/&side=screens/);
  await side(page, "Model").click();
  await expect(board(page)).toBeVisible();
  await unfold(page);
  const { other } = await chooseAnother(sets(page));
  await modelText(page).fill(`${billing}// typed now\n`);
  await page.goBack();
  await expect(page).toHaveURL(/&p=\w+&side=screens/);
  await page.goBack();
  await expect(page).toHaveURL(/#project=a&p=\w+$/);
  await expect(board(page)).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/&p=\w+&side=screens/);
  await page.goForward();
  await expect(page).toHaveURL(/&p=\w+&side=model$/);
  await expect(modelText(page)).toHaveValue(`${billing}// typed now\n`);
  // A link to a part of the page takes nothing away.
  await page.evaluate(() => (location.hash = "#model"));
  await expect(page).toHaveURL(/&p=\w+&side=model$/);
  await page.reload();
  await expect(modelText(page)).toHaveValue(`${billing}// typed now\n`);
  await unfold(page);
  await expectSet(sets(page), other);
});

test("a draft from a link keeps the set chosen on it", async ({ page }) => {
  await page.goto(`./#play=${Buffer.from(billing).toString("base64url")}`);
  await unfold(page);
  const { start, other } = await chooseAnother(sets(page));
  await page.reload();
  await expect(page.getByTestId("from-link")).toBeVisible();
  await unfold(page);
  await expectSet(sets(page), other);
  await sets(page).nth(start).click();
  await page.reload();
  await unfold(page);
  await expectSet(sets(page), start);
});

// Spec 098 number 10: everything without a stated set opens with Event Modeling, and Language is stated.
const expectName = (page: Page, name: string) => expect(sets(page).and(page.locator("[aria-pressed=true]"))).toHaveText([name]);
const link = (view = "") => `#play=${Buffer.from(billing).toString("base64url")}${view}`;
const implied = (page: Page) => box(page, "implied:invoice-opened");

test("a new model, a model from the list and an old link open with Event Modeling", async ({ page }) => {
  await page.goto("./");
  await expectName(page, "Event Modeling");
  await seed(page, two, "#project=b");
  await expectName(page, "Event Modeling");
  await openRow(page, "a");
  await expect(implied(page)).toBeAttached();
  await expectName(page, "Event Modeling");
  await (await openProjects(page)).getByRole("menuitem", { name: /^New/ }).click();
  await expect(modelText(page)).toHaveValue("");
  await expectName(page, "Event Modeling");
  await page.goto("about:blank");
  await page.goto(`./${link("&d=eventmodel&links=1")}`);
  await expect(implied(page)).toBeAttached();
  await expectName(page, "Event Modeling");
});

test("Language is in the address and stays over a reload, and Event Modeling is not in it", async ({ page }) => {
  await seed(page, two, "#project=a");
  await unfold(page);
  await sets(page).filter({ hasText: /^Language$/ }).click();
  await expect(page).toHaveURL(/#project=a&p=core$/);
  await page.reload();
  await expect(box(page, "cmd:openInvoice")).toBeVisible();
  await expectName(page, "Language");
  await expect(implied(page)).toHaveCount(0);
  await unfold(page);
  await sets(page).filter({ hasText: /^Event Modeling$/ }).click();
  await expect(page).toHaveURL(/#project=a$/);
  await page.goto("about:blank");
  await page.goto(`./${link("&p=core")}`);
  await expect(box(page, "cmd:openInvoice")).toBeVisible();
  await expectName(page, "Language");
  await expect(implied(page)).toHaveCount(0);
});

test("Architecture and Screens are the same with every set", async ({ page }) => {
  const both = record("a", billing, { project: { v: 1, architecture: { on: true, rev: 1, text: "" }, screens: { on: true } } });
  const drawn = async (name: "architecture" | "screens", p: string) => {
    await page.goto("about:blank");
    await seed(page, [both], `#project=a${p}&side=${name}`);
    const side = name === "architecture" ? page.getByTestId("diagram") : page.locator("#stage");
    await expect(side).toContainText(/openInvoice|Open invoice/);
    // An address on it can name the set.
    return side.evaluate((el) => el.innerHTML.replace(/&amp;p=\w+/g, ""));
  };
  for (const name of ["architecture", "screens"] as const) {
    const start = await drawn(name, "");
    for (const p of ["core", "opinionated", "slicerm"]) expect(await drawn(name, `&p=${p}`), `${name}, ${p}`).toBe(start);
  }
});

test.describe("eventline's app", () => {
  const all = (page: Page) => page.locator(".pg__check");
  const show = (page: Page) => page.locator(".ap-findings summary").click();
  test.beforeEach(async ({ page, context }) => {
    const site = new URL("../../../eventline/site/", import.meta.url);
    await context.route("**/eventline-site/**", (route) => {
      const path = new URL(route.request().url()).pathname.split("/eventline-site/")[1];
      return route.fulfill({ path: fileURLToPath(new URL(path, site)) });
    });
    await page.goto("./eventline-site/app/index.html");
  });

  test("an untouched first draft keeps its text and the chosen set over a reload", async ({ page }) => {
    const text = page.locator("#pg-text");
    await expect(text).toHaveValue(/system/);
    const first = await text.inputValue();
    await show(page);
    const { other } = await chooseAnother(all(page));
    await page.reload();
    await expect(text).toHaveValue(first);
    await expectSet(all(page), other);
    await expect(page.locator("#ap-save")).toHaveText("Draft");
  });

  test("a second model does not take the set over, and the first keeps it while it is open", async ({ page }) => {
    const text = page.locator("#pg-text");
    const save = page.locator("#ap-save");
    const menu = () => page.locator("#ap-models").click();
    await text.fill("system First {}\n");
    await expect(save).toHaveText("Saved");
    await menu();
    await page.locator("#ap-menu").getByRole("button", { name: "New", exact: true }).click();
    await text.fill("system Second {}\n");
    await expect(save).toHaveText("Saved");
    await show(page);
    const { start, other } = await chooseAnother(all(page));
    await page.reload();
    await expect(text).toHaveValue("system Second {}\n");
    await expectSet(all(page), other);
    // Opening the model that is open changes nothing.
    await menu();
    await page.locator(".ap-row__open").filter({ hasText: "Second" }).click();
    await expectSet(all(page), other);
    await menu();
    await page.locator(".ap-row__open").filter({ hasText: "First" }).click();
    await expect(text).toHaveValue("system First {}\n");
    await expectSet(all(page), start);
    await expect(page).not.toHaveURL(/p=/);
    await show(page);
    await all(page).nth(other).click();
    await menu();
    await page.locator("#ap-menu").getByRole("button", { name: "New", exact: true }).click();
    await expect(text).toHaveValue("");
    await expectSet(all(page), start);
  });
});
