import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { menuButton, pick } from "./models";

// Spec 085: playing a flow in the app, and the bar of the checks that pass.
const FLOWS = fs.readFileSync(new URL("../../../frontline/test/fixtures/flows.dsl", import.meta.url), "utf8");
const model = (page: Page) => page.getByTestId("model-text");
const play = (page: Page) => page.locator("#play");
const cue = (page: Page) => page.locator(".cue");
const marked = (page: Page) => page.locator(".one .is-next");
const button = (page: Page, name: string) => page.locator(".now").getByRole("button", { name, exact: true });
const open = async (page: Page, name: string, text: string) => {
  await expect(page.locator(".board")).toBeVisible();
  await page.evaluate(([name, text]) => {
    const data = new DataTransfer();
    data.items.add(new File([text], name));
    dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  }, [name, text]);
  await expect(menuButton(page)).toContainText(name.replace(/\..*/, ""));
};
const serious = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);
/** Whether the line that says what to press and the marked button, with the mark around it, are both in sight. */
const together = (page: Page) => page.evaluate(() => {
  const [line, next, view] = [".now", ".one .is-next", ".one .view"].map((s) => document.querySelector(s)!.getBoundingClientRect());
  return line.top >= 0 && next.top - 6 >= Math.max(line.bottom, view.top) && next.bottom + 6 <= Math.min(innerHeight, view.bottom);
});

