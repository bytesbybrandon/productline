import { expect, type Page } from "@playwright/test";

type Held = { events: StorageEvent[] | null };

/** Call it before the page opens: the listener that holds the events back has to be there before the app's own. */
export const canHoldSaves = (page: Page) =>
  page.addInitScript(() => {
    const held: Held = { events: null };
    Object.assign(window, { held });
    window.addEventListener("storage", (e) => {
      if (!held.events) return;
      e.stopImmediatePropagation();
      held.events.push(e);
    });
  });

/**
 * Another tab saves over a text that `page` saved, once for each of `texts`, before `page` hears of any of it (#362): it had read the
 * record before `page` saved, so its first save has the same revision; with `ahead` 1 it had read it after that. The writes and their events are real; the events only wait
 * until `meanwhile` is done, and then come in their order.
 */
export async function savedOverUnheard(page: Page, key: string, texts: string[], meanwhile = async () => {}, ahead = 0) {
  const context = page.context();
  await context.route("**/blank.html", (route) => route.fulfill({ contentType: "text/html", body: "" }));
  const other = await context.newPage();
  await other.goto("./blank.html");
  await page.evaluate(() => { (window as unknown as { held: Held }).held.events = []; });
  await other.evaluate(([key, texts, ahead]) => {
    const read = JSON.parse(localStorage.getItem(key)!);
    texts.forEach((text, i) => localStorage.setItem(key, JSON.stringify({ ...read, text, rev: read.rev + i + ahead })));
  }, [key, texts, ahead] as const);
  await other.close();
  await expect.poll(() => page.evaluate(() => (window as unknown as { held: Held }).held.events!.length)).toBe(texts.length);
  await meanwhile();
  await page.evaluate(() => {
    const { held } = window as unknown as { held: Held };
    const events = held.events!;
    held.events = null;
    for (const { key, oldValue, newValue, url, storageArea } of events) window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue, url, storageArea }));
  });
}
