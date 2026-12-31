import { test, expect } from "@playwright/test";
import { billing, modelText, openProjects, options, record, seed } from "./helpers";

/** #496: the dialogs of the projects menu open from an item that is gone when they close. For productline and eventline's app. */
export function testsOfTheProjectsMenu() {
  for (const [item, answers] of [["Rename", ["Escape", "Cancel", "Rename"]], ["Delete", ["Escape", "Cancel", "Delete"]]] as const)
    for (const which of ["open", "other"] as const)
      test(`${item} of the ${which} one gives the focus back, whatever the answer`, async ({ page }) => {
        await seed(page, [record("a", billing, { name: "Alpha" }), record("b", billing, { name: "Beta" }), record("c", billing, { name: "Gamma" })], "#project=a");
        for (const answer of answers) {
          const list = await openProjects(page);
          await list.getByRole("menuitem", { name: `${item} ${which === "open" ? "Alpha" : "Beta"}`, exact: true }).press("Enter");
          const dialog = page.getByRole(item === "Delete" ? "alertdialog" : "dialog");
          await expect(dialog).toBeVisible();
          if (answer === "Escape") await page.keyboard.press("Escape");
          else await dialog.getByRole("button", { name: answer, exact: true }).press("Enter");
          await expect(dialog).toHaveCount(0);
          // Another project opens, ready to type in.
          const opened = answer === "Delete" && which === "open";
          await expect(opened ? modelText(page) : page.getByTestId("projects-menu")).toBeFocused();
        }
      });

  // The first menu goes with an animation and only then gives the focus back, so it is held there until the second one is open (#638).
  test("a menu opened right after a choice in another one stays open", async ({ page }) => {
    await seed(page, [record("a", billing, { name: "Alpha" })], "#project=a");
    const hold = await page.addStyleTag({ content: '[role="menu"][data-state="closed"] { animation-play-state: paused !important; }' });
    const first = page.getByRole("menu", { name: "Options of the drawing" });
    await (await options(page)).getByRole("menuitemcheckbox").first().click();
    const button = page.getByTestId("projects-menu");
    const menu = page.getByTestId("projects-list");
    await button.click();
    await expect(menu).toHaveAttribute("data-state", "open");
    await expect(first).toHaveAttribute("data-state", "closed");
    await hold.evaluate((style) => (style as Element).remove());
    await expect(first).toHaveCount(0);
    await page.waitForTimeout(100); // The focus is given back in a timer after that.
    await expect(menu).toHaveAttribute("data-state", "open", { timeout: 1 });
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  });

  test("a press beside the menu leaves the focus where it was pressed, and the next Escape gives it back", async ({ page }) => {
    await seed(page, [record("a", billing, { name: "Alpha" })], "#project=a");
    await openProjects(page);
    // The menu lies over the left of the text.
    const { width, height } = (await modelText(page).boundingBox())!;
    await modelText(page).click({ position: { x: width - 30, y: height - 60 } });
    await expect(page.getByTestId("projects-list")).toHaveCount(0);
    await expect(modelText(page)).toBeFocused();
    await openProjects(page);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("projects-list")).toHaveCount(0);
    await expect(page.getByTestId("projects-menu")).toBeFocused();
  });
}
