import type { Page } from "@playwright/test";

/** Milliseconds from the next key event to the first frame after the drawing changed, on the page's own clock. Call it before the key. */
export const keyToDrawing = (page: Page) =>
  page.evaluate(() => new Promise<number>((resolve) => {
    let key = 0;
    addEventListener("keydown", (e) => (key = e.timeStamp), { capture: true, once: true });
    new MutationObserver((_, seen) => {
      seen.disconnect();
      requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - key)));
    }).observe(document.querySelector('[data-testid="diagram"]')!, { subtree: true, childList: true, characterData: true });
  }));