test("a flow plays from its first stop to its end with the keyboard alone, and Exit stays on the screen", async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await play(page).focus();
  await expect(play(page)).toHaveText("Play BorrowTool");
  await page.keyboard.press("Enter");
  await expect(cue(page)).toHaveText("You are the Member on ToolPage. Press Reserve tool.");
  await expect(cue(page)).toBeFocused();
  await expect(page.locator(".steps li")).toHaveClass(["is-done", "is-now", ""]);
  await expect(page.locator(".steps [aria-current=step]")).toHaveText("reserveTool");
  await expect(page).toHaveURL(/level=design&screen=ToolPage/);
  await expect(page.locator(".tabs, .cover, .resize, .bar").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Model", exact: true })).toHaveCount(0);
  // From here Tab reaches the marked button, and never what is out of sight.
  for (let i = 0; i < 40 && !(await marked(page).evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#model-pane, .cover")))).toBe(false);
  }
  await expect(marked(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cue(page)).toHaveText("You are the Member on MyLoansPage. The screen shows My loans.");
  await expect(cue(page)).toBeFocused();
  await expect(marked(page)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(button(page, "Finish")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cue(page)).toHaveText("BorrowTool is complete: 3 steps, 2 screens, 1 person.");
  await expect(cue(page)).toBeFocused();
  await button(page, "Restart").press("Enter");
  await expect(cue(page)).toContainText("on ToolPage");
  await button(page, "Exit").press("Enter");
  await expect(play(page)).toBeFocused();
  await expect(page.locator(".cap b")).toHaveText("ToolPage");
  await expect(marked(page)).toHaveCount(0);
  await expect(page.locator(".tabs")).toBeVisible();
  await expect(page.locator(".cover")).toBeVisible();
  await expect(model(page)).toBeVisible();
});

for (const [width, height] of [[1280, 720], [820, 1180], [390, 844]]) {
  test(`at ${width} px the line and the marked button are in sight together, and stay so when the size, the level or the look changes`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./app/?model=tool-library");
    await play(page).click();
    await expect.poll(() => together(page)).toBe(true);
    // Chosen with the keyboard, which leaves the page where it is, so the button is in sight before and has to be after.
    const choose = (name: string) => page.getByRole("radio", { name }).evaluate((el: HTMLInputElement) => el.click());
    for (const name of ["Tablet", "Desktop", "Wireframe", "Phone", "Full design"]) {
      await choose(name);
      await expect.poll(() => together(page), name).toBe(true);
      await expect(cue(page)).toContainText(`Press ${["Wireframe", "Phone"].includes(name) ? "reserveTool" : "Reserve tool"}.`);
    }
    await page.locator(".identity select").evaluate((el: HTMLSelectElement) => { el.value = "plain"; el.dispatchEvent(new Event("change", { bubbles: true })); });
    await expect.poll(() => together(page)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("on a phone a new look leaves the page where the person is", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app/?model=tool-library");
  await play(page).click();
  await expect.poll(() => together(page)).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("radio", { name: "Wireframe" }).check();
  await expect(page.locator(".one .gen--wire .is-next")).toHaveCount(1);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("the wireframe plays too, another button says what it records, and a link stays in the flow", async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await play(page).click();
  await page.locator(".one .g-links").getByRole("link", { name: "My loans" }).click();
  await expect(page.locator(".say")).toHaveText("Exit opens the other screens.");
  await expect(cue(page)).toContainText("on ToolPage");
  await page.getByRole("radio", { name: "Wireframe" }).check();
  await expect(marked(page)).toHaveText("reserveTool");
  await expect(cue(page)).toHaveText("You are the Member on ToolPage. Press reserveTool.");
  await page.locator(".one .g-links").getByRole("button", { name: "MyLoansPage" }).click();
  await expect(cue(page)).toContainText("on ToolPage");
  await marked(page).click();
  await expect(cue(page)).toContainText("on MyLoansPage");
  await page.locator(".one").getByRole("button", { name: "renewMembership" }).click();
  await expect(page.locator(".say")).toContainText("renewMembership would record");
  await expect(cue(page)).toContainText("on MyLoansPage");
});

test("of several flows one is picked, a stop with no screen says why, and a gap is named", async ({ page }) => {
  await page.goto("./app/?model=billing");
  await open(page, "flows.dsl", FLOWS);
  await expect(play(page)).toHaveText("Play");
  const flow = page.getByRole("combobox", { name: "Flow" });
  await flow.selectOption("Passed");
  await play(page).click();
  await expect(cue(page)).toContainText("on InboxPage");
  await marked(page).click();
  await expect(cue(page)).toHaveText("This stop has no screen.");
  await expect(page.locator(".noscreen")).toHaveText("No screen: Draft is a policy, which no person runs.");
  await expect(page.locator(".one")).toHaveCount(0);
  expect(await serious(page)).toEqual([]);
  await button(page, "Next stop").click();
  await expect(page.locator(".cap b")).toHaveText("ReplyPage");
  await button(page, "Exit").click();
  await expect(flow).toHaveValue("Passed");
  await flow.selectOption("Keys");
  await play(page).click();
  await button(page, "Next stop").click();
  await expect(cue(page)).toContainText("Not stated: which Audit to open is not stated: nothing before it gives attemptId.");
  expect(await serious(page)).toEqual([]);
  await button(page, "Exit").click();
  // A flow with no screen at all shows none, not even the one that was open before it.
  await flow.selectOption("Unattended");
  await play(page).click();
  for (let i = 0; i < 4; i++) await button(page, "Next stop").click();
  await button(page, "Finish").click();
  await expect(cue(page)).toHaveText("Unattended is complete: 5 steps.");
  await expect(page.locator(".one, .thumb")).toHaveCount(0);
});

test("with no flow, or a text that does not parse, Play says why", async ({ page }) => {
  await page.goto("./app/?model=billing");
  await expect(play(page)).toHaveText("No flow to play");
  await expect(play(page)).toHaveAccessibleDescription(/no flow line/);
  await play(page).press("Enter");
  await expect(page.locator(".say")).toContainText("no flow line, so there is no order");
  await expect(page.locator(".steps")).toHaveCount(0);
  await pick(page, "tool-library");
  await expect(play(page)).toHaveText("Play BorrowTool");
  await model(page).press("Control+End");
  await model(page).pressSequentially("\nsystem A {");
  await expect(page.locator(".say")).toContainText("from the last version that parsed");
  await expect(play(page)).toHaveAttribute("aria-disabled", "true");
  await play(page).press("Enter");
  await expect(page.locator(".steps")).toHaveCount(0);
});

test("played to the end, the model is edited and played again, and Undo takes back the last edit and nothing typed while playing", async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await expect(play(page)).toHaveText("Play BorrowTool");
  const start = await model(page).inputValue();
  await model(page).press("Control+End");
  await model(page).pressSequentially("// one");
  const edited = await model(page).inputValue();
  expect(edited).not.toBe(start);
  await expect(play(page)).not.toHaveAttribute("aria-disabled");
  for (const level of ["Full design", "Wireframe"]) {
    await play(page).click();
    await page.getByRole("radio", { name: level }).check();
    await page.locator(".one input").first().fill("2027-01-08");
    await page.keyboard.press("Control+z");
    await marked(page).click();
    await button(page, "Finish").click();
    await expect(cue(page)).toContainText("is complete");
    await button(page, "Exit").click();
    await expect(model(page)).toHaveValue(edited);
  }
  await model(page).focus();
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await model(page).inputValue()).length).toBeLessThan(edited.length);
  await page.keyboard.press("Control+Shift+z");
  // The flow loses its last step, and plays as the new text has it.
  await model(page).fill(edited.replace("ToolDetails, reserveTool, MyLoans", "ToolDetails, reserveTool"));
  await expect(play(page)).not.toHaveAttribute("aria-disabled");
  await play(page).click();
  await marked(page).click();
  await expect(cue(page)).toHaveText("BorrowTool is complete: 2 steps, 1 screen, 1 person.");
  await button(page, "Exit").click();
  // The panel's own Undo, after playing.
  await page.locator(".cover").getByRole("button", { name: /^Put it on ReportDamageScreen/ }).first().click();
  await expect(page.locator(".score")).toHaveText("19 of 23 checks pass, 4 fail; 1 other gap.");
  await play(page).click();
  await button(page, "Exit").click();
  await page.locator(".did").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".score")).toHaveText("18 of 23 checks pass, 5 fail.");
});

test("Undo after Exit does not take back words typed into a drawn field", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit loses the first Ctrl+Z here: https://github.com/bytesbybrandon/productline/issues/459");
  for (const level of ["Full design", "Wireframe"]) {
    await page.goto("./app/?model=billing");
    await pick(page, "New model");
    await expect(play(page)).toHaveText("Play WriteANote");
    await model(page).press("Control+End");
    await model(page).pressSequentially("//");
    const edited = await model(page).inputValue();
    await expect(play(page)).not.toHaveAttribute("aria-disabled");
    await play(page).click();
    await page.getByRole("radio", { name: level }).check();
    await page.locator(".one input").first().pressSequentially("milk");
    await button(page, "Exit").click();
    await expect(page.locator(".one input").first()).toHaveValue("");
    await expect(model(page)).toHaveValue(edited);
    await model(page).focus();
    await page.keyboard.press("Control+z");
    await expect(model(page)).not.toHaveValue(edited);
    expect(edited.startsWith(await model(page).inputValue())).toBe(true);
  }
});

