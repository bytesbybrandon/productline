import { test } from "@playwright/test";
import { expectChosen } from "../e2e/forced-colours";

test.use({ contextOptions: { forcedColors: "active" } });

for (const width of [1280, 390])
  test(`the look, the size and the screen that are chosen can be seen in forced colours at ${width} px (#496)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./app/?model=billing&size=tablet");
    const label = (text: string) => page.locator(".pick label").filter({ hasText: text });
    await expectChosen(label("Wireframe"), label("Full design"));
    await expectChosen(label("Tablet"), label("Desktop"));
    const [all, first] = [0, 1].map((i) => page.locator(".tabs button").nth(i));
    await expectChosen(all, first);
  });
