import { test, expect } from "@playwright/test";
import { menuButton, pick } from "./models";

// Spec 100: "Copy for your AI" in frontline's app, over the model and in the models menu on a phone.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the model typed a moment ago, its gaps and the guide are copied, and nothing else is asked for", async ({ page, baseURL }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto("./app/");
  const model = page.getByTestId("model-text");
  await model.fill(`${await model.inputValue()}\n// typed just now\n`);
  await page.waitForLoadState("networkidle");
  expect(asked.filter((u) => u.includes("CopyDialog"))).toEqual([]);
  asked.length = 0;
  await page.getByRole("button", { name: "Copy for your AI" }).click();
  const dialog = page.getByTestId("copy-dialog");
  await expect(dialog).toContainText(/what the checks found \(.*\d+ gaps?\)/);
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.locator(".say")).toContainText("Copied for your AI. Paste it into the AI you use.");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const held of ["// typed just now", "About the screens"]) expect(text).toContain(held);
  expect(asked.filter((u) => !u.startsWith(new URL("assets/", baseURL).href))).toEqual([]);
  // A model with an error is copied too, and that it was copied is said for a while in place of the error.
  await model.fill("system {");
  await page.getByRole("button", { name: "Copy for your AI" }).click();
  await expect(dialog).toContainText("what the checks found (1 error)");
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.locator(".say")).toContainText("Copied for your AI.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("- error, line 1: ");
});

test("on a phone the models menu has it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./app/");
  await expect(page.getByRole("button", { name: "Copy for your AI" })).toBeHidden();
  await pick(page, "Copy for your AI");
  await expect(page.getByTestId("copy-dialog")).toContainText("In the copy:");
  await page.keyboard.press("Escape");
  await expect(menuButton(page)).toBeFocused();
  await pick(page, "Copy for your AI");
  await page.getByTestId("copy-dialog").getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.locator(".say")).toContainText("Copied for your AI.");
  await expect(page.locator(".say")).toBeInViewport({ ratio: 1 });
});