test("another model, or another tab's text, ends the playing", async ({ page, context }) => {
  await page.goto("./app/?model=tool-library");
  await open(page, "mine.dsl", await model(page).inputValue());
  await play(page).click();
  const other = await context.newPage();
  await other.goto(page.url().replace(/&screen=.*/, ""));
  await other.getByTestId("model-text").press("Control+End");
  await other.getByTestId("model-text").pressSequentially("// two");
  await expect(page.locator(".steps")).toHaveCount(0);
  await expect(model(page)).toHaveValue(/\/\/ two/);
  await expect(play(page)).not.toHaveAttribute("aria-disabled");
  await play(page).click();
  await expect(page.locator(".steps")).toBeVisible();
  await pick(page, "twitter-ui");
  await expect(page.locator(".steps")).toHaveCount(0);
  await expect(page.locator(".thumb").first()).toBeVisible();
});

test("the bar has a cell for each check, a failed one also taller, and an answer turns one blue", async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await expect(page.locator(".score")).toHaveText("18 of 23 checks pass, 5 fail.");
  await expect(page.locator(".cells i")).toHaveCount(23);
  await expect(page.locator(".cells i.is-gap")).toHaveCount(5);
  const tall = (cell: string) => page.locator(cell).first().evaluate((el) => el.getBoundingClientRect().height);
  expect(await tall(".cells i.is-gap")).toBeGreaterThan(1.5 * (await tall(".cells i:not(.is-gap)")));
  const words = page.getByLabel("Message people see").first();
  await words.fill("Words for people.");
  await words.press("Enter");
  await expect(page.locator(".score")).toHaveText("19 of 23 checks pass, 4 fail.");
  await expect(page.locator(".cells i.is-gap")).toHaveCount(4);
  await pick(page, "billing");
  await expect(page.locator(".score")).toHaveText("1 of 5 checks pass, 4 fail; 3 other gaps.");
  await expect(page.locator(".cells i")).toHaveCount(5);
  await model(page).fill("system Empty {\n}\n");
  await expect(page.locator(".cells, .score")).toHaveCount(0);
});

test("axe finds nothing serious at a stop, in both levels, at the end, and with the bar shown", async ({ page }) => {
  await page.goto("./app/?model=tool-library");
  await expect(page.locator(".cells")).toBeVisible();
  expect(await serious(page)).toEqual([]);
  await play(page).click();
  expect(await serious(page)).toEqual([]);
  await page.getByRole("radio", { name: "Wireframe" }).check();
  expect(await serious(page)).toEqual([]);
  await marked(page).click();
  await button(page, "Finish").click();
  expect(await serious(page)).toEqual([]);
});
