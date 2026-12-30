import { defineConfig } from "@playwright/test";
import fs from "node:fs";

// The specs about undo, focus and saving again in Firefox and in WebKit, Safari's engine; the other two configs run all of them in Chromium.
const pages = JSON.parse(fs.readFileSync(new URL("../../../pages.json", import.meta.url), "utf8"));
const PORT = 4236;
const origin = `http://localhost:${PORT}`;
const SPECS = {
  productline: /\/(undo|project-files|store-results|layout|tokens)\.spec\.ts$/,
  frontline: /\/(fixes|panes|play|models)\.spec\.ts$/,
  eventline: /\/(addresses|parts|practice)\.spec\.ts$/,
};

export default defineConfig({
  outputDir: "test-results-firefox-webkit",
  workers: 1,
  forbidOnly: true,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report-firefox-webkit" }]],
  use: { screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: (["productline", "frontline", "eventline"] as const).flatMap((app) =>
    (["firefox", "webkit"] as const).map((browserName) => ({
      name: `${app}-${browserName}`,
      testDir: `./e2e-${app}`,
      testMatch: SPECS[app],
      use: { browserName, baseURL: `${origin}${pages[app === "eventline" ? "eventlineApp" : app]}` },
    })),
  ),
  webServer: { command: `node e2e/serve.mjs ${PORT}`, url: `${origin}${pages.productline}` },
});
