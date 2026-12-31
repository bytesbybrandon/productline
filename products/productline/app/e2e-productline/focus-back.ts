import { test, expect } from "@playwright/test";
import { billing, modelText, openProjects, record, seed } from "./helpers";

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
}
