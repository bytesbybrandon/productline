import type { Page } from "@playwright/test";

/**
 * Everything the page says in its live regions since the last call, in order (#496). It watches the whole page, since a region that
 * comes with its words in it, such as an alert, is said too.
 */
export async function listen(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { said: string[]; hears?: MutationObserver };
    w.said = [];
    const last = new WeakMap<Element, string>();
    const words = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
    const LIVE = "[role=status],[role=alert],[aria-live=polite],[aria-live=assertive]";
    document.querySelectorAll(LIVE).forEach((el) => last.set(el, words(el)));
    w.hears?.disconnect();
    w.hears = new MutationObserver((changes) => {
      const regions = new Set<Element>();
      for (const c of changes) {
        const at = c.target instanceof Element ? c.target : c.target.parentElement;
        const live = at?.closest(LIVE);
        if (live && c.type === "childList" && !c.addedNodes.length) last.set(live, words(live)); // what goes away is not said
        else if (live) regions.add(live);
        for (const n of c.addedNodes) if (n instanceof Element) [n, ...n.querySelectorAll("*")].filter((x) => x.matches(LIVE)).forEach((x) => regions.add(x));
      }
      for (const el of regions) {
        if (!el.isConnected || el.parentElement?.closest(LIVE)) continue;
        const now = words(el);
        if (now && now !== last.get(el)) w.said.push(now);
        last.set(el, now);
      }
    });
    w.hears.observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { said: string[] }).said.splice(0));
}
