import { test, expect } from "@playwright/test";
import { expectChosen, expectLine } from "./forced-colours";

test.use({ contextOptions: { forcedColors: "active" } });

test("the workspace shows what is chosen in forced colours (#496)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./app");
  await expect(page.getByTestId("node-list")).toBeVisible();
  await expectChosen(page.getByRole("radio", { name: "Monolith" }), page.getByRole("radio", { name: "Microservices" }));
  await expectChosen(page.getByRole("tab", { name: "Trace" }), page.getByRole("tab", { name: "Metrics" }));
  await expectLine(page.getByRole("button", { name: "Load", exact: true }));

  // A switch: its thumb stands out from it, on and off.
  const snap = page.getByRole("switch", { name: "Snap" });
  for (const on of ["true", "false"]) {
    await expect(snap).toHaveAttribute("aria-checked", on);
    await expect.poll(() => snap.evaluate((el) => getComputedStyle(el).backgroundColor !== getComputedStyle(el.firstElementChild!).backgroundColor)).toBe(true);
    await snap.click();
  }

  // The list of examples, under the arrow keys.
  await page.getByRole("combobox", { name: "Example" }).click();
  const examples = page.getByRole("option");
  await expectChosen(examples.and(page.locator(":focus")), examples.and(page.locator(":not(:focus)")).first());
});

test("the landing page shows which system is chosen in forced colours (#496)", async ({ page }) => {
  await page.goto("./");
  const system = (name: string) => page.locator("label").filter({ hasText: name });
  await expectChosen(system("Box office"), system("Payroll"));
});
