import { test } from "@playwright/test";
import { expectChosen } from "../e2e/forced-colours";
import { withArchitecture } from "./helpers";

test.use({ contextOptions: { forcedColors: "active" } });

for (const width of [1280, 390])
  test(`the side that is open can be seen in forced colours at ${width} px (#496)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await withArchitecture(page);
    const side = (name: string) => page.getByRole("button", { name, exact: true });
    await expectChosen(page.locator('button[data-side="architecture"]'), page.locator('button[data-side="model"]'));
    await side("Model").first().click();
    await expectChosen(page.locator('button[data-side="model"]'), page.locator('button[data-side="architecture"]'));
  });
