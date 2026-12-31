import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { cramped, space } from "../e2e/spacing";
import { addArchitecture, billing, modelText, nodes } from "./helpers";

// #496: with a reader's own text spacing nothing on productline's pages is cut or runs off the window.
const { site } = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));

for (const [name, address] of [["the landing page", site], ["the docs", `${site}docs/`], ["the privacy page", `${site}privacy/`]])
  for (const width of [1280, 390, 320])
    test(`on ${name}, there is room for wider text at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(address);
      if (name !== "the privacy page") await expect(page.locator(".room canvas[role=img]")).toBeVisible();
      expect(await cramped(page)).toEqual([]);
      await space(page);
      expect(await cramped(page)).toEqual([]);
    });

for (const width of [1280, 390])
  test(`the app with an architecture has room for wider text at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./");
    await modelText(page).fill(billing);
    await addArchitecture(page).click();
    await expect(nodes(page).first()).toBeVisible();
    await space(page);
    expect(await cramped(page)).toEqual([]);
  });
