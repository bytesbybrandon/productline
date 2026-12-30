import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import fs from "node:fs";
import { box, modelText, nodes, nodeNamed, record, seed, selected, withArchitecture } from "./helpers";

// Spec 091 User Story 5: one context on the Model's side, Architecture and Screens.
const large = fs.readFileSync(new URL("./fixtures/model-large.dsl", import.meta.url), "utf8");

const side = (page: Page, name: string) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name }).click();
const contextList = (page: Page) => page.getByTestId("context");
const cards = (page: Page) => page.getByTestId("overview").getByRole("button");
const card = (page: Page, name: string) => page.getByTestId("overview").getByRole("button", { name: new RegExp(`^${name}\\b`) });
const finder = (page: Page) => page.getByRole("combobox", { name: "Find a name" });
const screenTabs = (page: Page) => page.locator(".stage .tabs button");
const thumbs = (page: Page) => page.locator(".board .thumb .open");
const find = async (page: Page, name: string) => {
  await finder(page).fill(name);
  await finder(page).press("Enter");
};
/** No serious axe finding in the Context row or the cards. */
async function expectClean(page: Page) {
  for (const part of [".mb-where", '[data-testid="overview"]']) {
    if (!(await page.locator(part).count())) continue;
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).include(part).analyze();
    expect(violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((x) => [x.id, x.nodes.map((n) => n.html)])).toEqual([]);
  }
}
/** The line that opens the context is among those the text shows. */
const textAt = (page: Page, context: string) =>
  modelText(page).evaluate((t: HTMLTextAreaElement, words) => {
    const top = t.value.split("\n").indexOf(words) * parseFloat(getComputedStyle(t).lineHeight);
    return top >= t.scrollTop && top < t.scrollTop + t.clientHeight;
  }, `context ${context} {`);
/** The large model with all three sides on, on its overview. */
async function all(page: Page) {
  await seed(page, [record("a", large)], "#project=a");
  await page.getByRole("button", { name: "Add Architecture" }).click();
  await expect(cards(page)).toHaveCount(20);
  await side(page, "Model");
  await page.getByRole("button", { name: "Add Screens" }).click();
  await expect(cards(page)).toHaveCount(20);
  await side(page, "Model");
  await expect(cards(page)).toHaveCount(20);
}

test("scenario 1: a chosen context is the only one on every side, and scenario 3: a name found on Screens opens its screen and context", async ({ page }) => {
  await all(page);
  await card(page, "Orders").click();
  await expect(box(page, "cmd:addOrder")).toBeVisible();

  await side(page, "Architecture");
  await expect(contextList(page)).toHaveValue("in:Orders");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
  await expect(nodeNamed(page, "CurrentShipments")).toHaveCount(0);
  await expect(nodes(page).filter({ hasText: "API Server" })).toHaveCount(1);
  // The text opens at the context on every side (issue 448).
  await expect.poll(() => textAt(page, "Orders")).toBe(true);

  await side(page, "Screens");
  await expect(contextList(page)).toHaveValue("in:Orders");
  await expect(thumbs(page).filter({ hasText: "OrderPage" })).toHaveCount(1);
  await expect.poll(() => textAt(page, "Orders")).toBe(true);
  await expect(thumbs(page).filter({ hasText: "ShipmentPage" })).toHaveCount(0);
  await expect(screenTabs(page).filter({ hasText: "ShipmentPage" })).toHaveCount(0);

  await find(page, "addShipment");
  await expect(contextList(page)).toHaveValue("in:Shipping");
  await expect(page.locator(".board .one [data-chosen]")).toHaveCount(1);
  await expect(screenTabs(page).filter({ hasText: "ShipmentPage" })).toHaveAttribute("aria-pressed", "true");

  // Another context puts the open screen away.
  await contextList(page).selectOption("Stock");
  await expect(page.locator(".board .one")).toHaveCount(0);
  await expect(thumbs(page).filter({ hasText: "StockCountPage" })).toHaveCount(1);
  await expect.poll(() => textAt(page, "Stock")).toBe(true);
  // The list is the context's; the numbers and their cells are the project's, so the cells stay away.
  await expect(page.locator("#cover-h")).toHaveText(/gaps in Stock$/);
  await expect(page.locator(".cover .score")).toHaveText("240 of 540 checks pass, 300 fail; 241 other gaps."); // 12 of them in Stock (#538)
  await expect(page.locator(".cover .cells")).toHaveCount(0);
  await side(page, "Model");
  await expect(contextList(page)).toHaveValue("in:Stock");
  await expect.poll(() => textAt(page, "Stock")).toBe(true);
  expect(await selected(page)).toEqual([]);
});

