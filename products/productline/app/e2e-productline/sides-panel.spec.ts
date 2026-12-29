import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ARCH } from "archline-axi";
import fs from "node:fs";
import { addArchitecture, architecturePart, billing, board, box, details, modelText, nodes, part, record, seed, stored, undoButton } from "./helpers";

// Spec 091 User Story 4: the panel under the drawing of every side, its counts and its corrections.

const library = fs.readFileSync(new URL("../src/examples/frontline/tool-library.dsl", import.meta.url), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NAMES = { model: "Model", architecture: "Architecture", screens: "Screens" } as const;
type Side = keyof typeof NAMES;
const on = (arch = "", screens = true) => ({ project: { v: 1, architecture: { on: true, rev: 1, text: `${DEFAULT_ARCH}${arch}` }, screens: { on: screens } } });
const toSide = (page: Page, side: Side) => page.getByTestId("side-switch").filter({ visible: true }).getByRole("button", { name: NAMES[side] }).click();
const inPart = (page: Page, side: Side, name: string | RegExp) => part(page, side).getByRole("button", { name });
const archOf = async (page: Page) => (await stored(page, "a")).project.architecture;
const drawn = (page: Page, side: Side) => ({ model: board(page), architecture: nodes(page).first(), screens: page.locator(".tabs") })[side];

async function open(page: Page, side: Side = "model", extra: object = on(), text = billing) {
  await seed(page, [record("a", text, { ...extra })], `#project=a&side=${side}`);
  await expect(drawn(page, side)).toBeVisible();
}

test("the cache of a read model: one line in the text, one part in the drawing, one Undo, and the focus stays", async ({ page }) => {
  await open(page);
  await box(page, "view:OverdueInvoices").click();
  await details(page).click();
  await expect(part(page, "architecture")).toContainText("In this design it is part of: ");
  const before = (await archOf(page)).timeline?.length ?? 0;
  await inPart(page, "architecture", "Cache it for 5 minutes").click();
  await expect(inPart(page, "architecture", "Remove the cache")).toBeFocused();
  const now = await archOf(page);
  expect(now.text).toContain("\ncache OverdueInvoices redis ttl 5m\n");
  expect(now.timeline).toHaveLength(before + 1);
  await toSide(page, "architecture");
  await expect(nodes(page).filter({ hasText: "Redis" })).toHaveCount(1);
  await expect(details(page)).toHaveAttribute("aria-expanded", "true");
  await expect(inPart(page, "architecture", "Remove the cache")).toBeVisible();
  await undoButton(page).click();
  await expect(nodes(page).filter({ hasText: "Redis" })).toHaveCount(0);
  expect((await archOf(page)).text).not.toContain("cache ");
});

test("a cache that the model asks for is taken away with a line that says none", async ({ page }) => {
  const asked = billing.replace(/(readmodel OverdueInvoices[^\n]*)/, "$1 @arch.cache(ttl=24h)");
  await open(page, "model", on(), asked);
  await box(page, "view:OverdueInvoices").click();
  await details(page).click();
  await inPart(page, "architecture", "Remove the cache").click();
  await expect(inPart(page, "architecture", "Cache it for 5 minutes")).toBeFocused();
  expect((await archOf(page)).text).toContain("\ncache OverdueInvoices none\n");
  await undoButton(page).click();
  await expect(inPart(page, "architecture", "Remove the cache")).toBeVisible();
});

test("a line that names something gone is counted on every side, folded too, until it is removed", async ({ page }) => {
  await open(page, "model", on("cache OverdueInvoices redis ttl 5m\n"));
  await expect(architecturePart(page)).toHaveText("Architecture");
  await modelText(page).fill(billing.replaceAll("OverdueInvoices", "LateInvoices"));
  await expect(architecturePart(page)).toHaveText("Architecture1 to check");
  for (const side of ["architecture", "screens"] as const) {
    await toSide(page, side);
    await expect(architecturePart(page)).toHaveText("Architecture1 to check");
  }
  await expect(page.getByTestId("unplaced")).toHaveCount(0);
  await details(page).click();
  const line = page.getByTestId("lost-line");
  await expect(line).toHaveText("cache OverdueInvoices redis ttl 5m names something the model doesn't have now. It is kept until you remove it.");
  await line.getByRole("button").click();
  await expect(line).toHaveCount(0);
  await expect(architecturePart(page)).toHaveText("Architecture");
  await expect(architecturePart(page).locator("span")).toBeFocused();
  expect((await archOf(page)).text).toBe(DEFAULT_ARCH);
  await undoButton(page).click();
  await expect(architecturePart(page)).toHaveText("Architecture1 to check");
});

for (const from of ["model", "architecture"] as const) {
  test(`"change it" selects the line in the Arch tab, from ${NAMES[from]}`, async ({ page }) => {
    await open(page, from, on("primary Gone { replicas: 2 }\ncache Nothing redis\n"));
    await expect(architecturePart(page)).toHaveText("Architecture2 to check");
    await details(page).click();
    await inPart(page, "architecture", /^change it/).click();
    const text = page.getByTestId("arch-text");
    await expect(text).toBeFocused();
    expect(await text.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe("primary Gone { replicas: 2 }");
    // Once: the tab opened again by hand selects nothing.
    await page.getByRole("tab", { name: "Load" }).click();
    await page.getByRole("tab", { name: "Arch" }).click();
    await expect(page.getByRole("tab", { name: "Arch" })).toBeFocused();
  });
}

test("while the .arch text has an error a correction changes nothing and names the line", async ({ page }) => {
  const broken = "cache Nothing redis\nwhat is this\n";
  await open(page, "model", on(broken));
  await box(page, "view:OverdueInvoices").click();
  await details(page).click();
  for (const name of ["Cache it for 5 minutes", /^remove it/]) {
    await inPart(page, "architecture", name).click();
    await expect(page.getByText(/^Nothing changed\. Correct the architecture text first: line \d+/).first()).toBeVisible();
    expect((await archOf(page)).text).toBe(DEFAULT_ARCH + broken);
  }
});

test("Screens says where a name is, counts one that is on no screen, and shows the screen it is suggested for", async ({ page }) => {
  await open(page);
  const says = part(page, "screens");
  await details(page).click();
  await expect(says).toContainText("What do people see?");
  await box(page, "cmd:openInvoice").click();
  await expect(says).toContainText("On InvoicesPage.");
  await expect(says.getByRole("heading")).toHaveText("Screens");
  await box(page, "evt:invoice-opened").first().click();
  await expect(says).toContainText("It is on no screen, and it needs none.");
  await box(page, "cmd:sendReminder").click();
  await expect(says).toContainText("It is on no screen, and it needs none.");
  await box(page, "view:OverdueInvoices").click();
  await expect(says).toContainText("On no screen yet. Suggested for OverdueInvoicesScreen.");
  await expect(says.getByRole("heading")).toHaveText("Screens1 to check");
  await details(page).click();
  await expect(says.getByRole("heading")).toHaveText("Screens1 to check");
  await details(page).click();
  await inPart(page, "screens", "Show it on Screens").click();
  await expect(page.locator(".cap b")).toHaveText("OverdueInvoicesScreen");
  // On the side itself the button goes there too.
  await page.locator(".tabs button", { hasText: "All screens" }).click();
  await inPart(page, "screens", "Show it on Screens").click();
  await expect(page.locator(".cap b")).toHaveText("OverdueInvoicesScreen");
});

test("a side that is not in the project says what it answers and is added folded; its count is not there", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/OnScreens.*\.js/.test(r.url())) asked.push(r.url()); });
  await open(page, "model", on("cache Nothing redis\n", false));
  await box(page, "view:OverdueInvoices").click();
  await details(page).click();
  await expect(part(page, "screens")).toHaveText("Add ScreensWhat do people see? This side is blank until you add it.");
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Hide from project: Architecture" }).click();
  await expect(addArchitecture(page)).toBeFocused();
  await expect(architecturePart(page)).toHaveText("Add Architecture");
  await details(page).click();
  await addArchitecture(page).press("Enter");
  await expect(nodes(page).first()).toBeVisible();
  await expect(architecturePart(page)).toHaveText("Architecture1 to check");
  await details(page).click();
  await page.getByRole("button", { name: "Hide from project: Architecture" }).click();
  await expect(board(page)).toBeVisible();
  await expect(addArchitecture(page)).toBeFocused();
});

