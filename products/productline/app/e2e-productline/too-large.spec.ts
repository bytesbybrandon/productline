import { test, expect } from "@playwright/test";
import { nodes, record, seed } from "./helpers";
import { ask, large, press, testsOfLargeProjects } from "./too-large";

testsOfLargeProjects();

test("a large project asks in the place of its Architecture and Screens too, and then opens on that side", async ({ page }) => {
  const project = { v: 1, architecture: { on: true, rev: 1, text: "" }, screens: { on: true } };
  for (const side of ["architecture", "screens"]) {
    await seed(page, [record("a", large, { name: "Shop", project })], `#project=a&side=${side}`);
    await expect(ask(page)).toBeVisible();
    await expect(page.getByTestId("side-switch")).toHaveCount(0);
    await press(page, "Open it anyway");
    await expect(ask(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`side=${side}`));
    if (side === "architecture") await expect(nodes(page).first()).toBeVisible();
    else await expect(page.getByTestId("side-switch")).toBeVisible();
  }
});
