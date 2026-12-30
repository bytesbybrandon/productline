import { test, expect } from "@playwright/test";
import { expectChosen, expectLine } from "../e2e/forced-colours";
import { billing, modelText, openProjects } from "../e2e-productline/helpers";
import { enc } from "./helpers";

test.use({ contextOptions: { forcedColors: "active" } });

// #496: forced colours take every fill away, so each of these looked like the one beside it.
test("the diagram, the zoom, the checks, a name in the list and a menu's item show what is chosen", async ({ page }) => {
  await page.goto(`./#play=${enc(billing)}`);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByTestId("board")).toBeVisible();
  await expectChosen(page.getByRole("tab", { name: "Event model" }), page.getByRole("tab", { name: "Context", exact: true }));
  await expectChosen(button("Fit height"), button("Fit width"));
  await page.getByTestId("findings").locator("summary").click();
  await expectChosen(button("Event Modeling"), button("Language"));
  await expectLine(button("Save"));

  await page.getByRole("combobox", { name: "Find a name" }).fill("invoice");
  const names = page.getByRole("listbox", { name: "Names" }).getByRole("option");
  await page.keyboard.press("ArrowDown");
  await expectChosen(names.and(page.locator('[aria-selected="true"]')), names.and(page.locator('[aria-selected="false"]')).first());
  await page.keyboard.press("Escape");

  await openProjects(page);
  await page.keyboard.press("ArrowDown");
  const items = page.getByRole("menuitem");
  await expectChosen(items.and(page.locator(":focus")), items.and(page.locator(":not(:focus)")).first());
  // No line around the others either.
  await expect(items.and(page.locator(":not(:focus)")).first()).toHaveCSS("outline-style", "none");
});

test("a finished attempt shows which model is on the page", async ({ page }) => {
  await page.goto("./");
  await (await openProjects(page)).getByRole("menuitem", { name: "Practice", exact: true }).click();
  await page.locator(".pr-list summary").first().click();
  const start = page.locator(".pr-list details[open]").getByRole("button", { name: "Start" });
  await expectLine(start);
  await start.click();
  await modelText(page).fill(billing);
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
  const [mine, reference] = ["Your model", "Reference"].map((name) => page.getByRole("button", { name, exact: true }));
  await expectChosen(mine, reference);
  await reference.click();
  await expectChosen(reference, mine);
});
