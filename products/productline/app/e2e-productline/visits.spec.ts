import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { playLink } from "../landing/sentence";
import { billing } from "./helpers";

// What a published page sends when it opens (#509): the built pages with the script of scripts/build-pages.js, at the site's own address.
// Every request stays on this machine: the address and the counter are both answered here, and anything else is refused.
const root = new URL("../../../../", import.meta.url);
const pages = JSON.parse(fs.readFileSync(new URL("pages.json", root), "utf8"));
const { counter } = createRequire(import.meta.url)(fileURLToPath(new URL("scripts/build-pages.js", root)));
const visits = { server: "https://count.example", host: "bytesbybrandon.github.io", website: "00000000-0000-4000-8000-000000000000" };
const SITE = `https://${visits.host}`;
const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml" };

async function published(page: Page, baseURL: string) {
  const sent: unknown[] = [];
  await page.context().route("**", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === visits.server) {
      if (route.request().method() === "POST") sent.push([url.pathname, route.request().postDataJSON()]);
      return route.fulfill({ status: 500, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    }
    if (url.origin !== SITE) return route.abort();
    const withScript = (html: string) => html.replace("</head>", () => `${counter(visits)}</head>`);
    if (url.pathname.startsWith(pages.root)) {
      const file = url.pathname.slice(pages.root.length).replace(/(^|\/)$/, "$1index.html");
      const at = new URL(`products/eventline/site/${file}`, root);
      if (!fs.existsSync(at)) return route.fulfill({ status: 404 });
      const type = TYPES[file.split(".").at(-1)!];
      return route.fulfill(type === "text/html" ? { contentType: type, body: withScript(fs.readFileSync(at, "utf8")) } : { contentType: type, body: fs.readFileSync(at) });
    }
    const response = await route.fetch({ url: new URL(url.pathname, baseURL).href });
    return route.fulfill(response.headers()["content-type"]?.startsWith("text/html") ? { response, body: withScript(await response.text()) } : { response });
  });
  return sent;
}
const visit = async (page: Page, url: string) => {
  const screen = await page.evaluate(() => `${window.screen.width}x${window.screen.height}`);
  return ["/api/send", { type: "event", payload: { website: visits.website, hostname: visits.host, url, language: "en-US", screen, referrer: "" } }];
};

for (const [name, path, text] of [["productline", pages.productline, "model-text"], ["eventline", `${pages.root}app/`, "pg-text"]]) {
  test(`${name}'s app sends its path once, and no part of the model in its address and title, also after typing`, async ({ page, baseURL }) => {
    const sent = await published(page, baseURL!);
    await page.goto(`${SITE}${playLink(path, billing.replaceAll("openInvoice", "secretCommand"))}`);
    const model = page.locator(`[data-testid="${text}"], #${text}`);
    await expect(model).toHaveValue(/secretCommand/);
    await expect.poll(() => sent.length).toBe(1);
    const before = page.url();
    await model.press("ControlOrMeta+End");
    await model.pressSequentially("\ncommand typedLater()");
    await expect(model).toHaveValue(/typedLater/);
    await page.waitForTimeout(1500); // longer than the apps wait before they save and write the address
    expect(before + page.url()).toMatch(/#./);
    expect(sent).toEqual([await visit(page, path)]);
  });
}

test("the privacy page switches the counting off and on for every page", async ({ page, baseURL }) => {
  const sent = await published(page, baseURL!);
  await page.goto(`${SITE}${pages.site}privacy/`);
  await expect(page.getByRole("status")).toHaveText("Your visits are counted.");
  await expect.poll(() => sent.length).toBe(1);
  await page.getByRole("button", { name: "Don't count my visits" }).click();
  await expect(page.getByRole("status")).toHaveText("Your visits are not counted.");
  await page.goto(`${SITE}${pages.site}`, { waitUntil: "networkidle" });
  await page.goto(`${SITE}${pages.site}privacy/`, { waitUntil: "networkidle" });
  expect(sent).toHaveLength(1);
  await page.getByRole("button", { name: "Count my visits" }).click();
  await page.goto(`${SITE}${pages.site}`);
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual(await visit(page, pages.site));
});

test("the privacy page says so when the browser asks not to be tracked", async ({ page, baseURL }) => {
  const sent = await published(page, baseURL!);
  await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
  await page.goto(`${SITE}${pages.site}privacy/`, { waitUntil: "networkidle" });
  await expect(page.getByRole("status")).toHaveText("Your browser asks not to be tracked, so your visits are not counted.");
  await expect(page.locator("#switch")).toBeHidden();
  expect(sent).toEqual([]);
});

for (const [width, mode] of [[1280, "light"], [390, "dark"], [320, "light"]] as const) {
  test(`the privacy page fits at ${width} px and has no accessibility faults in ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((to) => localStorage.setItem("productline.v1.ui.mode", to), mode);
    await page.goto(`${pages.site}privacy/`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