test("scenario 2: a large model shows the overview's cards on every side, and a card opens its context", async ({ page }) => {
  await all(page);
  await side(page, "Architecture");
  await expect(cards(page)).toHaveCount(20);
  await expect(nodes(page)).toHaveCount(0);
  await card(page, "Billing").click();
  await expect(nodeNamed(page, "CurrentInvoices")).toBeVisible();
  await expect(contextList(page)).toBeFocused();
  await expect.poll(() => textAt(page, "Billing")).toBe(true);
  await contextList(page).selectOption("overview");
  await side(page, "Screens");
  await expect(cards(page)).toHaveCount(20);
  await expect(page.locator(".board")).toHaveCount(0);
});

test("scenario 3: a name of another context, found on Architecture or at the caret, goes to that context", async ({ page }) => {
  await all(page);
  await card(page, "Orders").click();
  await side(page, "Architecture");
  await expect(contextList(page)).toHaveValue("in:Orders");
  await find(page, "CurrentCarriers");
  await expect(contextList(page)).toHaveValue("in:Shipping");
  await expect(nodeNamed(page, "CurrentCarriers")).toHaveClass(/is-traced/);
  await modelText(page).evaluate((t: HTMLTextAreaElement) => {
    t.focus();
    t.setSelectionRange(t.value.indexOf("addProduct(") + 2, t.value.indexOf("addProduct(") + 2);
    t.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await expect(contextList(page)).toHaveValue("in:Catalog");
});

test("scenario 4: the tabs are about the whole design and say so, and the parts of a context cannot be moved", async ({ page }) => {
  await all(page);
  await card(page, "Orders").click();
  await side(page, "Architecture");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
  const whole = page.getByText("About the whole design, not only Orders.");
  for (const tab of ["Load", "Services", "Data", "Metrics", "Timeline"]) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(whole.first()).toBeVisible();
  }
  await expect(page.getByText("Choose Everything to move the parts.")).toBeVisible();
  const part = nodeNamed(page, "CurrentOrders");
  const at = await part.locator("rect").first().getAttribute("x");
  await part.hover();
  await page.mouse.down();
  await page.mouse.move(600, 500, { steps: 4 });
  await page.mouse.up();
  await part.press("ArrowRight");
  expect(await part.locator("rect").first().getAttribute("x")).toBe(at);
  await contextList(page).selectOption("Everything");
  await expect(whole).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Auto-layout" })).toBeVisible();
});

test("a link to a screen of a large model opens it in its context", async ({ page }) => {
  await all(page);
  await side(page, "Screens");
  await find(page, "addShipment");
  await expect(page).toHaveURL(/screen=ShipmentPage/);
  const { hash } = new URL(page.url());
  await page.goto("about:blank");
  await page.goto(`./${hash}`);
  await expect(contextList(page)).toHaveValue("in:Shipping");
  await expect(screenTabs(page).filter({ hasText: "ShipmentPage" })).toHaveAttribute("aria-pressed", "true");
});

test("a small model shows everything, and a name found on Architecture is marked there", async ({ page }) => {
  await withArchitecture(page);
  await find(page, "OverdueInvoices");
  await expect(contextList(page)).toHaveValue("in:");
  await expect(nodes(page).filter({ hasText: "OverdueInvoices" }).first()).toHaveClass(/is-traced/);
});

test("the row and the cards are free of serious axe findings, and nothing scrolls sideways on a phone", async ({ page }) => {
  test.setTimeout(90_000);
  await all(page);
  for (const to of ["Architecture", "Screens"]) {
    await side(page, to);
    await expect(cards(page)).toHaveCount(20);
    await expectClean(page);
    await contextList(page).selectOption("Orders");
    await expect(page.getByRole("group", { name: "Used by" })).toBeVisible();
    await expectClean(page);
    await contextList(page).selectOption("overview");
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const shown of ["overview", "Orders"]) {
      await contextList(page).selectOption(shown);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(finder(page)).toBeInViewport();
    }
  }
});