test("a read-only project has the panel without its corrections", async ({ page }) => {
  await open(page, "model", { ...on("cache Nothing redis\n", false), practice: { status: "finished" } });
  await box(page, "view:OverdueInvoices").click();
  await details(page).click();
  await expect(page.getByTestId("lost-line")).toHaveText("cache Nothing redis names something the model doesn't have now.");
  await expect(part(page, "architecture")).toContainText("In this design it is part of: ");
  for (const side of ["model", "architecture", "screens"] as const) await expect(part(page, side).getByRole("button")).toHaveCount(0);
});

test("code that does not load says so in its part and can be tried again; adding a side works without it", async ({ page }) => {
  await page.route(/(SidesSay|OnScreens|ModelBoard).*\.js/, (r) => r.abort());
  await seed(page, [record("a", library)], "#project=a");
  await expect(page.getByTestId("drawing-failed")).toBeVisible();
  await page.getByRole("button", { name: "Add Screens" }).click();
  await expect(page.locator(".tabs")).toBeVisible();
  await details(page).click();
  await expect(part(page, "screens")).toContainText("What this side says did not load.");
  await page.unroute(/(SidesSay|OnScreens|ModelBoard).*\.js/);
  await page.route(/OnScreens.*\.js/, (r) => r.abort());
  await inPart(page, "screens", "Try again").click();
  await expect(part(page, "model")).not.toContainText("did not load");
  await toSide(page, "model");
  await box(page, "view:ToolDetails").click();
  await expect(part(page, "screens")).toContainText("Its screen could not be looked up.");
  await expect(page.getByTestId("facts")).toContainText("Built from");
  await page.unroute(/OnScreens.*\.js/);
  await inPart(page, "screens", "Try again").click();
  await expect(part(page, "screens")).toContainText("On ToolPage.");
});

