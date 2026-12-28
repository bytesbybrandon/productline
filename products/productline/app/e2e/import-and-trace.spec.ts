import { test, expect } from "@playwright/test";

test("import an eventline example and trace a node", async ({ page }) => {
  await page.goto("./app");
  const nodes = page.getByTestId("node-list");
  await expect(nodes.getByRole("button", { name: /^Client/ })).toBeVisible();
  await page.getByRole("tab", { name: "Model" }).click();

  await page.getByRole("button", { name: "Load" }).click();
  await expect(page.getByTestId("eventline-text")).toHaveValue(/system TwitterAPI/);

  // The model replaces the baseline's stand-in Client with the model's own actors.
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  await expect(nodes.getByRole("button", { name: "User client", exact: true })).toBeVisible();
  await expect(nodes.getByRole("button", { name: /^Client/ })).toHaveCount(0);
  const worker = nodes.getByRole("button", { name: /notification-worker/ });
  await expect(worker).toBeVisible();

  await worker.click();
  const details = page.getByTestId("node-details");
  await expect(details).toContainText("notification-worker");
  await details.getByRole("button", { name: "notification-worker", exact: true }).click();
  await expect(page.getByTestId("ref-status")).toContainText("notification-worker");

  await page.getByTestId("clear-selection").click();
  await expect(page.getByTestId("node-details")).toHaveCount(0);
});

test("editing the model keeps its text and the choices made about it", async ({ page }) => {
  await page.goto("./app");
  const nodes = page.getByTestId("node-list");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByRole("button", { name: "Load" }).click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");

  await page.getByRole("tab", { name: "Load", exact: true }).click();
  await page.getByLabel("Zones").fill("2");
  await page.getByLabel("Zones").press("Enter");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline-entry-0")).toContainText("zones 2");
  await page.getByRole("tab", { name: "Trace" }).click();

  // The document kept the text, so the Model tab opens with it. Edit it.
  await page.getByRole("tab", { name: "Model" }).click();
  const text = page.getByTestId("eventline-text");
  await expect(text).toHaveValue(/system TwitterAPI/);
  await text.fill(`${await text.inputValue()}\nactor Moderator\n`);

  await expect(nodes.getByRole("button", { name: /^Moderator/ })).toBeVisible();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  await expect(nodes.getByRole("button", { name: /^Load Balancer/ })).toBeVisible();
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline-entry-0")).toContainText("zones 2");
  await expect(page.getByTestId("timeline-entry-1")).toContainText("Model updated");

  // The edited text survives a reload.
  await page.reload();
  await page.getByRole("tab", { name: "Model" }).click();
  await expect(page.getByTestId("eventline-text")).toHaveValue(/actor Moderator/);
});

test("invalid eventline text shows the parser's message", async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByTestId("eventline-text").fill("this is { not eventline");
  await expect(page.getByTestId("import-error")).toBeVisible();
  await expect(page.getByTestId("model-refused")).toBeVisible();
  await expect(page.getByTestId("source-name")).toHaveText("baseline");
});
