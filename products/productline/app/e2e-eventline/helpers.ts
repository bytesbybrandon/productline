import fs from "node:fs";
import type { Page } from "@playwright/test";
import store from "../../../eventline/site/app/store.js";

type Store = ReturnType<typeof store.createStore>;

/** What today's app keeps in the browser after `make`, written by its own store.js and not by hand (spec 099 FR-010). */
export function keptByToday(make: (s: Store) => void): Record<string, string> {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
    key: (i: number) => [...kept.keys()][i] ?? null,
    get length() {
      return kept.size;
    },
  };
  let now = Date.parse("2026-12-28T10:00:00Z");
  make(store.createStore(storage, { now: () => (now += 1000), uuid: () => crypto.randomUUID() }));
  return Object.fromEntries(kept);
}

/** Opens the app at `address` in a browser that holds `kept` and nothing else. */
export async function visit(page: Page, kept: Record<string, string>, address = "") {
  await page.goto("./favicon-none");
  await page.evaluate((all) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
  }, kept);
  await page.goto(`./${address}`);
}
export const enc = (text: string) => Buffer.from(text).toString("base64url");
/** The address of eventline's own page. */
export const { root } = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8")) as { root: string };