for (const mode of ["light", "dark"]) {
  for (const width of [1280, 390]) {
    test(`the open panel has no axe violation, fits and leaves the drawing room, ${mode} at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
      await open(page, "model", on("cache Nothing redis\nprimary Gone { replicas: 2 }\n"));
      await page.getByRole("combobox", { name: "Find a name" }).fill("OverdueInvoices");
      await page.keyboard.press("Enter");
      await details(page).click();
      for (const side of ["model", "architecture", "screens"] as const) {
        if (side !== "model") await toSide(page, side);
        if (side === "architecture" && width < 1024) await page.getByRole("button", { name: "Close Model and design" }).click();
        await expect(part(page, "screens").getByRole("heading")).toHaveText("Screens1 to check");
        await expect(page.getByTestId("lost-line")).toHaveCount(2);
        const found = await new AxeBuilder({ page }).withTags(TAGS).include(".sp").analyze();
        expect(found.violations.map((x) => `${side}: ${x.id} ${x.nodes.map((n) => n.target)}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        const panel = (await page.locator(".sp").boundingBox())!;
        expect(panel.x + panel.width).toBeLessThanOrEqual(width);
        const room = { model: board(page), architecture: page.getByTestId("diagram"), screens: page.locator("#stage") }[side];
        expect((await room.boundingBox())!.height).toBeGreaterThan(100);
        await page.screenshot({ path: `test-results-productline/panel-${side}-${mode}-${width}.png` });
      }
    });
  }
}

for (const width of [390, 320]) {
  test(`with all three sides on, no side scrolls sideways at ${width} px, the panel folded or open`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, "model", on("cache Nothing redis\n"));
    for (const side of ["model", "architecture", "screens"] as const) {
      if (side !== "model") await toSide(page, side);
      await expect(drawn(page, side)).toBeAttached();
      if (side === "architecture") await page.getByRole("button", { name: "Close Model and design" }).click();
      for (const _ of ["folded", "open"]) {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), side).toBe(0);
        const right = await page.locator('[data-testid="side-switch"] button:visible, .mp-does button:visible, .sp :is(button, h2, p):visible').evaluateAll((els) => Math.max(...els.map((el) => el.getBoundingClientRect().right)));
        expect(right, side).toBeLessThanOrEqual(width);
        await details(page).click();
      }
    }
  });
}

for (const width of [1280, 390]) {
  test(`a message covers no button of the panel or of a zoom bar at ${width} px, and is seen where there is no panel`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await seed(page, [record("a", billing, on("", false)), record("b", billing)], "#project=a&side=architecture");
    await expect(nodes(page).first()).toBeVisible();
    if (width < 1024) await page.getByRole("button", { name: "Close Model and design" }).click();
    await details(page).click();
    await page.getByTestId("projects-menu").click();
    await page.getByRole("menuitem", { name: "Delete b" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
    const message = page.locator("[data-sonner-toast]").filter({ hasText: "b deleted." });
    await expect(message).toBeInViewport({ ratio: 1 });
    const zoom = page.getByRole("button", { name: "Zoom in" });
    const above = () => expect.poll(async () => (await zoom.boundingBox())!.y - (await message.boundingBox())!.y - (await message.boundingBox())!.height).toBeGreaterThan(0);
    await above();
    await page.getByTestId("side-switch").getByRole("button", { name: "Model" }).click();
    await details(page).click(); // folded, so a phone has room for the bar
    await expect(board(page)).toBeVisible();
    await above();
    await details(page).click();
    // A real press, which fails when something lies over the button.
    await inPart(page, "screens", "Add Screens").click();
    await expect(page.locator(".tabs")).toBeVisible();
    await expect(message).toBeInViewport({ ratio: 1 });
    await page.addStyleTag({ content: ".sp { display: none !important }" });
    await expect(message).toBeInViewport({ ratio: 1 });
    await message.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await stored(page, "b"))?.text).toBe(billing);
  });
}
