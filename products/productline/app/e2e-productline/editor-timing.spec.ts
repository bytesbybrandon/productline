import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { example, marks, modelText } from "./helpers";

// Spec 074 SC-002 and SC-003, with the page's own marks (research R9): a key to the first frame after the highlight
// changed within 50 ms, and to the status line's change within 300 ms, the 140 ms pause included.
const models = {
  "twitter-pure.dsl": example("twitter-pure.dsl"),
  "model-30k.dsl": fs.readFileSync(new URL("./fixtures/model-30k.dsl", import.meta.url), "utf8"),
};
const after = (all: { name: string; at: number }[], name: string, from: number) => all.find((m) => m.name === name && m.at > from)?.at ?? Infinity;

async function oneKey(page: Page) {
  // A new line that does not parse yet, so the status line changes with the key.
  const before = (await marks(page)).length;
  await page.keyboard.press("x");
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "error");
  const all = (await marks(page)).slice(before);
  const key = all.find((m) => m.name === "pl:keydown")!.at;
  const result = { painted: after(all, "pl:painted", key) - key, status: after(all, "pl:status", key) - key };
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "ok");
  return result;
}

for (const [name, text] of Object.entries(models)) {
  test(`on ${name}, a key is painted within 50 ms and on the status line within 300 ms`, async ({ page }) => {
    expect(text.length).toBeGreaterThan(name === "model-30k.dsl" ? 30_000 : 0);
    await page.goto("./");
    await modelText(page).fill(`${text}\n`);
    await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "ok");
    // The larger one opens on its overview (spec 078); all of it drawn is the slower case.
    if (name === "model-30k.dsl") await page.getByTestId("context").selectOption("Everything");
    await modelText(page).focus();
    await modelText(page).evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(t.value.length, t.value.length));
    await oneKey(page); // warm up
    const runs = [await oneKey(page), await oneKey(page), await oneKey(page)];
    const median = (k: "painted" | "status") => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
    console.log(`${name}: painted ${runs.map((r) => r.painted.toFixed(1))} ms, status ${runs.map((r) => r.status.toFixed(1))} ms`);
    expect(median("painted")).toBeLessThanOrEqual(50);
    expect(median("status")).toBeLessThanOrEqual(300);
  });
}

// The marks beside a bracket are measured on every key. A `:has()` rule that looks at the whole page made each measure take
// up to seconds in a window below 900 px (#443), so the time is to the frame after the key is let go.
test("beside a bracket in a narrow window, a key on model-30k.dsl leaves the page free within 300 ms", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto("./");
  await modelText(page).fill(`Guest -> askTiming(id)\n  --[default]--> [timing-asked { id }]\n${models["model-30k.dsl"]}`);
  await expect(page.getByTestId("model-status")).toHaveAttribute("data-kind", "ok");
  await page.getByTestId("context").selectOption("Everything");
  await modelText(page).focus();
  await modelText(page).evaluate((t: HTMLTextAreaElement) => t.setSelectionRange("Guest -> askTiming".length, "Guest -> askTiming".length));
  const free = async () => {
    await page.evaluate(() => {
      addEventListener("keydown", (e) => {
        addEventListener("keyup", () => requestAnimationFrame(() => setTimeout(() => (document.body.dataset.free = String(performance.now() - e.timeStamp)))), { once: true });
      }, { once: true, capture: true });
    });
    await page.keyboard.press("x");
    await page.waitForFunction(() => document.body.dataset.free);
    await page.waitForTimeout(600); // the redraw is not part of it
    return page.evaluate(() => {
      const ms = Number(document.body.dataset.free);
      delete document.body.dataset.free;
      return ms;
    });
  };
  await free(); // warm up
  const runs = [await free(), await free(), await free()];
  console.log(`model-30k.dsl beside a bracket, 700 px wide: free after ${runs.map((r) => r.toFixed(1))} ms`);
  expect([...runs].sort((a, b) => a - b)[1]).toBeLessThanOrEqual(300);
});
