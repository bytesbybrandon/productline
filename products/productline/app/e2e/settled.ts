import type { Page } from "@playwright/test";

/** Waits until nothing fades or slides any more, so axe measures the colours that people read and not one on the way. For all three suites. */
export const settled = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => {})))); // one that is taken away has settled too
