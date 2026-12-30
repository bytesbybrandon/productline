import { test, expect } from "@playwright/test";

// Spec 100: "Copy for your AI" in archline's app, over its model text and in the Document menu on a phone.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the model typed a moment ago and the architecture text are copied, and nothing else is asked for", async ({ page, baseURL }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto("./app");
  const model = page.getByTestId("eventline-text");
  await model.fill(`${await model.inputValue()}\n// typed just now\n`);
  await page.waitForLoadState("networkidle");
  expect(asked.filter((u) => u.includes("CopyDialog"))).toEqual([]);
  asked.length = 0;
  await page.getByRole("button", { name: "Copy for your AI" }).click();
  const dialog = page.getByTestId("copy-dialog");
  await expect(dialog).toContainText("your model, the architecture text, what the checks found");
  await expect(dialog).toContainText("a short guide to both languages");
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByText("Copied for your AI.", { exact: true })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const held of ["// typed just now", "# The architecture text", "style eda"]) expect(text).toContain(held);
  expect(asked.filter((u) => !u.startsWith(new URL("assets/", baseURL).href))).toEqual([]);
});

test("on a phone the Document menu has it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app");
  await page.locator("header [aria-haspopup=menu]").first().click();
  await page.getByRole("menuitem", { name: "Copy for your AI" }).click();
  await expect(page.getByTestId("copy-dialog")).toContainText("In the copy:");
});
