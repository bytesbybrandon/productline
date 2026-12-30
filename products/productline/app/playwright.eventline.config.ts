import { defineConfig } from "@playwright/test";
import fs from "node:fs";

// The build of eventline's app at its address from pages.json (spec 099), served as the other suites' builds are.
// Only what is true of this app alone: productline's suite tests the parts they share.
const { eventlineApp } = JSON.parse(fs.readFileSync(new URL("../../../pages.json", import.meta.url), "utf8"));
const PORT = 4237;
const url = `http://localhost:${PORT}${eventlineApp}`;

export default defineConfig({
  testDir: "./e2e-eventline",
  outputDir: "test-results-eventline",
  workers: 1,
  forbidOnly: true,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report-eventline" }]],
  use: { baseURL: url, screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: { command: `node e2e/serve.mjs ${PORT}`, url },
});