test("without the contexts' code everything is shown, and Try again brings the list", async ({ page }) => {
  let blocked = true;
  await page.route(/\/Where-[^/]*\.js/, (route) => (blocked ? route.abort() : route.continue()));
  await seed(page, [record("a", large)], "#project=a");
  await page.getByRole("button", { name: "Add Architecture" }).click();
  await expect(page.getByText("The Context list did not load.")).toBeVisible();
  await expect(nodeNamed(page, "CurrentOrders")).toBeAttached();
  blocked = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(contextList(page)).toBeVisible();
});

test("a context whose name is retyped stays the one that is shown, also while the text has an error", async ({ page }) => {
  await all(page);
  await card(page, "Orders").click();
  await side(page, "Architecture");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
  await modelText(page).fill(large.replace("context Orders {", "context Sales {"));
  await expect(contextList(page)).toHaveValue("in:Sales");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
  await expect(nodeNamed(page, "CurrentShipments")).toHaveCount(0);
  await modelText(page).fill(large.replace("context Orders {", "context Sales {").replace("boundary Basket(basketId)", "boundary ("));
  await expect(page.getByText(/line \d+/i).first()).toBeVisible();
  await expect(contextList(page)).toHaveValue("in:Sales");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
});

test("dark: the row, the cards and one context have no serious axe finding on Architecture and Screens", async ({ page }) => {
  await all(page);
  await page.evaluate(() => localStorage.setItem("productline.v1.ui.mode", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  for (const to of ["Architecture", "Screens"]) {
    await side(page, to);
    await expect(cards(page)).toHaveCount(20);
    await expectClean(page);
    await contextList(page).selectOption("Orders");
    await expect(page.getByRole("group", { name: "Used by" })).toBeVisible();
    await expectClean(page);
    await contextList(page).selectOption("overview");
  }
});

test("a read-only project has the contexts and Find a name on every side", async ({ page }) => {
  const project = { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH }, screens: { on: true } };
  await seed(page, [record("a", large, { project, practice: { status: "finished" } })], "#project=a");
  await card(page, "Orders").click();
  await side(page, "Architecture");
  await expect(nodeNamed(page, "CurrentOrders")).toBeVisible();
  await expect(nodeNamed(page, "CurrentShipments")).toHaveCount(0);
  await side(page, "Screens");
  await find(page, "addShipment");
  await expect(contextList(page)).toHaveValue("in:Shipping");
  await expect(screenTabs(page).filter({ hasText: "ShipmentPage" })).toHaveAttribute("aria-pressed", "true");
});

const FLOW = `context Sales {
  boundary Order(orderId)
  Buyer -> place(orderId: id) in Order(orderId)
    @trigger(type=ui, name="Shop")
    --[default]--> [placed { orderId }]
}
context Depot {
  boundary Parcel(orderId)
  Packer -> pack(orderId: id) in Parcel(orderId)
    @trigger(type=ui, name="Bench")
    --[default]--> [packed { orderId }]
}
flow Sell { place, pack }
`;

test("a flow plays over the screens of every context, and leaving it shows the context of the screen it stopped at", async ({ page }) => {
  await seed(page, [record("a", FLOW)], "#project=a");
  await page.getByRole("button", { name: "Add Screens" }).click();
  await contextList(page).selectOption("Sales");
  await expect(thumbs(page)).toHaveText(["Shop"]);
  await page.getByRole("button", { name: /^Play/ }).click();
  await expect(contextList(page)).toHaveCount(0);
  await page.locator(".board .one").getByRole("link", { name: "Place", exact: true }).click();
  await expect(page.locator(".board .one")).toContainText("Pack");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(contextList(page)).toHaveValue("in:Depot");
  await expect(screenTabs(page).filter({ hasText: "Bench" })).toHaveAttribute("aria-pressed", "true");
});
